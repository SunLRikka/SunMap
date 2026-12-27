const test = require('node:test');
const assert = require('node:assert/strict');
test('同帧不重采样，速度平滑、静止回退、跨图清空', async () => {
  const { speedSampler, travelText } = await import('../renderer/common/navigation-metrics.js');
  const sample = speedSampler();
  const update = (x, at, mapId = 'a') => sample({ mapId, position: { x, z: 0 }, positionAt: at });
  assert.equal(update(0, 0), null);
  assert.equal(update(2, 1000), 2);
  assert.equal(update(2, 1000), 2);
  assert.equal(update(9, 2000), 4);
  assert.equal(travelText(4, 240), '4.0m/s · ETA 1:20');
  assert.equal(travelText(5, 60), '5.0m/s · ETA 0:15');
  assert.equal(travelText(0, 450), '0.0m/s · ETA 2:30');
  assert.equal(travelText(null, undefined), '--m/s · ETA --');
  assert.equal(travelText(.3, 450), '0.3m/s · ETA 2:30');
  assert.equal(update(9, 3000), 0);
  assert.equal(update(9, 4000, 'b'), null);
});
test('按高度找房间并显示跨层指引', async () => {
  const { floorTravel, localPlace } = await import('../renderer/common/navigation-metrics.js');
  const p = { x: 0, y: 0, z: 0 };
  const detail = { roomLabels: [{ name: '202', position: { ...p, y: 3 } }, { name: '101', position: p }] };
  assert.equal(localPlace(detail, p), '101室');
  assert.equal(floorTravel(detail, p, { floor: '二层' }), '当前1楼 → 目标2楼');
});
