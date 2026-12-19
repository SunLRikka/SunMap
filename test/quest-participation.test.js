const test = require('node:test');
const assert = require('node:assert/strict');

test('本局参与三态仅统计未完成目标，取消后地图和要带同时消失', async () => {
  const { participationState, mapBringList, taskLocation } = await import('../renderer/common/quest-filter.js');
  const task = { id:'task', objectives: ['a','b','c'].map(id => ({ id, zones:[{map:'m'}], requiredKeys:[[id]] })) };
  const done = new Set(['c']);
  const hiddenObjectives = new Set(done);
  const read = () => participationState(task, done, hiddenObjectives);
  assert.deepEqual(read(), { ids:['a','b'], checked:true, indeterminate:false });
  hiddenObjectives.add('b');
  assert.equal(read().indeterminate, true);
  hiddenObjectives.add('a');
  assert.deepEqual(read(), { ids:['a','b'], checked:false, indeterminate:false });
  assert.equal(taskLocation(task, 'm', { hiddenObjectives }).zones.length, 0);
  assert.equal(mapBringList([task], 'm', { hiddenObjectives }).keys.length, 0);
});
