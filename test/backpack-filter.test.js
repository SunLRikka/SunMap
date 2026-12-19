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
  assert.equal(visible.totals.keepRows,0);
  assert.equal(visibleInventory(payload, {}).rows.length,4);
});
