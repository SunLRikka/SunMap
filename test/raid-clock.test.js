'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLogLine } = require('../src/parsers');
const { readClock, createRaidClock, evacuationETA, endRaidPatch } = require('../src/raid-clock');
const map = { id: 'a', raidDuration: 35, extracts: [
  { id: 'x', position: { x: 450, z: 0 } }, { condition: 'key', position: { x: 1, z: 0 } }] };
const pos = { x: 0, z: 0 };
const state = { mapId: 'a', position: pos, trail: [{ ...pos, at: 1 }, { ...pos, at: 1001 }] };

test('GameStarted 按图计时，右上角 OCR 补起或覆盖，重连不延时', () => {
  const clock = createRaidClock();
  assert.equal(clock.start(1, map), 2100001);
  assert.equal(clock.sync(2, 50), 50002);
  assert.equal(clock.start(3, map), 50002);
  clock.reset();
  assert.equal(clock.start(4, map, { a: 5 }), 300004);
  const line = { confidence: .92, text: '0:03：05', box: [[410, 23]] };
  assert.equal(readClock([{ ...line, text: '4:60' }, line]), 185);
  assert.equal(readClock([{ ...line, box: [[410, 200]] }]), null);
  clock.reset();
  assert.equal(clock.sync(30, 5), 5030);
});
test('静止按 3 m/s，动态留 90 秒、固定不足五分钟，每条件每局一次', () => {
  assert.equal(evacuationETA(state, map, 1001), 150);
  assert.equal(evacuationETA({ ...state, raidExtracts: { mapId: 'a', entries: [] } }, map, 1001), Infinity);
  const clock = createRaidClock();
  clock.sync(1, 300);
  assert.equal(clock.check(1, 'fixed'), false);
  assert.equal(clock.check(2, 'fixed'), true);
  assert.equal(clock.check(2, 'dynamic', state, map), false);
  assert.equal(clock.check(60000, 'dynamic', state, map), false);
  assert.equal(clock.check(60001, 'dynamic', state, map), true);
  clock.sync(3, 100);
  assert.equal(clock.check(4, 'dynamic', state, map), false);
  assert.equal(clock.check(4, 'fixed'), false);
  clock.reset();
  clock.sync(5, 60);
  assert.equal(clock.check(6, 'fixed'), true);
});
test('战局结束和主菜单清理，复盘只留轨迹', () => {
  for (const token of ['GameEnded:', 'MainMenu', 'CompleteSelectedProfile']) {
    assert.equal(parseLogLine('2026-12-19 10:00:00.000|Info|application|' + token).type, 'profile-selected');
  }
  const patch = endRaidPatch(state, true, 42);
  for (const key of ['position','quaternion','headingDeg','positionAt','raidExtracts','raidDeadline','localRoute']) assert.equal(patch[key], null);
  assert.equal(patch.trail, state.trail);
  assert.deepEqual(endRaidPatch(state, false).trail, []);
});

test('动态预警跟随手选终点、阵营和本局可用列表，自动判断避开随机和有条件的出口', () => {
  const detail = { ...map, extracts: [
    ...map.extracts,
    { id: 'scav', faction: 'scav', position: { x: 90, z: 0 } },
    { id: 'car', name: '黑车', position: { x: 9, z: 0 } },
    { id: 'random', isRandomExtract: true, position: { x: 18, z: 0 } },
  ] };
  assert.equal(evacuationETA(state, detail, 1001), 150);
  assert.equal(evacuationETA(state, detail, 1001, 'scav'), 30);
  const localRoute = { mapId: 'a', fixedExit: true, points: [pos, { x: 900, z: 0 }] };
  assert.equal(evacuationETA({ ...state, localRoute }, detail, 1001), 300);
  assert.equal(evacuationETA({ ...state, localRoute: { ...localRoute, mapId: 'b' } }, detail, 1001), 150);
  const raidExtracts = { mapId: 'a', entries: [{ id: 'scav', status: 'available' }, { id: 'car', status: 'available' }] };
  assert.equal(evacuationETA({ ...state, raidExtracts }, detail, 1001), 30);
});

