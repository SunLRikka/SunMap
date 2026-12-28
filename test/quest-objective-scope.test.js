const test = require('node:test');
const assert = require('node:assert/strict');
const dump = structuredClone(require('../data/quests-dump.json'));
require('../src/quests-data').applyQuestsOverlay(dump, 'data');
const task = name => dump.tasks.find(t => t.name === name);
const filters = import('../renderer/common/quest-filter.js');

test('罪证只算海关，事倍功半不含迷宫，公寓不计入必做', async () => {
  const { filterTasks, requiredMaps, locationsByMap } = await filters;
  const q = task('罪证');
  const [customs, factory] = q.maps;
  const count = mapId => filterTasks([q], new Map(), { mapId, mapOnly: true }).length;
  assert.equal(count(factory), 0);
  assert.equal(count(customs), 1);
  assert.ok(!locationsByMap(q).some(p => p.mapId === factory));
  assert.deepEqual(requiredMaps(task('事倍功半')), [customs]);
  assert.equal(task('苏共之辉').objectives.find(o => o.text.includes('公寓')).optional, true);
});

test('可选文字兜底，开关只恢复点位，不计入要带', async () => {
  const { questLocationGroups, mapBringList } = await filters;
  const t = { maps: ['x'], objectives: [{ text: '进入房间（可选项）', zones: [{map:'x'}], requiredKeys: [['key']] }] };
  const groups = on => questLocationGroups(t, 'x', [''], new Map(), false, on);
  assert.equal(groups(false).length, 0);
  assert.ok(groups(true)[0].zones[0].optional);
  assert.equal(mapBringList([t], 'x').keys.length, 0);
});

test('两个猎人任务只共享击杀目标', async () => {
  const { filterTasks } = await filters;
  const tasks = ['战利品','森林管理员'].map(n => task('猎人之路 - ' + n));
  assert.deepEqual(filterTasks([...tasks, task('罪证')], new Map(), { squadOnly:true, locationOnly:false }), tasks);
  for (const t of tasks) for (const o of t.objectives) assert.equal(o.squadShared, o.type === 'shoot');
});

test('全图通用计数单独显示，占有者的上交随工厂目标显示', async () => {
  const { compactObjectiveModel } = await filters;
  const { questObjectiveModel, objectiveMapGroups } = await import('../renderer/common/phase6-map-ui.js');
  const factory = task('占有者').maps[0];
  const groups = name => objectiveMapGroups(compactObjectiveModel(questObjectiveModel(task(name), factory), factory),
    factory, () => false);
  const shooter = groups('塔科夫神射手 - 1');
  assert.equal(shooter.general.length, 1);
  assert.equal(shooter.current.length, 0);
  assert.equal(shooter.collapsed.length, 0);
  const owner = groups('占有者');
  assert.deepEqual(owner.current.map(entry => entry.objective.type), ['findQuestItem', 'giveQuestItem']);
  assert.equal(owner.collapsed.length, 0);
});

test('本图与有地点能找出只有可选点位的任务，森林 ZB-014 轮廓包含地下中心', async () => {
  const {filterTasks, requiredMaps, taskLocation} = await filters;
  const q = task('蛋卷冰淇淋');
  const o = q.objectives.find(o => o.id === '5a3fbe3a86f77414422e0d9b');
  const [zone] = o.zones;
  const mapId = zone.map;
  const options = { mapId, mapOnly: true, locationOnly: true, checkedOnly:true, checked:new Set([q.id]) };
  assert.ok(!requiredMaps(q).includes(mapId));
  assert.deepEqual(filterTasks([q], new Map(), options), []);
  assert.deepEqual(filterTasks([q], new Map(), { ...options, showOptional:true }), [q]);
  assert.equal(taskLocation(q, mapId, {showOptional:true}).zones.length, 1);
  const { groupTasksByMap } = await import('../renderer/common/phase6-map-ui.js');
  assert.deepEqual(groupTasksByMap([q], mapId, {showOptional:true}).current, [q]);
  const {checkedCountByMap} = await filters;
  assert.equal(checkedCountByMap([q],[q.id],{showOptional:true}).get(mapId),1);
  assert.equal(checkedCountByMap([q],[q.id]).has(mapId),false);
  // Wiki 给出的中心略低于地板，验证实际撤离点的高度及地堡所在范围。
  assert.ok(zone.bottom < -13.46 && -13.46 < zone.top && Math.abs(zone.bottom - zone.y) < .1);
  assert.ok(zone.outline.every(([x,z]) => Math.hypot(x-zone.x, z-zone.z) < 20));
  const copy = structuredClone(dump);
  require('../src/quests-data').applyQuestsOverlay(copy, 'data');
  assert.deepEqual(copy.tasks.find(t => t.id === q.id).objectives.find(t => t.id === o.id).zones, o.zones);
});

test('本局全不参与仅修改自己未完成目标，不清除已有跳过、已接与进度', async () => {
  const {skipRaidObjectives} = await filters;
  const checked = new Set(['a','b']);
  const tasks = new Map(['a','b','peer'].map(id => [id,{objectives:[{id}, {id:id+'-2'}]}]));
  const done = new Set(['a']);
  const hidden = new Set(['previous']);
  for (let i = 0; i < 2; i++) skipRaidObjectives(checked, tasks, done, hidden);
  assert.deepEqual([...hidden], ['previous','a-2','b','b-2']);
  assert.deepEqual([...done], ['a']);
  assert.deepEqual([...checked], ['a','b']);
});
