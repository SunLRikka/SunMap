'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { visibleInventory } = require('../src/backpack-hud');
test('列表和格子共用筛选，忽略同 ID 的全部格子并重新计价，可逆', () => {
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

test('吃喝筛选只控制显示，单独查看待确认仍显示整包估价', () => {
  const payload = { rows: [{ itemId:'milk', advice:'food', totalPrice:8000 }, { advice:'review', totalPrice:null }] };
  assert.equal(visibleInventory(payload, { backpackFilters:{low:false} }).rows.length, 2);
  const filtered = visibleInventory(payload, { backpackFilters:{food:false} });
  assert.equal(filtered.inventoryValue, 8000);
  assert.deepEqual(filtered.rows, [payload.rows[1]]);
  assert.equal(filtered.totals.knownValue, 0);
});
