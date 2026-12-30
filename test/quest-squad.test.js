'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { wikiObjectives, wikiSharedIds, templateProgress } = require('../tools/quest-squad');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { correctTaskNeeds } = require('../src/quest-corrections');
const { taskNeedSummaryFor } = require('../src/quest-inventory');
const { wiki, templates } = require('../data/quest-squad.json');
const dump = structuredClone(require('../data/quests-dump.json'));
applyQuestsOverlay(dump, 'data');
const byId = new Map(dump.tasks.map(t => [t.id, t]));
const task = name => dump.tasks.find(t => t.name === name);
const watchman = task('猎人之路 - 愤怒守望者');
const filters = import('../renderer/common/quest-filter.js');

test('中文 Wiki 只读取目标内的小队图标，按目标匹配，不按攻略行号或全页关键词', () => {
  const icon = '<span class="task-team-shared-icon" data-team-tooltip="该项任务进度将由所有小队成员共享"><i></i></span>';
  const row = text => '<li><span class="task-objective-index mt-0.5">1</span><div class="flex-1"><div>' + text + '</div></div></li>';
  const css = '<style>.task-team-shared-icon {}</style>';
  assert.equal(wikiObjectives(row('上交物品') + icon), null);
  assert.deepEqual(wikiSharedIds(watchman, wikiObjectives(css + row('在海关宿舍楼区域击杀PMC 3 名') + icon)), []);
  const rows = wikiObjectives(css + row('上交物品') + row('在海关宿舍楼区域击杀PMC 3 名 ' + icon));
  assert.deepEqual(wikiSharedIds(watchman, rows), [watchman.objectives[0].id]);
  assert.equal(wikiSharedIds({ objectives: [...watchman.objectives, ...watchman.objectives] }, rows), null);
  assert.equal(wikiSharedIds(watchman, wikiObjectives(row('领取奖励' + icon))), null);
});

test('游戏模板只补明确允许共享的击杀，不把探索、个人击杀或未知值当作共享', () => {
  const objective = (id, type = 'shoot') => ({ id, type, count: 3 });
  const counter = (id, flag, type = 'Kills') => ({ id, conditionType: 'CounterCreator', isNotGroupProgress: flag,
    value: 3, counter: { conditions: [{ conditionType: type }] } });
  const template = { conditions: { AvailableForFinish: [
    counter('a', false), counter('b', true), counter('c', undefined), counter('d', false, 'VisitPlace'),
  ] } };
  assert.deepEqual(templateProgress({ id: 't', objectives: ['a','b','c','d','x','t-0'].map(id => objective(id)) }, template),
    { shared: ['a'], unknown: ['c','d','x','t-0'] });
  assert.deepEqual(templateProgress({ id: 't', objectives: [objective('t-0')] }, template).shared, []);
  assert.deepEqual(templateProgress({ id: 't', objectives: [{ ...objective('a'), count: 10 }] }, template),
    { shared: [], unknown: ['a'] });
});

test('共享快照中每个目标都在对应任务下，跨模式只显示当前任务库，混合任务只标共享目标', async () => {
  const { tasksForMode, filterTasks } = await filters;
  for (const source of [wiki, templates]) for (const [id, objectives] of Object.entries(source)) {
    assert.ok(byId.has(id), id);
    for (const oid of objectives) assert.ok(byId.get(id).objectives.some(o => o.id === oid), oid);
  }
  for (const name of ['猎人之路 - 愤怒守望者', '打靶训练', '没人能全身而退']) {
    const t = task(name);
    assert.ok(t.squadShared && wiki[t.id]?.length);
    assert.deepEqual(t.objectives.filter(o => o.squadShared), t.objectives.filter(o => o.type === 'shoot'));
  }
  for (const name of ['惩罚者 - 1', '引路之手 - 黑暗主宰', '大都会之谜', '卫生标准']) assert.equal(task(name).squadShared, false);
  const catalog = createQuestCatalog(dump.tasks);
  for (const mode of ['regular', 'pve', 'pvps']) {
    const selected = tasksForMode(dump.tasks, mode);
    const expected = catalog.forMode(mode, {}).filter(t => t.objectives.some(o => o.squadShared)).map(t => t.id);
    assert.ok(expected.length > 2 && expected.includes(watchman.id));
    assert.deepEqual(filterTasks(selected, new Map(), { squadOnly: true }).map(t => t.id), expected);
  }
});

