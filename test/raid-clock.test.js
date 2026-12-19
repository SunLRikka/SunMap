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
test('静止按 4.5 m/s，动态留 90 秒、固定不足五分钟，每条件每局一次', () => {
  assert.equal(evacuationETA(state, map, 1001), 100);
  assert.equal(evacuationETA({ ...state, raidExtracts: { mapId: 'a', entries: [] } }, map, 1001), Infinity);
  const clock = createRaidClock();
  clock.sync(1, 300);
  assert.equal(clock.check(1, 'fixed'), false);
  assert.equal(clock.check(2, 'fixed'), true);
  assert.equal(clock.check(2, 'dynamic', state, map), false);
  assert.equal(clock.check(110001, 'dynamic', state, map), true);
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
