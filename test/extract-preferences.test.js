'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const maps = require('../src/maps-data');
const { preferredExits } = require('../renderer/common/extract-eligibility');
const { evacuationETA } = require('../src/raid-clock');

const greenFlare = { greenFlare: true };
const start = { x: 0, z: 0 };
const safe = { id: 'safe', x: 45, z: 0, faction: 'pmc', status: 'available' };
const flare = { ...safe, id: 'flare', x: 450, name: '河畔之路（信号弹）', status: 'conditional', exitPreference: 'greenFlare' };

test('按单一装备条件标记实际撤离点，绿烟、其他钥匙和额外开关不匹配', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  maps.load(path.resolve(__dirname, '../data/maps-dump.json'));
  const exits = maps.listMaps().flatMap(m => mergeExtractFactions(maps.getById(m.id).extracts));
  const rules = {
    greenFlare: [5, /发射绿色信号弹/], redRebel: [3, /红色登山镐.*伞绳.*不能穿护甲背心/],
    noBackpack: [3, /不能装备背包/], factoryKey: [2, /工厂紧急出口钥匙/],
  };
  for (const [key, [count, condition]] of Object.entries(rules)) {
    const selected = preferredExits(exits, { [key]: true });
    assert.equal(selected.length, count, key);
    for (const e of selected) assert.match(e.condition, condition, e.name);
    assert.deepEqual(preferredExits(selected), []);
  }
  const extra = { name: flare.name, switches: [{ name: '拉闸' }] };
  maps.applyExtractConditions([{ detail: { extracts: [extra] } }], '', { maps: {} });
  assert.equal(extra.exitPreference, undefined);
  assert.deepEqual(preferredExits([extra], greenFlare), []);
});

test('偏好只能提升满足条件的候选，保留 OCR 状态和赛季核对要求', () => {
  const listed = { ...flare, seasonCheck: true };
  assert.deepEqual(preferredExits([safe, listed], greenFlare), [listed]);
  assert.equal(listed.status, 'conditional');
  assert.deepEqual(preferredExits([{ ...listed, status: 'available' }]), []);
  for (const extra of [{ status: null }, { status: 'absent' }, { status: 'unavailable' }, { available: false },
    { conditions: '额外要求' }, { transferItem: {} }, { switches: [{}] }, { chance: 0.5 }, { isRandomExtract: true },
    { cooperative: true }, { exitPreference: 'factoryKey' }]) {
    assert.deepEqual(preferredExits([safe, { ...listed, ...extra }], greenFlare), [safe], JSON.stringify(extra));
  }
  assert.deepEqual(preferredExits([{ ...flare, status: null }], greenFlare).map(e => e.id), ['flare']);
  assert.deepEqual(preferredExits([flare], { greenFlare: 'false' }), []);
});

test('顺路路线优先携带条件，多选时按路程选点，保留手选、仅任务与阵营过滤', async () => {
  const { planRoute } = await import('../renderer/common/route-planner.js');
  const other = { ...safe, id: 'other', x: 90, exitPreference: 'noBackpack' };
  const options = { start, extracts: [safe, flare, other], extractPreferences: greenFlare };
  const end = patch => planRoute({ ...options, ...patch }).end?.id;
  assert.equal(end({}), flare.id);
  assert.equal(end({ extractPreferences: { ...greenFlare, noBackpack: true } }), other.id);
  assert.equal(end({ exitOnly: true, end: safe }), safe.id);
  assert.equal(end({ end: null }), undefined);
  assert.equal(end({ faction: 'scav' }), undefined);
  assert.equal(end({ extractPreferences: {} }), safe.id);
});

test('动态预警跟随装备偏好，手选和本局缺席仍优先于偏好', () => {
  const map = { id: 'm', key: 'interchange', extracts: [safe, flare].map(({ status, ...e }) => ({ ...e, position: { x: e.x, z: e.z } })) };
  const state = { gameMode: 'pvps', mapId: map.id, position: start, raidRole: 'pmc', extractPreferences: greenFlare };
  const eta = (entries, patch) => evacuationETA({ ...state, raidExtracts: { mapId: map.id, entries }, ...patch }, map, 1000);
  assert.equal(eta([safe, flare]), 100);
  assert.equal(eta([safe, flare], { extractPreferences: {} }), 10);
  assert.equal(eta([safe, flare], { localRoute: { mapId: map.id, fixedExit: true, points: [start, safe] } }), 10);
  assert.equal(eta([safe]), 10);
  assert.equal(eta([{ ...flare, status: 'unavailable' }]), Infinity);
  assert.equal(eta([flare], { raidRole: 'scav' }), Infinity);
});