test('共享类型与接取交集分开，旧配置、本人的完成进度和队友选择不影响清单', async () => {
  const { filterTasks, squadFilterReset } = await filters;
  const tasks = ['mine','peer','both','neither','done','ignored','failed','other'].map(id => ({
    id, name: id, trader: id === 'mine' ? 'a' : 'b', squadShared: id !== 'other', objectives: [],
  }));
  const opts = { checkedOnly:true, peerCheckedOnly:true, checked:new Set(['mine','both']), peerChecked:new Set(['peer','both']),
    doneIds:new Set(['done']), ignoredIds:new Set(['ignored']), failedIds:new Set(['failed']), locationOnly:false };
  const ids = extra => filterTasks(tasks, new Map(), { ...opts, ...extra }).map(t => t.id);
  assert.deepEqual(ids({}), ['both']);
  const stale = { ...opts, squadOnly:true, showDone:true, inactiveOnly:true };
  assert.deepEqual(ids(stale), tasks.slice(0, -1).map(t => t.id));
  assert.deepEqual(ids({ squadOnly:true, query:'neither' }), ['neither']);
  assert.deepEqual(ids({ squadOnly:true, traderId:'a' }), ['mine']);
  assert.deepEqual(squadFilterReset(stale).sort(), ['checkedOnly','inactiveOnly','peerCheckedOnly','showDone']);
  for (const key of ['checkedOnly','peerCheckedOnly','showDone','inactiveOnly']) {
    assert.deepEqual(squadFilterReset(stale, key), ['squadOnly']);
  }
  assert.deepEqual(squadFilterReset({ ...stale, mapOnly:true }, 'mapOnly'), []);
});

test('卫生标准只有一条，旧快照不会重新引入第二份上交，也不会吞掉其他分段任务', async () => {
  const sanitary = task('卫生标准');
  const old = { id:'596a204686f774576d4c95de', name:'卫生标准 - 2', objectives:[] };
  const stale = { tasks:[structuredClone(sanitary), old, {id:'another', name:'另一项任务 - 2', objectives:[]}] };
  applyQuestsOverlay(stale, 'data');
  assert.ok(!stale.tasks.some(t => t.id === old.id));
  assert.ok(stale.tasks.some(t => t.id === 'another'));
  assert.deepEqual(dump.tasks.filter(t => t.name.startsWith('卫生标准')), [sanitary]);
  assert.deepEqual(sanitary.objectives.map(o => [o.type, o.count, o.optional]).sort(),
    [['giveItem',2,false], ['plantItem',1,false], ['visit',1,true]]);
  const itemId = sanitary.objectives.find(o => o.type === 'giveItem').itemIds[0];
  const { mapBringList } = await filters;
  const bring = mapBringList([sanitary], sanitary.maps[0], { itemName: id => dump.items[id] });
  assert.deepEqual(bring.items.map(i => [i.id, i.count]), [[itemId, 1]]);
  const needs = require('../data/requirements-dump.json');
  const legacy = { name:old.name, traderName:'Therapist' };
  const rows = [legacy, { ...legacy, questId:old.id }, { ...legacy, questId:'different' }];
  assert.deepEqual(correctTaskNeeds({ modes:{ pve:{ [itemId]:rows } } }).modes.pve[itemId], [rows[2]]);
  for (const mode of ['regular','pve','pvps']) {
    const opts = { dump:needs, tasks:dump.tasks, itemId, mode, doneIds:[] };
    const summary = taskNeedSummaryFor(opts);
    assert.deepEqual(summary.rows.map(r => [r.name, r.count, r.fir]), [['卫生标准',2,true]]);
    assert.equal(taskNeedSummaryFor({ ...opts, doneIds:[sanitary.id] }).totalRequired, 0);
  }
});

test('我或队友已接取并集，队友进度独立，本人和队友同时启用仍取交集', async () => {
  const {filterTasks} = await filters;
  const tasks = ['self','peer','common','other'].map(id => ({id,name:id,
    objectives:[{id:id+'-o',type:'visit',zones:[{map:'customs',x:1,z:2}]}]}));
  const options = { checked:new Set(['self','common']),peerChecked:new Set(['peer','common']),
    doneIds:new Set(['peer']), mapOnly:true, mapId:'customs', locationOnly:true };
  const ids = patch => filterTasks(tasks,new Map(),{...options,...patch}).map(t=>t.id);
  assert.deepEqual(ids({peerCheckedOnly:true}),['peer','common']);
  assert.deepEqual(ids({checkedOnly:true,peerCheckedOnly:true}),['common']);
  assert.deepEqual(ids({eitherCheckedOnly:true}),['self','peer','common']);
  assert.deepEqual(ids({eitherCheckedOnly:true,peerChecked:new Set()}),['self','common']);
  const peerHidden = new Map([['common',new Set(['common-o'])]]);
  assert.deepEqual(ids({peerCheckedOnly:true,peerHidden}),['peer']);
  assert.deepEqual(ids({eitherCheckedOnly:true,peerHidden}),['self','peer','common']);
  assert.deepEqual(ids({eitherCheckedOnly:true,peerHidden,completedObjectives:new Set(['common-o'])}),['self','peer']);
});

test('日志稳定读取时隐藏手动接取，异常、关闭同步、强制显示时恢复', async () => {
  const {hideQuestAccept} = await filters;
  const ok = {state:'watching',lastReadAt:123};
  assert.equal(hideQuestAccept({},ok),true);
  assert.equal(hideQuestAccept({},{...ok,state:'recovered'}),true);
  for (const config of [{hideAcceptOnLog:false},{logSync:false}]) assert.equal(hideQuestAccept(config,ok),false);
  for (const state of [null,{}, {...ok,state:'blocked'}, {...ok,lastReadAt:0}, {...ok,lastError:'权限'}])
    assert.equal(hideQuestAccept({},state),false);
});
