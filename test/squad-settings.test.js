'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateHotkeyPatch } = require('../src/hotkey-enabled');
const { keyFromCode, hookKeyMap, eventShortcut, useSystemHotkey } = require('../src/game-hotkey-gate');
const { peerTaskDemands } = require('../src/item-demand');

test('捕获、手输、启用和改截图键都校验同一个组合，不改旧设置', () => {
  const config = { ocrHotkey: 'Ctrl+Alt+num5', miniHotkey: 'F6', bigMapHotkey: 'F9', gameScreenshotKey: 'Numpad3' };
  const slots = { miniSizeUpHotkey:{}, miniSizeDownHotkey:{}, routeCompleteHotkey:{}, routeToggleHotkey:{}, ocrHotkey: { label: '查价' }, miniHotkey: { label: '雷达' }, bigMapHotkey: { label: '大地图' } };
  const validate = patch => validateHotkeyPatch(config, patch, slots);
  assert.throws(() => validate({ miniHotkey: 'Alt+CommandOrControl+Numpad5' }), /冲突.*查价.*雷达/);
  assert.throws(() => validate({ ocrHotkey: 'num3' }), /游戏截图.*查价/);
  assert.throws(() => validate({ gameScreenshotKey: 'F6' }), /游戏截图.*雷达/);
  assert.throws(() => validate({ ocrHotkey: 'Ctrl+A+B' }), /无效/);
  assert.doesNotThrow(() => validate({ ocrHotkey: 'F9' }));
  assert.doesNotThrow(() => validate({ ocrHotkey: '3' }));
  assert.doesNotThrow(() => validate({ miniHotkey: 'F9', bigMapHotkey: 'F6', hotkeyEnabled: { bigMapHotkey: true } }));
  assert.throws(() => validate({ bigMapHotkey: 'F6', hotkeyEnabled: { bigMapHotkey: true } }), /冲突/);
  config.miniSpawnGuide = true;
  assert.doesNotThrow(() => validate({ ocrHotkey: 'Shift+=' }));
  assert.doesNotThrow(() => validate({ gameScreenshotKey: 'Backquote' }));
  assert.doesNotThrow(() => validate({ gameScreenshotKey: 'Shift+Equal', miniHotkey: '=', ocrHotkey: 'numadd' }));
  assert.throws(() => validate({ gameScreenshotKey: 'Shift+Equal', ocrHotkey: '+' }), /游戏截图.*查价/);
  assert.throws(() => validate({ gameScreenshotKey: 'NumpadAdd', miniHotkey: 'numadd' }), /游戏截图.*雷达/);
  assert.throws(() => validate({ gameScreenshotKey: 'Equal', ocrHotkey: '=' }), /游戏截图.*查价/);
  assert.doesNotThrow(() => validate({ miniSpawnGuide: false, ocrHotkey: 'Shift+=' }));
  assert.equal(config.ocrHotkey, 'Ctrl+Alt+num5');
});

test('小键盘在捕获、数字锁定切换、修饰键与非拦截监听间保持同一标识', async () => {
  const { keyboardBindings } = await import('../renderer/common/hotkey-board.js');
  const codes = { NumpadMultiply:'nummult', NumpadDivide:'numdiv', NumpadDecimal:'numdec', NumpadEnter:'numenter',
    NumpadAdd:'numadd', NumpadSubtract:'numsub', NumpadDelete:'numdec', NumpadEnd:'num1', NumpadInsert:'num0' };
  for (let n = 0; n <= 9; ++n) codes['Numpad' + n] = 'num' + n;
  for (const [code, key] of Object.entries(codes)) {
    assert.equal(keyFromCode(code), key);
    assert.equal(eventShortcut(hookKeyMap({ [code]: 32 }).get(32), { ctrlKey: true }), 'Control+' + key);
    assert.equal(useSystemHotkey('miniHotkey', 'Control+' + key), false);
  }
  const board = keyboardBindings([['num1','查价'], ['Control+num1','雷达'], ['1','大地图']]);
  assert.deepEqual(board.get('num1'), ['num1 · 查价', 'Control+num1 · 雷达']);
  assert.deepEqual(board.get('1'), ['1 · 大地图']);
});

const tasks = [{ id: 'q', name: '测试任务', maps: ['m'], objectives: [
  { id: 'a', maps: ['m'], requiredKeys: [['key']], zones: [{map:'m',x:1,z:2}], type: 'visit' },
  { id: 'b', maps: ['m'], type: 'giveItem', item: 'food', count: 2, foundInRaid: true },
] }];
const room = { status: 'online', quests: { one:['q'], two:['q'], three:[] }, peers: [
  {id:'one', nick:'甲', plan:{hidden:['b']}}, {id:'two', nick:'乙', plan:{hidden:['a']}}, {id:'three'}, {id:'off'},
] };

