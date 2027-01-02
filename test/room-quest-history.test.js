'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadRoomQuestHistory } = require('../src/room-quest-history');
const { RoomClient, normalizeConfig } = require('../src/room-client');
const { pruneRoomToOnline } = require('../renderer/common/room.js');
const { bindMemberPickers, offlineQuestMembers, sharingPeers, selectedCarryPeers } = require('../renderer/common/quest-members.js');
const { peerQuestIndex, filterTasks } = require('../renderer/common/quest-filter.js');
const { roomQuestRenderSignature } = require('../renderer/common/quest-render-state.js');
const { createRoomServer } = require('../server/server');

const options = { url: '127.0.0.1', roomId: 'private-room', pass: 'private-pass', peerId: 'local01', port: 12816 };
const cfg = normalizeConfig(options);
const peer = { id: 'player1', nick: '甲', quests: ['questB', 'questA'], plan: { hidden: ['done1'] } };

async function fixture(t) {
  const root = path.resolve(__dirname, '../output');
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'offline-quests-'));
  const file = path.join(dir, 'room-quest-history.json');
  const state = { mode: 'pve', file };
  const load = () => loadRoomQuestHistory(file, () => state.mode, msg => assert.fail(msg));
  state.history = await load();
  state.reload = async () => { state.history.flush(); state.history = await load(); };
  t.after(() => {
    state.history.flush();
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  return state;
}

test('设施离房保留并跨重启，隔离房间和模式，手动删除校验快照，在线撤回覆盖全部档位', async t => {
  const f = await fixture(t);
  const needs = {mode:'pve',levels:{stash:3},rows:[['a'.repeat(24),'stash',4,2,false,true]],inventory:{raw:64}};
  const view = () => f.history.offlineHideouts(cfg,[]);
  f.history.receiveHideout(cfg,peer,needs,111);
  f.history.receiveHideout(cfg,peer,{...needs,mode:'pvps',levels:{stash:2}},112);
  await f.reload();
  const [record] = view();
  assert.equal(record.levels.stash,3);
  assert.equal(record.inventory,undefined);
  assert.deepEqual(f.history.offlineHideouts(cfg,[peer]),[]);
  assert.deepEqual(f.history.offlineHideouts(normalizeConfig({...options,roomId:'other'}),[]),[]);
  assert.ok(!f.history.forgetHideout(cfg,[peer],record));
  f.history.receiveHideout(cfg,peer,needs,113);
  assert.ok(!f.history.forgetHideout(cfg,[],record));
  assert.ok(f.history.forgetHideout(cfg,[],view()[0]));
  await f.reload();
  assert.deepEqual(view(),[]);
  f.mode='pvps';
  assert.equal(view()[0].levels.stash,2);
  f.history.receiveHideout(cfg,peer,null,114);
  await f.reload();
  assert.deepEqual(view(),[]);
});

test('记住合法队号，更新记录时清掉无效标记，忘记后不再返回', async t => {
  const f=await fixture(t);
  f.history.receive(cfg,{...peer,memberMark:'甲'},100);
  await f.reload();
  assert.equal(f.history.offline(cfg,[])[0].memberMark,'甲');
  f.history.receive(cfg,{...peer,memberMark:'123'},200);
  await f.reload();
  const [saved]=f.history.offline(cfg,[]);
  assert.equal('memberMark' in saved,false);
  assert.equal(f.history.forget(cfg,[],saved),true);
  assert.deepEqual(f.history.offline(cfg,[]),[]);
});

test('离线任务跨重启保留，按服务端、房间、口令、角色和模式隔离，只写白名单字段', async t => {
  const f = await fixture(t);
  f.history.receive(cfg, { ...peer, pos: { x: 12 }, map: 'forest', extracts: ['exit'], carried: ['food'] }, 100);
  f.mode = 'pvps';
  f.history.receive(cfg, { ...peer, quests: ['questC'] }, 200);
  await f.reload();
  const body = fs.readFileSync(f.file, 'utf8');
  for (const key of [cfg.roomKey, options.roomId, options.pass, options.url, 'forest', 'exit', 'food', 'local01']) {
    assert.ok(!body.includes(key));
  }
  assert.deepEqual(Object.keys(JSON.parse(body).rows[0]).sort(), ['at', 'hidden', 'id', 'mode', 'nick', 'quests', 'scope']);
  for (const patch of [{ url:'localhost' }, { port:12346 }, { roomId:'other' }, { pass:'other' }, { peerId:'other' }]) {
    assert.deepEqual(f.history.offline(normalizeConfig({ ...options, ...patch }), []), []);
  }
  const reused = normalizeConfig(options);
  assert.equal(f.history.offline(reused, []).length, 1);
  reused.roomKey = normalizeConfig({ ...options, roomId:'other' }).roomKey;
  assert.deepEqual(f.history.offline(reused, []), []);
  const [old] = f.history.offline(cfg, []);
  assert.deepEqual(old.quests, ['questC']);
  f.mode = 'regular';
  assert.deepEqual(f.history.offline(cfg, []), []);
  f.mode = 'pve';
  assert.deepEqual(f.history.offline(cfg, [peer]), []);
  assert.equal(f.history.forget(cfg, [], old), false);
  const [pve] = f.history.offline(cfg, []);
  assert.deepEqual(pve.quests, ['questA', 'questB']);
  assert.equal(pve.at, 100);
  assert.deepEqual(pve.hidden, ['done1']);
  assert.equal(f.history.forget(cfg, [peer], pve), false);
  assert.equal(f.history.forget(cfg, [], pve), true);
  await f.reload();
  assert.deepEqual(f.history.offline(cfg, []), []);
  f.mode = 'pvps';
  assert.deepEqual(f.history.offline(cfg, []), [old]);
});

test('只有真实共享更新同步时间，重连整份替换，清空和撤回不再回显，旧菜单不能删除新记录', async t => {
  const f = await fixture(t);
  let now = 1000;
  const client = new RoomClient({ questHistory:f.history, now:() => now });
  client.cfg = cfg;
  t.after(() => client.destroy());
  const receive = msg => client.onMessage(JSON.stringify(msg));
  const welcome = { t:'welcome', self:{ id:cfg.peerId }, caps:['quests','share-status'], peers:[peer] };
  const left = () => receive({ t:'peer-left', id:peer.id });
  receive({ ...welcome, quests:{ ghost:['questB'], [peer.id]:['questX'] } });
  assert.deepEqual(client.snapshot().offlineQuests, []);
  now = 1200;
  receive({ t:'peer-pos', id:peer.id, map:'woods', x:1, y:0, z:3 });
  left();
  const [old] = client.snapshot().offlineQuests;
  assert.equal(old.at, 1000);
  assert.deepEqual(old.quests, ['questX']);
  receive({ t:'peer-join', peer });
  assert.deepEqual(client.snapshot().offlineQuests, []);
  receive({ t:'peer-quests', id:peer.id, ids:['questY'] });
  left();
  assert.equal(f.history.forget(cfg, [], old), false);
  assert.deepEqual(client.snapshot().offlineQuests[0].quests, ['questY']);
  receive(welcome);
  receive({ t:'peer-quests', id:peer.id, ids:[] });
  left();
  assert.deepEqual(client.snapshot().offlineQuests, []);
  receive(welcome);
  f.mode = 'regular';
  receive({ t:'peer-quests', id:peer.id, ids:['questZ'] });
  f.mode = 'unknown';
  receive({ t:'peer-sharing', id:peer.id, sharing:{ position:true, tasks:false } });
  left();
  f.mode = 'regular';
  assert.deepEqual(client.snapshot().offlineQuests, []);
  f.mode = 'pve';
  assert.deepEqual(client.snapshot().offlineQuests, []);
});

test('离线队友仅供任务列表规划，隐藏已完成目标，不参与携带、F8、地图人员或房间同步', async t => {
  const f = await fixture(t);
  f.history.receive(cfg, peer, 1000);
  const room = pruneRoomToOnline({ status:'off', peers:[], quests:{}, offlineQuests:f.history.offline(cfg, []) });
  assert.deepEqual(room.quests, {});
  assert.deepEqual(sharingPeers(room), []);
  assert.deepEqual(selectedCarryPeers(room, null), []);
  assert.deepEqual(offlineQuestMembers(room, 'regular'), []);
  const members = offlineQuestMembers(room, 'pve');
  assert.equal(members.length, 1);
  assert.match(members[0].name, /甲.*离线/);
  assert.equal(members[0].sync, undefined);
  assert.match(offlineQuestMembers(room,'pve',true)[0].sync, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.notEqual(roomQuestRenderSignature(room, []), roomQuestRenderSignature({ ...room, offlineQuests:[] }, []));
  const tasks = peer.quests.map((id, i) => ({ id, name:id, maps:['woods'], objectives:[{ id:i ? 'done1' : 'pending1', type:'shoot', maps:['woods'] }] }));
  const quest = { tasksById:new Map(tasks.map(t=>[t.id,t])), listPeers:new Map(members.map(m=>[m.peerId,m])) };
  const js = fs.readFileSync(path.resolve(__dirname, '../renderer/map.js'), 'utf8');
  const ctx = vm.createContext({ quest, state:{room}, currentMapId:()=> 'woods' });
  vm.runInContext(js.slice(js.indexOf('function listPeersFor('), js.indexOf('function questOwnersOf(')), ctx);
  quest.visiblePeerQuests = ctx.visiblePeerQuests(members);
  quest.peerIdx = peerQuestIndex(quest.visiblePeerQuests);
  assert.deepEqual([...quest.peerIdx.ids], ['questB']);
  const filtered = filterTasks(tasks, new Map(), { peerCheckedOnly:true, peerChecked:quest.peerIdx.ids, showKill:true, locationOnly:false });
  assert.deepEqual(filtered.map(t => t.id), ['questB']);
  assert.match(js, /function questMembers\([^)]*\)[\s\S]*?sharingPeers\(state.room\)/);
  for (const name of ['questMembers', 'remainingRouteTaskPoints', 'publishQuestPlan', 'syncQuestLayer']) {
    const start = js.indexOf('function ' + name + '(');
    assert.ok(start > 0);
    assert.doesNotMatch(js.slice(start, js.indexOf('\n}', start)), /offlineQuestMembers|listPeersFor|offlineQuests/);
  }
});

test('回环房间中离场保留任务，重入用新清单覆盖，未见过共享的第三人收不到本机快照', async t => {
  const f = await fixture(t);
  const server = createRoomServer({ host:'127.0.0.1', port:0, logLevel:'error' });
  const port = await new Promise(resolve => server.start(resolve));
  const clients = [];
  t.after(() => { for (const c of clients) c.destroy(); server.close(); });
  async function waitUntil(condition) {
    const end = Date.now() + 4500;
    while (!condition() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(condition());
  }
  async function join(id, history, tasks = []) {
    const c = new RoomClient({ questHistory:history });
    clients.push(c);
    c.sendQuests(tasks);
    c.applyConfig({ ...options, port, nick:id, peerId:id, enabled:true, shareQuests:true });
    await waitUntil(() => c.snapshot().status === 'online');
    return c;
  }
  const b = await join('local01', f.history);
  const a = await join('player1', null, ['questA']);
  await waitUntil(() => b.snapshot().quests.player1?.includes('questA'));
  a.disconnect();
  await waitUntil(() => b.snapshot().offlineQuests.length === 1);
  assert.deepEqual(b.snapshot().offlineQuests[0].quests, ['questA']);
  assert.deepEqual(b.snapshot().peers, []);
  assert.deepEqual(b.snapshot().quests, {});
  const c = await join('third01');
  assert.deepEqual(c.snapshot().quests, {});
  assert.deepEqual(c.snapshot().peers.find(p => p.id === 'local01').quests, []);
  const again = await join('player1', null, ['questB']);
  await waitUntil(() => b.snapshot().quests.player1?.includes('questB'));
  assert.deepEqual(b.snapshot().offlineQuests, []);
  again.disconnect();
  await waitUntil(() => b.snapshot().offlineQuests.length === 1);
  assert.deepEqual(b.snapshot().offlineQuests[0].quests, ['questB']);
});

test('离线记录在队友选择器标注时间，清除只作用于本地，不触发路线或共享变更', async t => {
  const f = await fixture(t);
  f.history.receive(cfg, peer, 1000);
  const members = () => offlineQuestMembers({ offlineQuests:f.history.offline(cfg, []) }, 'pve', true);
  function element(id) {
    return { id, children:[], dataset:{ showCount:String(id === 'quest-peers') },
      addEventListener(type, fn) { this[type] = fn; }, setAttribute() {}, matches() { return false; },
      replaceChildren() { this.children = []; }, append(...args) { this.children.push(...args); },
      querySelectorAll() { return []; } };
  }
  const buttons = {};
  const doc = { createElement:element, body:element(), getElementById:id => (buttons[id] = element(id)) };
  const prior = global.document;
  global.document = doc;
  try {
    const { pickPeers } = bindMemberPickers(doc, () => assert.fail('清除时不应改动实时选择'), request => {
      assert.equal(f.history.forget(cfg, [], request), true);
    });
    assert.equal(pickPeers(members()).length, 1);
    const button = buttons['quest-peers'];
    assert.match(button.textContent, /离线 1/);
    pickPeers.restore(['self', ...members().map(m => m.id)]);
    pickPeers(members());
    assert.equal(button.popoverTargetElement.children[0].children[0].checked, true, '选中本人不影响全部队友的勾选状态');
    const time = button.popoverTargetElement.children[2].textContent;
    const clear = buttons['peer-history-rows'].children[0].children[1];
    assert.match(time, /同步于 .*\d\d:\d\d$/);
    assert.equal(clear.textContent, '清除记录');
    clear.onclick();
    assert.deepEqual(pickPeers(members()), []);
    assert.equal(button.hidden, true);
  } finally {
    if (prior === undefined) delete global.document;
    else global.document = prior;
  }
});
