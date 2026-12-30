'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { WebSocket } = require('ws');
const { createRoomServer } = require('../server');
const P = require('../protocol');

const room = P.roomKey('leadership-test');
const groups = [
  { name: '一队', members: ['alpha', 'bravo'], defaultLeaderId: 'bravo' },
  { name: '二队', members: ['charlie', 'delta'] },
];
const route = (op, target) => ({ t: 'route', op, target });
const mark = { t: 'callout', op: 'set', callout: { id: 'mark1', name: '木屋', map: 'woods', x: 5, y: 1, z: 4 } };
const line = { t: 'route', op: 'set', route: { mapId: 'woods', points: [{ x: 1, z: 1 }, { x: 5, z: 6 }] } };
const stroke = { t: 'anno', op: 'add', map: 'woods', id: 'stroke', kind: 'pen', pts: [{ x: 1, z: 3 }, { x: 2, z: 4 }] };

async function until(check) {
  for (let i = 0; i < 300; i++) {
    if (check()) return;
    await delay(10);
  }
  assert.fail('未收到预期消息 ' + String(check));
}

async function start(t, config, opts = {}) {
  const srv = createRoomServer({
    port: 0, host: '127.0.0.1', logLevel: 'error', persist: false, maxConnPerIp: 16,
    roomSquadsJson: config ? JSON.stringify({ [room]: config }) : '', ...opts,
  });
  const port = await new Promise(resolve => srv.start(resolve));
  const sockets = [];
  let closed = false;
  async function stop() {
    if (closed) return;
    closed = true;
    for (const socket of sockets) socket.terminate();
    await new Promise(resolve => srv.close(resolve));
  }
  t.after(stop);
  async function join(pid, extra = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    sockets.push(ws);
    const frames = [];
    ws.on('message', message => frames.push(JSON.parse(message)));
    await once(ws, 'open');
    const send = frame => ws.send(JSON.stringify(frame));
    send({ t: 'hello', v: 2, room, pid, routeCap: true, ...extra });
    await until(() => frames.length);
    // 同一连接上用 pong 确认之前的请求均已处理，不靠固定延时断言“没有广播”。
    async function sync(...messages) {
      const n = frames.length;
      messages.forEach(send);
      send({ t: 'ping' });
      await until(() => frames.slice(n).some(f => f.t === 'pong'));
    }
    const state = () => frames.findLast(f => f.t === 'room-route' || f.t === 'welcome');
    return { ws, frames, sync, state, first: frames[0] };
  }
  return { srv, join, stop };
}

test('申请仅代表本人，队长才可拒绝或移交，迟加入、撤回、断线与连接替换实时同步', async t => {
  const { join } = await start(t);
  const a = await join('alpha');
  const b = await join('bravo');
  const old = await join('legacy', { routeCap: false });
  assert.ok(a.first.caps.includes('leader-request'));
  assert.deepEqual(P.leadershipState(a.first), { leaderRequests: [], squadName: '', defaultLeaderId: null });
  await a.sync(route('request'), route('transfer', 'legacy'));
  await old.sync(route('request'));
  await b.sync(route('request', 'legacy'), route('request'), route('transfer', 'bravo'));
  assert.equal(b.state().leaderId, 'alpha');
  assert.deepEqual(b.state().leaderRequests, ['bravo']);
  assert.equal(b.frames.filter(f => f.t === 'room-route').length, 1);
  const c = await join('charlie');
  assert.deepEqual(c.first.leaderRequests, ['bravo']);
  await c.sync(route('decline', 'bravo'), route('cancel', 'bravo'), route('request'));
  assert.deepEqual(c.state().leaderRequests, ['bravo', 'charlie']);
  await a.sync(route('decline', 'bravo'));
  assert.deepEqual(a.state().leaderRequests, ['charlie']);
  await c.sync(route('cancel'));
  assert.deepEqual(c.state().leaderRequests, []);
  await c.sync(route('request'));
  c.ws.close();
  await until(() => a.frames.some(f => f.t === 'peer-left' && f.id === 'charlie'));
  assert.deepEqual(a.state().leaderRequests, []);
  await b.sync(route('request'));
  const replacement = await join('bravo');
  assert.deepEqual(replacement.first.leaderRequests, []);
  await replacement.sync(route('request'));
  await a.sync(route('transfer', 'bravo'));
  assert.equal(a.state().leaderId, 'bravo');
  assert.equal(a.state().hostId, 'bravo');
  assert.deepEqual(a.state().leaderRequests, []);
});