test('只识别到信号弹时不自动估算撤离路程，手选漏识别出口后按玩家指定位置估算', () => {
  const flare = { id: 'flare', name: '河畔之路（信号弹）', position: { x: 9, z: 0 } };
  const detail = { ...map, extracts: [map.extracts[0], flare] };
  const raidExtracts = { mapId: 'a', entries: [{ id: 'flare', status: 'conditional' }] };
  const localRoute = { mapId: 'a', fixedExit: true, points: [pos, map.extracts[0].position] };
  assert.equal(evacuationETA({ ...state, raidExtracts }, detail, 1001), Infinity);
  assert.equal(evacuationETA({ ...state, raidExtracts, localRoute }, detail, 1001), 150);
  const clock = createRaidClock();
  clock.sync(0, 301);
  assert.equal(clock.check(0, 'dynamic', { ...state, raidExtracts }, detail), false);
  assert.equal(clock.check(2000, 'dynamic', { ...state, raidExtracts }, detail), true);
  assert.equal(clock.check(3000, 'dynamic', { ...state, raidExtracts }, detail), false);
});

test('PvE 禁用合作出口后，已识别和指定的合作出口均不进入动态预警', () => {
  const coop = { id: 'coop', faction: 'shared', name: 'Scav 营地（合作撤离点）', position: { x: 45, z: 0 } };
  const detail = { id: 'a', extracts: [coop] };
  const raidExtracts = { mapId: 'a', entries: [{ id: 'coop', status: 'available' }] };
  const localRoute = { mapId: 'a', fixedExit: true, points: [pos, coop.position] };
  const pve = { ...state, gameMode: 'pve', raidRole: 'scav', raidExtracts, localRoute };
  assert.equal(evacuationETA(pve, detail, 1001), Infinity);
  assert.equal(evacuationETA({ ...pve, showPveCoopExtracts: true }, detail, 1001), 15);
  assert.equal(evacuationETA({ ...pve, gameMode: 'regular' }, detail, 1001), 15);
});

test('短距离参考当前速度，停下、长距离和过期采样按持续赶路估计', () => {
  const sprint = { ...state, trail: [{ x: -40, z: 0, at: 1 }, { ...pos, at: 8001 }] };
  const near = { ...map, extracts: [{ position: { x: 60, z: 0 } }] };
  assert.equal(evacuationETA(sprint, near, 8001), 15);
  assert.equal(evacuationETA(sprint, near, 25000), 20);
  assert.equal(evacuationETA(sprint, map, 8001), 150);
});

test('主图和雷达只用一个倒计时，进场预估、正式开局和截图校时依次更新，关闭时不预警', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const renderer = name => fs.readFileSync(path.join(__dirname, '..', 'renderer', name), 'utf8');
  const clock = createRaidClock();
  let now = 1000;
  const displays = ['map', 'minimap'].map(name => {
    const source = renderer(name + '.js');
    assert.match(source, /updateRaidClock\(s, view\)/);
    assert.doesNotMatch(source, /\braidClock\(|raidStartedAt/);
    assert.equal(renderer(name + '.html').match(/id="raid-clock"/g)?.length, 1);
    const el = { style: {} };
    const update = vm.runInNewContext(renderer('common/raid-clock.js').replace('export function', 'function') +
      '\nupdateRaidClock', { Date: { now: () => now }, document: { getElementById: () => el },
      setInterval() {}, clearInterval() {} });
    return (raidDeadline, raidWarning = null) => {
      update({ raidDeadline, raidWarning }, {});
      return el;
    };
  });
  const show = (deadline, warning, text) => {
    for (const display of displays) {
      const el = display(deadline, warning);
      assert.equal(el.textContent, text);
      assert.equal(el.hidden, !deadline);
    }
  };
  show(clock.estimate(now, map, { a: 3 }), null, '3:00');
  now += 10000;
  show(clock.start(now, map, { a: 3 }), null, '3:00');
  const deadline = clock.sync(now, 120);
  show(deadline, null, '2:00');
  assert.equal(clock.estimate(now, map), deadline);
  assert.equal(clock.check(now, 'off', state, map), false);
  assert.equal(clock.check(now, 'dynamic', state, map), true);
  show(deadline, now, '快撤不掉！ 2:00');
  show(deadline, null, '2:00');
  clock.reset();
  show(null, null, '');
});