test('查价只查询开启共享且仍需要物品的队友，关闭或掉线不返回旧结果', () => {
  assert.deepEqual(peerTaskDemands(tasks, 'key', room, {}), []);
  const query = (item, r = room) => peerTaskDemands(tasks, item, r, {peers:true});
  assert.deepEqual(query('key').map(r => r.text), ['甲 · 测试任务']);
  assert.deepEqual(query('food').map(r => [r.text, r.fir]), [['乙 · 测试任务', true]]);
  assert.deepEqual(query('key', { ...room, status: 'reconnecting' }), []);
  assert.deepEqual(query('key', { ...room, quests: {one:[]} }), []);
});

test('本人的已完成和隐藏目标不会吞掉队友任务，按队友各自剩余目标过滤', async () => {
  const { filterTasks } = await import('../renderer/common/quest-filter.js');
  const filter = { peerCheckedOnly:true, peerChecked:new Set(['q']), mapId:'m', doneIds:new Set(['q']),
    blockedObjectives:new Set(['a']), completedObjectives:new Set(['a']) };
  const run = opts => filterTasks(tasks, new Map(), { ...filter, ...opts }).length;
  assert.equal(run({}), 1);
  assert.equal(run({ showDone:true, doneIds:new Set() }), 1);
  assert.equal(run({ peerHidden:new Map([['q',new Set(['a'])]]) }), 0);
  assert.equal(run({ peerCheckedOnly:false }), 0);
});

test('顺路与要带共用成员范围，本局不参与的钥匙只保留实际需要者', async () => {
  const { routeOwners, sharingPeers, selectedMembers } = await import('../renderer/common/quest-members.js');
  const { memberCarryForMap } = await import('../renderer/common/phase6-map-ui.js');
  const { keyNeededBy } = await import('../renderer/common/quest-carry-view.js');
  const members = [{id:'self',name:'我',options:{checked:new Set(['q']),hiddenObjectives:new Set(['a','b'])}},
    ...sharingPeers(room).map(p => ({id:p.id,name:p.nick,options:{checked:new Set(room.quests[p.id]),hiddenObjectives:new Set(p.plan.hidden)}}))];
  assert.deepEqual(members.map(m => m.id), ['self','one','two']);
  for (const [choice, names] of [[null,['甲']], [['self'],[]], [['one','two'],['甲']], [['self','two'],[]], [['off'],[]]]) {
    const visible = selectedMembers(members, choice && new Set(choice));
    assert.deepEqual(routeOwners(visible,'q','a').map(m => m.name), names);
    const bring = memberCarryForMap(tasks,'m',visible,{itemName: id => id});
    assert.equal(bring.keys.length, names.length);
    assert.deepEqual(keyNeededBy(bring.members,['key']), names);
  }
  members[0].options.hiddenObjectives.clear();
  members[0].options.doneIds = new Set(['q']);
  assert.deepEqual(routeOwners(members,'q','a').map(m => m.name), ['甲']);
});

test('英文地图均有来源修订，第二赛季仅使用当季物品 ID、有效坐标与独立点位', () => {
  const facts = require('../data/wiki-map-facts.json');
  const maps = require('../data/maps-dump.json').maps.map(m => m.detail).filter(d => !d.id.startsWith('halloween-'));
  for (const m of maps) {
    const f = facts[m.id];
    assert.ok(f.revision && f.players && f.duration);
    assert.equal(f.source, m.wiki);
  }
  const season = require('../data/season-2.json');
  const economy = require('../data/economy-dump.json').items.filter(i => i.nameEn?.endsWith('(Season 2)'));
  assert.equal(season.season, 2);
  assert.equal(Object.keys(season.types).length, 8);
  const ids = new Set();
  for (const [id, map] of Object.entries(season.maps)) {
    const [[a,b],[c,d]] = maps.find(m => m.id === id).bounds;
    for (const p of map.points) {
      assert.ok(economy.some(i => i.id === p.itemId));
      assert.equal(p.type, season.types[p.itemId].type);
      assert.ok([p.x,p.y,p.z].every(Number.isFinite) && (a-p.x)*(c-p.x)<=0 && (b-p.z)*(d-p.z)<=0);
      ids.add(p.uuid);
    }
  }
  assert.ok(ids.size >= 63);
  assert.equal(ids.size, season.total);
});
