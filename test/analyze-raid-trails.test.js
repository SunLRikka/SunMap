'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitRaids, samples, summarize, fieldCandidates } = require('../tools/analyze-raid-trails');

const shot = (seconds, x, stamina) => ({ type: 'shot', ts: seconds * 1000, x, z: 0, stamina });

test('容器复核排除背后、跨层和远点，同局重连只算一局，不输出玩家坐标与身份', () => {
  const camera = { x: .03, y: 1, z: 0, quaternion: [0, 0, 0, 1], file: 'private.png' };
  const candidates = [[0, 0, 1], [0, 3, 1], [0, 1, -1], [0, 0, 3], [1, 0, 0]];
  const lookup = key => key === 'factory' && { id: 'regular', lootContainers: candidates.map(([x, y, z]) =>
    ({ lootContainer: { name: '包', normalizedName: 'bag' }, position: { x, y, z } })) };
  const season = { season: 2, types: { doc: { name: '文件' } }, maps: { regular: {
    points: [{ type: 'test', itemId: 'doc', x: 0, y: 1, z: -.9 }],
  } } };
  const raid = { map: 'factory', identity: 'private-raid', points: [camera, { ...camera, quaternion: null }] };
  const result = fieldCandidates([raid, { ...raid }, { ...raid, identity: 'another' },
    { ...raid, map: 'halloween-factory' }], lookup, season);
  assert.deepEqual(result.map(c => [c.group, c.frames, c.raids]), [['loot:bag', 3, 2], ['season:test', 3, 2]]);
  assert.deepEqual(result[0].position, { x: 0, y: 0, z: 1 });
  assert.doesNotMatch(JSON.stringify(result), /private|0\.03/);
  assert.equal(fieldCandidates([raid], lookup, { ...season, season: 1 }).length, 1);
});

test('开局前、退局后和跨会话孤点不算，重连同局不把两段连起来', () => {
  const load = { type: 'scene-preset', raidCode: 'factory_event' };
  const connect = { type: 'network-game-create', raidIdentity: { sid: 'private-raid' } };
  const go = { type: 'game-started' };
  const raids = splitRaids([
    { ...load, ts: 0 }, { ...connect, ts: 500 }, { ...go, ts: 2000 },
    { type: 'session', ts: 5000 }, { ...load, ts: 7000 }, { ...connect, ts: 7100 },
    { ...go, ts: 8000 }, { type: 'profile-selected', ts: 11000 },
  ], [shot(1, 50), shot(3, 0), shot(4, 2), shot(6, 3), shot(9, 25), shot(10, 30), shot(12, 31)]);
  assert.equal(raids[0].map, 'halloween-factory');
  const s = summarize(raids);
  assert.deepEqual([s.raids, s.segments, s.positioned, s.total.meters], [1, 2, 4, 7]);
  assert.ok(!JSON.stringify(s).includes('private-raid'));
});

test('不跨缺帧，不平均每帧速度，不把无体力条或满体力截断当成回体证据', () => {
  const points = [shot(0, 0), shot(1, 5), shot(10, 5), shot(35, 95), shot(36, 200), shot(36, 201)];
  assert.equal(samples(points).length, 2);
  const s = summarize([{ map: 'woods', points }]);
  assert.equal(s.total.mps, .5);
  assert.equal(s.total.lowDisplacementPct, 90);
  assert.equal(s.moving.mps, 5);
  assert.equal(s.sprintMps.n, 0);
  assert.equal(s.sustainedMps.n, 0);
  const run = summarize([{ map: 'woods', points: [shot(0, 0, .9), shot(10, 50, .5),
    shot(20, 76, .75), shot(30, 102, 1)] }]);
  assert.equal(run.projectedSprintSeconds.median, 25);
  assert.equal(run.projectedSprintMeters.median, 125);
  assert.equal(run.walkingRecoveryPctPerSec.n, 1);
  assert.equal(run.walkingRecoveryPctPerSec.median, 2.5);
});

test('持续赶路用独立的直行段，折返和断点不能拼足一分钟', () => {
  const points = Array.from({ length: 13 }, (_, i) => shot(i * 10, i * 30));
  const stats = p => summarize([{ map: 'customs', points: p }]);
  assert.equal(stats(points).sustainedMps.n, 2);
  assert.equal(stats(points).etaErrorSec.median, 0);
  assert.equal(stats(points.filter((_, i) => i !== 3 && i !== 9)).sustainedMps.n, 0);
  assert.equal(stats(points.map((p, i) => ({ ...p, x: i % 2 * 30 }))).sustainedMps.n, 0);
});

test('最长实测高速耗体段不跨断点、缺失体力或重连，不用满条外推代替观测', () => {
  const points = [shot(0, 0, 1), shot(8, 40, .7), shot(16, 80, .4), shot(32, 160, .3), shot(36, 180, .15),
    shot(42, 180, .4), shot(47, 205), shot(53, 235, .2)];
  const stats = summarize([{ map: 'woods', points }]);
  assert.deepEqual(stats.longestObservedRun, { seconds: 16, meters: 80, intervals: 2, fromPct: 100, toPct: 40 });
  assert.equal(stats.staminaReadings, 7);
  assert.equal(stats.lowDisplacementRecoveryPctPerSec.median, 4.17);
  const raids = splitRaids([{ type: 'scene-preset', raidCode: 'Woods', ts: 0 },
    { type: 'game-started', ts: 0 }, { type: 'reconnect', ts: 8100, raidIdentity: { shortId: 'same' } },
    { type: 'game-started', ts: 17000 }], points);
  assert.deepEqual(raids.map(r => r.points.length), [2, 5]);
  assert.equal(summarize(raids).longestObservedRun.seconds, 8);
});
