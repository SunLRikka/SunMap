'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const stats = require('../renderer/common/quest-counts.js');
const { selectedMembers } = require('../renderer/common/quest-members.js');
const { questCounts, countLabel, countHint } = stats;
const mapIds = ['customs','woods'];
const tasks = [
  { id:'same', maps:mapIds, objectives:[
    {id:'a',maps:['customs'],zones:[{map:'customs'},{map:'customs'}]},
    {id:'b',spots:[{map:'woods'}]}, {id:'handin'} ] },
  { id:'more', objectives:[{id:'c',type:'shoot',maps:['customs']}] },
  { id:'opt', maps:mapIds, objectives:[{id:'d',maps:['woods'],optional:true}] },
  { id:'later', objectives:[{id:'e',maps:['customs']}], modes:['regular'] },
  { id:'any', objectives:[{id:'f',text:'从任意地图撤离'}] },
];
const tasksById = new Map(tasks.map(t => [t.id,t]));
const actor = (ids, hidden = [], peerId, name) => ({
  id:peerId ? 'peer:' + peerId : 'self', name, peerId,
  options:{ checked:new Set(ids), hiddenObjectives:new Set(hidden) },
});
const stages = [{sl:{id:'chapter'}, step:{maps:[{mapId:'customs'},{mapId:'customs'},{mapId:'woods',mapOnly:true}]}}];
const operations = [{role:'pmc',map:'customs'}, {role:'pmc',anyMap:true}, {role:'scav',map:'woods'}];
const input = { tasksById, mapIds, stages, operations, role:'pmc', mode:'pve' };

test('支线、进行中的剧情和行动按任务计数，队友间去重，保留重合任务的各方归属', () => {
  const members = [actor(['same','opt','later','unknown']),actor(['same','more'],[],'a','小何'),actor(['same'],['b'],'b','阿明')];
  const { all, byMap } = questCounts({ ...input,members });
  const here = byMap.get('customs');
  assert.equal(here.mine, 4);
  assert.equal(here.peer, 2);
  assert.equal(here.shared, 1);
  assert.equal(here.unique, 5);
  assert.equal(all.unique, 5);
  assert.equal(countLabel(here), '我 4 · 队友 2');
  assert.match(countHint(here), /支线 1 · 剧情 1 · 行动 2/);
  assert.match(countHint(here), /小何 2、阿明 1/);
  assert.match(countHint(here), /共同支线 1 · 去重合计 5/);
  assert.match(countHint(here), /队友的剧情和行动任务未共享/);
  const other = byMap.get('woods');
  assert.equal(other.mine, 3);
  assert.equal(other.peer, 1);
  assert.equal(other.sources[1].count, 0);
});

test('已完成、暂停、当前模式及可选目标分开判定，不借任务总地图补回隐藏目标', () => {
  const me = actor(['same','more','later','opt','any'], ['a','b']);
  me.options.doneIds = new Set(['more']);
  me.options.failedIds = new Set(['any']);
  const count = extra => questCounts({ ...input, members:[me],stages:[],operations:[],...extra });
  assert.equal(count().all.mine, 1);
  assert.equal(count().byMap.get('customs').mine, 0);
  assert.equal(count().byMap.get('woods').mine, 0);
  assert.equal(count({mode:'regular'}).byMap.get('customs').mine, 1);
  assert.equal(count({showOptional:true}).byMap.get('woods').mine, 1);
  me.options.hiddenObjectives.add('handin');
  assert.equal(count().all.mine, 0);
  me.options.failedIds.clear();
  assert.deepEqual([...count().byMap.values()].map(r => r.mine), [1,1]);
  assert.doesNotMatch(countHint(count().all), /队友/);
});

test('切换 Scav 后只计当前角色能参与的行动，不沿用 PMC 任务和剧情', () => {
  const members = [actor(['same']),actor(['more'],[],'a','队友')];
  const {all,byMap} = questCounts({...input,members,role:'scav'});
  assert.equal(all.mine, 1);
  assert.equal(all.peer, 0);
  assert.equal(byMap.get('customs').unique, 0);
  assert.equal(byMap.get('woods').operation, 1);
});

