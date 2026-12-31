'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../renderer/map.js'), 'utf8');
const cut = (begin, end) => source.slice(source.indexOf(begin), source.indexOf(end, source.indexOf(begin)));
const help = 'i:help|mate|chem|hose|0';
function element(tag) {
  return {
    tag, open: false, children: [], dataset: {},
    close() { this.open = false; }, showModal() { this.open = true; },
    append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    querySelectorAll(name) {
      return this.children.flatMap(el => el.tag === name ? [el] : el.querySelectorAll?.(name) || []);
    },
  };
}

async function preflight({ mine = true, peer = true, count = 1, keys = [] } = {}) {
  const task = { id: 'chem', name: '化学实验', objectives: [
    { id: 'plant', type: 'plantItem', item: 'hose', count, maps: ['customs'], requiredKeys: keys },
  ] };
  const quest = { dump: { tasks: [task] }, tasksById: new Map([[task.id, task]]),
    pickCarry: { selection: () => null },
    checked: new Set(mine ? [task.id] : []), hiddenObjectives: new Set(), completedObjectives: new Set(), carried: new Set() };
  const room = { self: { id: 'me' }, status: 'online', caps: ['quests', 'quest-plan', 'quest-assist'],
    quests: peer ? { mate: [task.id] } : {}, peers: [{ id: 'mate', pos: { map: 'woods' } }] };
  const s = { questEpoch: 7, gameMode: 'pve', mapId: 'customs',
    preflight: { mapId: 'customs', id: 10, until: Date.now() + 100000 } };
  const state = { ...s, cfg: { trackStoryQuests: false }, room, raidRole: 'pmc' };
  const elements = {};
  const $ = id => elements[id] ||= element(id);
  const published = [];
  const ctx = vm.createContext({
    ...await import('../renderer/common/quest-carry-view.js'),
    ...await import('../renderer/common/discard-limits.mjs'),
    ...await import('../renderer/common/quest-filter.js'),
    ...await import('../renderer/common/quest-members.js'),
    ...await import('../renderer/common/phase6-map-ui.js'),
    ...await import('../renderer/common/quest-render-state.js'),
    ...await import('../renderer/common/story-quests.js'),
    story: { data: null, progressMode: null },
    quest, state, $, lastMainState: s, questLine: { done: new Set() }, BIGMAP: false, searchKeys: new Set(),
    clearTimeout() {}, setTimeout() {}, document: { createElement: element }, currentMapId: () => s.mapId,
    memberColorValue: () => null, SELF_MEMBER_COLOR: '#fff', effectiveMemberColor: () => '#fff',
    sortPeers: peers => peers, peerNameOf: id => id, questItemName: id => id,
    questSuppressedObjectives: () => quest.hiddenObjectives, keySearchMarkers: () => [1],
    publishQuestPlan() { published.push([...quest.carried]); },
    syncKeySearch() {}, refreshQuests() {}, refreshQuestCardForMap() {},
  });
  vm.runInContext(cut('function questMembers()', 'function remainingRouteTaskPoints(') +
    cut('function storyRaid()', 'function syncStoryPins(') +
    cut('let shownPreflight', 'function updateCarried('), ctx);
  const sync = () => {
    state.roomQuestsSig = ctx.roomQuestRenderSignature(room, room.peers);
    ctx.syncPreflight(s);
  };
  return { sync, s, state, room, quest, published, searchKeys: ctx.searchKeys, dialog: $('#carry-check'),
    apply: () => $('#carry-apply').onclick(), ignore: () => $('#carry-ignore').onclick(),
    input: key => $('#carry-proposals').querySelectorAll('input').find(el => el.dataset.key === key) };
}

test('场景先到时，PMC 角色行立即显示待核对清单，不等进场，Scav 不显示', () => {
  const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const handler = main.slice(main.indexOf('function applyRaidLogEvent('), main.indexOf('function applyPosition('));
  for (const raidRole of ['pmc', 'scav']) {
    const state = { raidMapId: 'customs' };
    const raidPreflight = require('../src/raid-preflight').createRaidPreflight();
    const ts = Date.now();
    raidPreflight.feed({ type: 'matching-completed', ts });
    const pending = raidPreflight.feed({ type: 'scene-preset', ts }, 'customs');
    const ctx = vm.createContext({ state, raidPreflight, raidPreflightReady: false, loggedRaidRole: null, countdownSeen: false,
      feedRaidAlerts() {}, feedAutoShow() {}, broadcast(patch) { Object.assign(state, patch); } });
    vm.runInContext(handler, ctx);
    ctx.applyRaidLogEvent({ type: 'raid-role', raidRole, ts });
    assert.equal(state.preflight, raidRole === 'pmc' ? pending : null);
  }
});

test('默认勾选为参与，取消只跳过本人的目标，同一任务仍可为队友代带', async () => {
  const f = await preflight();
  f.sync();
  assert.ok(f.dialog.open && f.input('track:i:hose').checked);
  assert.equal(f.input(help).checked, false);
  f.input('track:i:hose').checked = false;
  f.input(help).checked = true;
  f.apply();
  assert.deepEqual([...f.quest.hiddenObjectives], ['plant']);
  assert.deepEqual([...f.quest.checked], ['chem']);
  assert.deepEqual(f.published, [[help + '|1']]);
  assert.equal(f.dialog.open, false);
});

