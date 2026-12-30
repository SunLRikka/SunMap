const test = require('node:test');
const assert = require('node:assert/strict');

test('可选目标默认不参加，开启后才纳入整任务开关和本局跳过', async () => {
  const { participationState, skipRaidObjectives } = await import('../renderer/common/quest-filter.js');
  const task = {id:'q', objectives:[{id:'a'}, {id:'b',optional:true}, {id:'c',text:'（可选项）调查'}]};
  const hidden = new Set();
  const done = new Set();
  assert.deepEqual(participationState(task, done, hidden).ids, ['a']);
  skipRaidObjectives(['q'], new Map([['q',task]]), done, hidden);
  assert.deepEqual([...hidden],['a']);
  assert.equal(participationState(task, done, hidden).indeterminate,false);
  assert.equal(participationState(task, done, hidden, null, true).indeterminate,true);
  skipRaidObjectives(['q'], new Map([['q',task]]), done, hidden, null, true);
  assert.deepEqual([...hidden],['a','b','c']);
});

test('按目标暂停跨局保留并按模式隔离，临时全不参与和全部参与不改变暂停项', async () => {
  const { participationState, setParticipation, skipRaidObjectives, filterTasks } = await import('../renderer/common/quest-filter.js');
  const { loadProgressByMode, serializeByMode, suppressedObjectives } = await import('../renderer/common/quest-progress.js');
  const { questSlice } = require('../src/game-mode');
  const task = { id: 't', name: '无坐标任务', objectives: ['a','b','c'].map(id => ({id})) };
  const progress = loadProgressByMode({byMode:{pve:{checked:['t'],completedObjectives:['c']}}});
  const { checked, completedObjectives, pausedObjectives } = progress.pve;
  const hidden = new Set(['a']);
  const read = () => participationState(task, completedObjectives, hidden, pausedObjectives);
  const filter = () => filterTasks([task], new Map(), { checked, completedObjectives, hiddenObjectives:hidden,
    pausedObjectives, inactiveOnly:true, mapId:'map' });
  assert.deepEqual(filter(), [task]);
  assert.equal(setParticipation(hidden, pausedObjectives, ['a'], 'pause'), true);
  assert.equal(hidden.size, 0);
  assert.equal(read().indeterminate, true);
  skipRaidObjectives(checked, new Map([[task.id, task]]), completedObjectives, hidden, pausedObjectives);
  assert.deepEqual([...hidden], ['b']);
  hidden.clear();
  assert.deepEqual(filter(), [task]);
  const saved = {byMode:serializeByMode(progress)};
  assert.deepEqual(questSlice({quests:saved}, 'pve').pausedObjectives, ['a']);
  assert.deepEqual([...loadProgressByMode(saved).pve.pausedObjectives], ['a']);
  assert.deepEqual(suppressedObjectives(loadProgressByMode(saved).pve), new Set(['a','c']));
  assert.equal(loadProgressByMode(saved).regular.pausedObjectives.size, 0);
  setParticipation(hidden, pausedObjectives, read().ids, 'pause');
  setParticipation(hidden, pausedObjectives, ['a'], 'resume');
  assert.deepEqual([...pausedObjectives], ['b']);
  setParticipation(hidden, pausedObjectives, ['b'], 'resume');
  assert.deepEqual(filter(), []);
  assert.deepEqual([...checked], ['t']);
  assert.deepEqual([...completedObjectives], ['c']);
});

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