test('真实下拉和侧栏复用同一统计，筛选、队友选择及短时提示不会留下旧数量', () => {
  const js = readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const cut = (first,last) => js.slice(js.indexOf(first), js.indexOf(last, js.indexOf(first)));
  let writes = 0, options = '';
  const sel = {dataset:{},value:'customs',
    set innerHTML(html) { writes++; options = html; }, get innerHTML() { return options; }
  }, stat = {dataset:{}};
  let chosen = null;
  const quest = { dump:{}, tasksById, ui:{}, progressMode:'pve', filteredSideCount:2, lastDrawn:1,
    pickPeers:{selection:() => chosen}, operations:{activeForCounts:() => operations,host:{querySelectorAll:() => [1]}} };
  const context = vm.createContext({ ...stats, quest, questLine:{}, selectedMembers, story:{progressMode:'pve'},
    state:{ raidRole:'pmc', cfg:{showOperations:true}, maps:mapIds.map(id => ({id,hasBasemap:true,wikiHint:'英文 Wiki · 人数 10–12'})) },
    $:id=>({'#map-select':sel,'#quest-stat':stat,'#quest-stories':{querySelectorAll:() => [1]}})[id],
    currentMapId:() => sel.value, mapNameOf:id=>id==='customs'?'海关':'森林',
    questMembers:() => [actor(['same']), actor(['same','more'],[],'a','<队友>')],
    trackedStoryStages:()=>stages, escapeHtml:s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;') });
  vm.runInContext(cut('function checkedCountByMap()', 'function renderQuestTraderOptions()') +
    cut('function refreshQuestCounts()', 'const reviewedLegacyModes'),context);
  context.refreshQuestCounts();
  assert.match(sel.innerHTML, /海关 4\+2</);
  context.refreshQuestCounts();
  assert.equal(writes, 1, '重复广播不能重建正在展开的下拉菜单');
  assert.match(sel.innerHTML, /&lt;队友&gt;/);
  assert.doesNotMatch(sel.innerHTML + sel.title, /英文 Wiki|人数/);
  assert.match(sel.title, /共同支线 1 · 去重合计 5/);
  assert.match(stat.textContent, /匹配 4 · 我已接 4 · 队友 2（本图 我 4 · 队友 2）/);
  assert.match(stat.title, /支线 1 · 剧情 1 · 行动 2/);
  quest.ui.hidePeerMapCounts = true;
  context.refreshQuestCounts();
  assert.equal(writes, 2);
  assert.match(sel.innerHTML, /海关 4</);
  assert.doesNotMatch(sel.innerHTML + sel.title, /队友|共同支线|去重合计|4\+2/);
  assert.equal(context.mapMenuCount('customs').sources.length, 0);
  assert.equal(context.mapMenuCount('customs').unique, 4);
  assert.match(stat.textContent,/队友 2/);
  quest.ui.hidePeerMapCounts = false;
  context.refreshQuestCounts();
  assert.match(sel.innerHTML, /海关 4\+2</);
  const old = sel.innerHTML;
  quest.filteredSideCount = 0;
  context.refreshQuestStatLight();
  assert.match(stat.textContent, /匹配 2 · 我已接 4/);
  assert.equal(sel.innerHTML, old);
  stat.dataset.keep = stat.textContent;
  stat.textContent = '操作提示';
  chosen = ['self'];
  context.state.cfg.showOperations = false;
  context.refreshQuestCounts();
  assert.equal(stat.textContent, '操作提示');
  assert.match(stat.dataset.keep, /我已接 2（本图 我 2）/);
  assert.doesNotMatch(sel.innerHTML, /队友/);
  sel.value = 'woods';
  context.refreshQuestCounts();
  assert.match(sel.title, /^森林/);
});
