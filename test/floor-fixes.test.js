'use strict';

/**
 * 街区两个被上游标成 2nd Floor、实际在一楼的点：
 *   -99.23, 3.79, 276.52   -> abandoned factory 2nd floor
 *   174.44, -0.13, 80.76   -> rusted key door building 2nd floor
 * 修正层 data/floor-fixes.json 要把这两个 extents 的高度区间拨到楼上。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'maps-dump.json');
const FIX = path.join(ROOT, 'data', 'floor-fixes.json');
const mapsData = require('../src/maps-data');

test('floor-fixes.json 存在且包含街区两条纠正', () => {
  assert.ok(fs.existsSync(FIX), '缺少 data/floor-fixes.json');
  const fix = JSON.parse(fs.readFileSync(FIX, 'utf-8'));
  const entry = fix['5714dc692459777137212e12'];
  assert.ok(entry, '没有街区 mapId');
  assert.deepStrictEqual(entry['abandoned factory 2nd floor'].height, [6, 10]);
  assert.deepStrictEqual(entry['rusted key door building 2nd floor'].height, [3, 6]);
});

test('加载后两个点不再命中 2nd Floor（按一楼处理）', async () => {
  const data = mapsData.load(DATA, { dataRoot: path.dirname(DATA) });
  const detail = mapsData.getById('5714dc692459777137212e12');
  assert.ok(detail, '找不到街区');
  const { floorAtPoint } = await import('../renderer/common/floor-names.js');
  assert.strictEqual(floorAtPoint(detail.layers, -99.23, 276.52, 3.79), null, '废弃工厂仍被算成二楼');
  assert.strictEqual(floorAtPoint(detail.layers, 174.44, 80.76, -0.13), null, '锈钥匙门楼仍被算成二楼');
  assert.ok(data.floorFixes.fixed >= 2, '纠正层没生效');
});

// 松木酒店门牌 213 在二楼。走廊的定位高度跨过旧分界 6.5 米，
// 同一楼层的「找到老赖」触发区域上沿为 6.98 米，不能把走廊判成三楼。
test('松木酒店二楼走廊和软禁目标同层，不放宽楼上楼下', async () => {
  mapsData.load(DATA, { dataRoot: path.dirname(DATA) });
  const { layers } = mapsData.getById('5714dc692459777137212e12');
  const { floorAtPoint } = await import('../renderer/common/floor-names.js');
  for (const [x,y,z] of [[-80.26,5.98,50.5], [-81.6,6.53,57.59], [-79.93,6.28,50.65],
    [-80.68,6.54,59.4], [-70.21,6.61,57.45], [-80.26,6.98,50.5]]) {
    assert.equal(floorAtPoint(layers, x, z, y)?.name, '2nd Floor');
  }
  assert.equal(floorAtPoint(layers, -80.26, 50.5, 2.29), null);
  assert.equal(floorAtPoint(layers, -80.26, 50.5, 9.4)?.name, '3rd Floor');
});
