const test = require('node:test');
const assert = require('node:assert/strict');
test('尺子裁剪斜线与屏外双端，累计只加实际分段', async () => {
  const { clippedMiddle, distances } = await import('../renderer/common/measure.js');
  const mid = (x, y, a, b) => clippedMiddle({ x, y }, { x:a, y:b }, 100, 100);
  assert.deepEqual(mid(-300,-150,200,100), { x:50, y:25 });
  assert.deepEqual(mid(20,20,20,180), { x:20, y:60 });
  assert.equal(mid(-5,10,-5,20), null);
  assert.deepEqual(distances([{x:0,z:0},{x:3,z:4},{x:3,z:10}]), {segment:6,total:11});
});