test('只设默认队长时，迟到自动接管，主动移交后重连不抢回，接任者离开再递补', async t => {
  const { join } = await start(t, { defaultLeaderId: 'bravo' });
  const a = await join('alpha', { nick: 'bravo' });
  const c = await join('charlie');
  assert.equal(a.first.leaderId, 'alpha');
  assert.equal(a.first.defaultLeaderId, 'bravo');
  await a.sync({ t: 'map', map: 'woods' }, mark, line);
  await c.sync(route('request'));
  assert.ok(c.state().squadRoute);
  const b = await join('bravo');
  assert.equal(b.first.leaderId, 'bravo');
  assert.equal(b.first.squadRoute, null);
  assert.deepEqual(b.first.callouts, []);
  assert.deepEqual(b.first.leaderRequests, []);
  await b.sync(route('transfer', 'charlie'));
  b.ws.close();
  await until(() => a.frames.some(f => f.t === 'peer-left' && f.id === 'bravo'));
  const back = await join('bravo');
  assert.equal(back.first.leaderId, 'charlie');
  await a.sync(route('request'));
  c.ws.close();
  await until(() => back.state().leaderId === 'bravo');
  assert.equal(back.state().defaultLeaderId, 'bravo');
  assert.deepEqual(back.state().leaderRequests, []);
});

test('同房小队与原组隔离共享、报点、申请和移交，标注落盘按组名恢复', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-squads-'));
  t.after(() => fs.rmSync(dataDir, { force: true, recursive: true }));
  const opts = { persist: true, dataDir };
  const { join, stop } = await start(t, { squads: groups }, opts);
  const b = await join('bravo');
  const c = await join('charlie');
  const e = await join('extra', { squadName: '一队', defaultLeaderId: 'extra', nick: 'bravo' });
  assert.equal(e.first.squadName, '');
  assert.equal(e.first.defaultLeaderId, null);
  assert.equal(e.first.leaderId, 'extra');
  assert.equal(c.first.squadName, '二队');
  assert.equal(c.first.leaderId, 'charlie');
  await b.sync({ t: 'map', map: 'woods' }, mark, line, stroke, { t: 'quests', ids: ['quest01'] });
  const a = await join('alpha');
  assert.deepEqual(a.first.peers.map(p => p.id), ['bravo']);
  assert.equal(a.first.callouts.length, 1);
  assert.equal(a.first.annos.woods[0].owner, 'bravo');
  assert.deepEqual(a.first.quests, { bravo: ['quest01'] });
  assert.ok(a.first.squadRoute);
  await a.sync(route('request'));
  assert.equal(a.state().squadName, '一队');
  assert.equal(a.state().defaultLeaderId, 'bravo');
  await b.sync(route('transfer', 'charlie'));
  assert.equal(b.state().leaderId, 'bravo');
  for (const peer of [c, e]) {
    await peer.sync();
    assert.deepEqual(peer.frames.map(f => f.t), ['welcome', 'pong']);
    await peer.sync(stroke);
  }
  const d = await join('delta');
  assert.deepEqual(d.first.peers.map(p => p.id), ['charlie']);
  assert.deepEqual(d.first.callouts, []);
  assert.deepEqual(d.first.leaderRequests, []);
  assert.deepEqual(d.first.quests, {});
  assert.equal(d.first.squadRoute, null);
  await stop();
  assert.equal(fs.readdirSync(dataDir).length, 3);
  assert.ok(fs.existsSync(path.join(dataDir, room + '.json')));
  const second = await start(t, { squads: [...groups].reverse() }, opts);
  for (const [pid, owner] of [['alpha', 'bravo'], ['delta', 'charlie'], ['other', 'extra']]) {
    const p = await second.join(pid);
    assert.equal(p.first.annos.woods[0].owner, owner);
  }
  await second.stop();
});

test('小队共用房间人数上限，满员仍可原身份重连，其他房间不受影响', async t => {
  const { join } = await start(t, { squads: groups }, { maxRoomPeers: 2 });
  await join('alpha');
  await join('charlie');
  assert.equal((await join('extra')).first.code, 'room-full');
  assert.equal((await join('alpha')).first.t, 'welcome');
  const other = await join('alpha', { room: P.roomKey('unconfigured') });
  assert.equal(other.first.squadName, '');
  assert.equal(other.first.defaultLeaderId, null);
});

test('错配拒绝启动且错误信息不含房间或成员标识，Compose 透传可选环境变量', () => {
  const invalid = [
    { defaultLeaderId: 'bad' }, { squads: {} }, { members: ['alpha'] },
    { squads: [groups[0], groups[0]] }, { squads: [...groups, { name: '三队', members: ['alpha'] }] },
    { defaultLeaderId: 'alpha', squads: groups }, { squads: [{ ...groups[0], defaultLeaderId: 'charlie' }] },
    { squads: [{ name: '', members: ['alpha'] }] }, { squads: [{ name: '三队', members: [] }] },
  ];
  for (const raw of ['{ "alpha"', '[]', '{"bad":{}}', ...invalid.map(conf => JSON.stringify({ [room]: conf }))]) {
    assert.throws(() => createRoomServer({ roomSquadsJson: raw }), err =>
      err.message.includes('ROOM_SQUADS_JSON') && !err.message.includes(room) && !err.message.includes('alpha'));
  }
  const compose = fs.readFileSync(path.resolve(__dirname, '../docker-compose.yml'), 'utf8');
  assert.ok(compose.includes('ROOM_SQUADS_JSON: "${ROOM_SQUADS_JSON:-}"'));
});
