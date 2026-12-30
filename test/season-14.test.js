'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { seasonCheck, seasonExitHint, seasonVehicle, preferredExits, raidExtractAllowed } =
  require('../renderer/common/extract-eligibility');
const { evacuationETA } = require('../src/raid-clock');
const { fleaAccess } = require('../src/item-demand');
const { recipeMode } = require('../src/game-mode');

test('1.4 只在公告涉及的七图限制赛季推荐，保留阵营和 PvE 合作过滤', () => {
  const maps = require('../data/maps-dump.json').maps.map(m => m.detail);
  const restricted = maps.filter(m => seasonCheck(m, 'pvps'));
  assert.deepEqual(restricted.map(m => m.key).sort(), ['customs', 'ground-zero', 'interchange', 'lighthouse', 'shoreline', 'streets-of-tarkov', 'woods']);
  for (const m of maps) for (const mode of ['regular', 'pve']) {
    assert.equal(seasonCheck(m, mode), false);
    assert.equal(seasonExitHint(m, mode, '大桥载具撤离点'), '');
  }
  assert.ok(seasonVehicle('pvps', '大桥载具撤离点'));
  assert.match(seasonExitHint(restricted[0], 'pvps', '载具撤离点'), /欧元.*Fence/);
  assert.match(seasonExitHint(restricted[0], 'pvps', '普通出口'), /UNTAR.*单人/);
  assert.equal(seasonExitHint({ key: 'factory' }, 'pvps', '普通出口'), '');
  assert.equal(raidExtractAllowed({ faction: 'pmc' }, { mode: 'pvps', raidRole: 'scav' }), false);
  assert.equal(raidExtractAllowed({ cooperative: true }, { mode: 'pve' }), false);
});

test('雷达和自动规划不推荐赛季未知、关闭或条件出口，手选和明确可用的出口仍保留', async () => {
  const { planRoute } = await import('../renderer/common/route-planner.js');
  const start = { x: 0, z: 0 };
  const unchecked = { x: 1, z: 1, seasonCheck: true, faction: 'pmc' };
  const valid = { ...unchecked, x: 100, status: 'available' };
  const unsafe = [null, 'absent', 'unavailable', 'conditional'].map(status => ({ ...unchecked, status }));
  unsafe.push({ ...valid, x: 5, available: false });
  assert.deepEqual(preferredExits(unsafe), []);
  assert.deepEqual(preferredExits([...unsafe, valid]), [valid]);
  const route = end => planRoute({ start, extracts: unsafe, end, exitOnly: true });
  assert.equal(route().points.length, 1);
  assert.equal(route(unchecked).points.at(-1).x, 1);
  assert.equal(planRoute({ start, extracts: [...unsafe, valid], exitOnly: true }).points.at(-1).x, 100);
  assert.equal(preferredExits([{ ...unchecked, seasonCheck: false }]).length, 1);
});

test('预警与本局识别使用同一地图，不能复用别图的可用状态', () => {
  const map = { key: 'customs', id: 'm', extracts: [{ id: 'a', position: { x: 45, z: 0 } }] };
  const s = { gameMode: 'pvps', mapId: map.id, position: { x: 0, z: 0 } };
  assert.equal(evacuationETA(s, map, 0), Infinity);
  assert.equal(evacuationETA({ ...s, gameMode: 'regular' }, map, 0), 15);
  const raidExtracts = { mapId: 'other', entries: [{ id: 'a', status: 'available' }] };
  assert.equal(evacuationETA({ ...s, raidExtracts }, map, 0), Infinity);
  raidExtracts.mapId = map.id;
  assert.equal(evacuationETA({ ...s, raidExtracts }, map, 0), 15);
  raidExtracts.entries[0].status = 'conditional';
  assert.equal(evacuationETA({ ...s, raidExtracts }, map, 0), Infinity);
});

test('赛季全局任务不能从个人等级推断，资料库、钥匙及查价采用同一规则', async () => {
  const { keyFleaHint } = await import('../renderer/common/quest-carry-view.js');
  const { materialFleaReason } = await import('../renderer/common/library-collection.js');
  const item = { id: 'a', minFlea: 15, types: [], p: { pvps: { last: 100 } } };
  for (const level of [1, 70]) {
    const access = fleaAccess(item, level, true, 'pvps');
    assert.equal(access.buy, null);
    assert.equal(access.locked, false);
    assert.equal(access.protect, false);
    assert.match(keyFleaHint(access, level), /全局任务.*欧元/);
    assert.match(materialFleaReason(item, 'pvps', level), /全局任务/);
  }
  assert.equal(fleaAccess(item, 1, true, 'regular').locked, true);
  assert.equal(fleaAccess(item, 70, true, 'pve').buy, 15);
  assert.equal(fleaAccess({ types: ['noFlea'] }, 50, false, 'pvps').blocked, true);
});

test('制作与交换快照按三模式隔离，旧快照保留回退', () => {
  const market = require('../data/market-dump.json');
  for (const rows of [market.barters, market.crafts]) {
    const seasonal = rows.filter(r => r.mode === 'pvps');
    assert.ok(seasonal.length > 0);
    assert.ok(seasonal.every(r => r.id && Array.isArray(r.require) && r.reward.length));
    // 矿场按时间产币，无需每次消耗材料。
    if (rows === market.barters) assert.ok(seasonal.every(r => r.require.length));
  }
  assert.equal(recipeMode('pvps', true), 'pvps');
  assert.equal(recipeMode('pvps', false), 'regular');
  for (const mode of ['pve', 'regular']) assert.equal(recipeMode(mode, true), mode);
});

test('赛季无已核对的出口时按最后五分钟兜底，只提醒一次', () => {
  const clock = require('../src/raid-clock').createRaidClock();
  const map = { id: 'm', key: 'customs' };
  const state = { gameMode: 'pvps', position: { x: 1, z: 1 }, mapId: map.id };
  clock.sync(0, 301);
  assert.equal(clock.check(0, 'dynamic', state, map), false);
  assert.equal(clock.check(2000, 'dynamic', state, map), true);
  assert.equal(clock.check(3000, 'dynamic', state, map), false);
});

test('第二赛季文件可按中文搜索，ID 与第一赛季归档隔离', () => {
  const archive = require('../data/season-documents.json');
  const docs = require('../data/economy-dump.json').items.filter(item => item.nameEn?.endsWith('(Season 2)'));
  assert.equal(archive.season, 1);
  assert.ok(docs.length >= 9);
  const missing = new Map(require('../data/item-icons/manifest.json').missingItems.map(i => [i.id, i.name]));
  for (const item of docs) {
    assert.ok(item.name.endsWith('（第二赛季）'));
    assert.equal(item.name.match(/第\s*[二2]\s*赛季|赛季\s*2|Season\s+2/gi).length, 1);
    if (missing.has(item.id)) assert.equal(missing.get(item.id), item.name);
    assert.equal(archive.types[item.id], undefined);
  }
});