test('进图核对只显示所选队友的代带和持钥信息，切换范围不改其他人的记录', async () => {
  const f = await preflight({ keys: [['key']] });
  f.room.peers[0].plan = { map: 'customs', carried: ['k:key', 'i:help|me|chem|hose|0|1'] };
  f.room.quests.other = ['chem'];
  f.room.peers.push({ id: 'other' });
  f.quest.carried.add(help + '|1');
  f.sync();
  assert.ok(f.input(help));
  assert.ok(!f.input('track:i:hose') && !f.input('find:k:key') && !f.input('track:k:key'));
  f.quest.pickCarry.selection = () => ['self', 'peer:other'];
  f.sync();
  assert.ok(!f.input(help));
  assert.ok(f.input(help.replace('mate', 'other')));
  assert.ok(f.input('track:i:hose') && f.input('find:k:key'));
  f.input(help.replace('mate', 'other')).checked = true;
  f.quest.pickCarry.selection = () => ['self'];
  f.apply();
  assert.deepEqual(f.published, [[help + '|1']]);
});

test('队友能开两道门时不再确认跟踪，换图或缺其中一组时只核对真正缺的部分', async () => {
  const f = await preflight({ keys: [['a', 'b'], ['second']] });
  f.quest.carried.add('i:hose|1');
  const plan = f.room.peers[0].plan = { map:'customs', carried:['k:b', 'k:second', 'i:hose|1'] };
  f.sync();
  assert.equal(f.dialog.open, false);
  assert.equal(f.quest.hiddenObjectives.size, 0);
  assert.deepEqual([...f.quest.carried], ['i:hose|1']);
  plan.carried = ['k:b', 'i:hose|1'];
  f.sync();
  assert.ok(f.dialog.open && f.input('track:k:second') && !f.input('track:k:a|b'));
  plan.map = 'woods';
  f.sync();
  assert.ok(f.input('track:k:a|b') && f.input('track:k:second'));
  plan.map = 'customs';
  plan.carried.push('k:second');
  f.sync();
  assert.equal(f.dialog.open, false);
  assert.deepEqual(f.published, []);
});

test('队友钥匙不抵扣本人的消耗品，确认前晚到的钥匙也不再跳过任务', async () => {
  const f = await preflight({ keys: [['a'], ['b']] });
  const plan = f.room.peers[0].plan = { map:'customs', carried:['k:a', 'i:hose|1'] };
  f.sync();
  assert.ok(!f.input('track:k:a') && f.input('track:k:b') && f.input('track:i:hose'));
  f.input('track:k:b').checked = false;
  plan.carried.push('k:b');
  f.apply();
  assert.equal(f.quest.hiddenObjectives.size, 0);
  assert.deepEqual(f.published, [[]]);
});

test('未选队友有需求时不弹空核对窗，选中后才显示', async () => {
  const f = await preflight({ mine: false });
  f.quest.pickCarry.selection = () => ['self'];
  f.sync();
  assert.equal(f.dialog.open, false);
  f.quest.pickCarry.selection = () => ['self','peer:mate'];
  f.sync();
  assert.ok(f.input(help) && f.dialog.open);
});

test('本人没有任务，队友还在上一张图也能备战，仅按当前图自带和代带数量抵扣', async () => {
  const f = await preflight({ mine: false, count: 4 });
  f.room.peers[0].plan = { map: 'customs', carried: ['i:hose|1'] };
  f.room.peers.push({ id: 'third', plan: { map: 'customs', carried: [help + '|2'] } });
  f.sync();
  assert.ok(f.dialog.open);
  assert.equal(Number(f.input(help).dataset.count), 1);
  f.input(help).checked = true;
  f.room.peers[1].plan.map = 'woods';
  f.sync();
  assert.equal(Number(f.input(help).dataset.count), 3);
  assert.equal(f.input(help).checked, false);
  f.input(help).checked = true;
  f.apply();
  assert.deepEqual(f.published, [[help + '|3']]);
});

test('晚到的计划保留跟踪草稿，已代带可撤销，保持原样不会提交或重开', async () => {
  const f = await preflight({ peer: false });
  f.sync();
  f.input('track:i:hose').checked = false;
  f.quest.carried.add(help + '|1');
  f.room.quests.mate = ['chem'];
  f.sync();
  assert.equal(f.input('track:i:hose').checked, false);
  assert.equal(f.input(help).checked, true);
  f.input(help).checked = false;
  f.ignore();
  f.sync();
  assert.equal(f.dialog.open, false);
  assert.deepEqual(f.published, []);
  assert.equal(f.quest.hiddenObjectives.size, 0);
  f.s.preflight = { ...f.s.preflight, id: 11 };
  f.sync();
  assert.ok(f.input('track:i:hose').checked && f.input(help).checked);
  f.input(help).checked = false;
  f.apply();
  assert.deepEqual(f.published, [[]]);
  assert.equal(f.quest.hiddenObjectives.size, 0);
});

test('仅队友缺物时，停共享、缺协议、过期和离线不能提交代带', async () => {
  const f = await preflight({ mine: false });
  f.state.cfg.privateQuests = true;
  f.sync();
  assert.equal(f.dialog.open, false);
  f.state.cfg.privateQuests = false;
  f.room.caps = ['quests'];
  f.sync();
  assert.equal(f.dialog.open, false);
  f.room.caps.push('quest-plan');
  f.sync();
  assert.ok(f.dialog.open);
  f.room.status = 'off';
  f.sync();
  assert.equal(f.dialog.open, false);
  f.room.status = 'online';
  f.sync();
  f.input(help).checked = true;
  f.s.preflight.until = 0;
  f.apply();
  assert.deepEqual(f.published, []);
});

test('本局找钥匙与参与分开勾选，默认参与不会改动钥匙刷点或隐藏目标', async () => {
  const f = await preflight({ peer: false, keys: [['key']] });
  f.sync();
  assert.ok(f.input('track:k:key').checked);
  assert.equal(f.input('find:k:key').checked, false);
  f.input('find:k:key').checked = true;
  f.apply();
  assert.deepEqual([...f.searchKeys], ['k:key']);
  assert.equal(f.quest.hiddenObjectives.size, 0);
});
