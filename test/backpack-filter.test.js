'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { visibleInventory } = require('../src/backpack-hud');
const { normalizeBackpackSettings, migrateBackpackFilters } = require('../src/backpack-value-contract');
test('只修复旧版仅勾吃喝的空筛选，保留其他筛选与现行全关选择', () => {
  const none = {value:false,review:false,keep:false,low:false};
  assert.deepEqual(migrateBackpackFilters({...none,food:true}), {});
  assert.deepEqual(migrateBackpackFilters({...none,food:false}), none);
  assert.deepEqual(migrateBackpackFilters(none), none);
  assert.deepEqual(migrateBackpackFilters({food:true,low:false}), {low:false});
  const valid = normalizeBackpackSettings({backpackDropIcon:'down',backpackDropPosition:'top-right',backpackDropSize:100});
  const next = normalizeBackpackSettings({backpackDropIcon:'?',backpackDropPosition:null},valid);
  assert.deepEqual([next.backpackDropIcon,next.backpackDropPosition,next.backpackDropSize],['down','top-right',75]);
  assert.equal(normalizeBackpackSettings({backpackDropSize:-1}).backpackDropSize,20);
});
test('列表筛选与忽略同 ID 的全部格子分别计价，可逆', () => {
  const payload = { rows: ['a','b','a','c'].map((itemId,i) => ({
    itemId, advice: i === 1 ? 'keep' : 'low', totalPrice: 100, bounds: { x:i } })) };
  const visible = visibleInventory(payload, { backpackIgnored:['a'], backpackFilters:{keep:false} });
  assert.deepEqual(visible.rows.map(r=>r.bounds.x),[3]);
  assert.equal(visible.totals.knownValue,100);
  assert.equal(visible.inventoryValue,200);
  assert.equal(visible.inventoryRows,2);
  assert.equal(visible.totals.keepRows,0);
  assert.equal(visibleInventory(payload, {}).rows.length,4);
});

test('默认忽略所有吃喝，白名单与关闭策略恢复原价和低价判定，手动忽略仍生效', () => {
  const payload = { rows: [{ itemId:'milk', food:true, advice:'low', totalPrice:8000 },
    { itemId:'water', food:true, advice:'keep', totalPrice:14000 }, { advice:'review', totalPrice:null }] };
  assert.deepEqual(visibleInventory(payload, {}).rows, [payload.rows[2]]);
  assert.equal(visibleInventory(payload, {}).totals.knownValue, 0);
  assert.equal(visibleInventory(payload, { backpackKeepFood:false }).rows.length, 3);
  const allow = { backpackFoodExceptions:['milk'] };
  assert.equal(visibleInventory(payload, allow).totals.lowRows, 1);
  const filtered = visibleInventory(payload, { ...allow, backpackFilters:{low:false} });
  assert.equal(filtered.inventoryValue, 8000);
  assert.deepEqual(filtered.rows, [payload.rows[2]]);
  assert.equal(visibleInventory(payload, { ...allow, backpackIgnored:['milk'] }).rows.length, 1);
});
