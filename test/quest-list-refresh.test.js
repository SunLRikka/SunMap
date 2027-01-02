'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { filterTasks, taskSummary } = require('../renderer/common/quest-filter');
const { questFilterRows, canReuseQuestRows } = require('../renderer/common/quest-render-state');
const { roomMemberBadges, offlineQuestMembers, questOwnerLines } = require('../renderer/common/quest-members');

test('无点位多图摘要不罗列地图总数，击杀目标不标无地点', () => {
  const maps = Array.from({length:10},(_,i)=>'map'+i);
  const names = Object.fromEntries(maps.map(id=>[id,{name:id}]));
  const task = type=>({maps,objectives:[{type,maps}]});
  assert.doesNotMatch(taskSummary(task('shoot'),maps[0],names), /张地图|无地点/);
  const plain = taskSummary(task('giveItem'),maps[0],names);
  assert.doesNotMatch(plain,/无地点/);
  assert.doesNotMatch(plain,/张地图/);
  const withPoint = task('shoot');
  withPoint.objectives[0].zones=[{map:maps[0],x:0,z:0}];
  assert.match(taskSummary(withPoint,maps[0],names,{showKill:true}), /1 个地点.*10 张地图/);
});

test('击杀筛选限定同图击杀目标，可选项按开关，跨筛选搜索和恢复仍能找回其它任务', () => {
  const make = (id,map,optional=false)=>({id,name:id,maps:['a','b'],objectives:[
    {type:'plantItem',maps:['a'],id:'place'},...(map?[{type:'shoot',maps:[map],optional}]:[])]});
  const tasks = [make('本图','a'),make('异图','b'),make('可选','a',true),make('只藏物资')];
  const names = opts=>filterTasks(tasks,new Map(),{mapId:'a',locationOnly:false,showKill:true,...opts}).map(t=>t.name);
  assert.deepEqual(names(),['本图']);
  assert.deepEqual(names({showOptional:true}),['本图','可选']);
  assert.deepEqual(names({mapOnly:false}),['本图','异图']);
  assert.deepEqual(names({searchAll:true,query:'只藏物资'}),['只藏物资']);
  assert.deepEqual(names({inactiveOnly:true,checked:new Set(tasks.map(t=>t.id)),hiddenObjectives:new Set(['place'])}),tasks.map(t=>t.name));
});

test('搜索结果相同时保留分组，缩小结果保留展开行，进度、快照或地图变化时不复用', () => {
  const a={id:'a'}, b={id:'b'}, row={};
  const prior={filtered:[a,b],rows:new Map([[a,row]]),groupSignature:'all',rowSignature:'a',
    localSignature:'query',detail:{},dump:{},guides:{}};
  const next={...prior,localSignature:'other'};
  assert.equal(canReuseQuestRows(prior,next),true);
  next.filtered=[a];
  assert.equal(canReuseQuestRows(prior,next),false);
  const rows=questFilterRows(prior,next,true);
  assert.equal(rows.get(a),row);
  assert.equal(rows.has({...a}),false);
  for (const field of ['detail','dump','guides','rowSignature']) {
    assert.equal(questFilterRows(prior,{...next,[field]:{}},true).size,0);
  }
  assert.equal(questFilterRows(prior,next,false).size,0);
});

test('同一行在本局不参与筛选中需重建恢复按钮，普通搜索仍能复用', () => {
  const src = require('node:fs').readFileSync(require.resolve('../renderer/map'),'utf8');
  const quest = {ui:{inactiveOnly:false}};
  const signature = require('node:vm').runInNewContext(
    src.slice(src.indexOf('function questRowSignature('),src.indexOf('function refreshQuests('))+'\nquestRowSignature',
    {quest, questLine:{}, state:{cfg:{}}, ...require('../renderer/common/quest-render-state')});
  const task = {}, rows = new Map([[task,{}]]);
  const prior = {rowSignature:signature('map'),rows};
  quest.ui.query = '钥匙';
  assert.equal(questFilterRows(prior,{rowSignature:signature('map')},true),rows);
  quest.ui.inactiveOnly = true;
  assert.equal(questFilterRows(prior,{rowSignature:signature('map')},true).size,0);
});

test('离线任务不占在线队号，默认无同步时间，开启后保留逐人详情和清除所需的标识', () => {
  const saved = (id,memberMark)=>({id,memberMark,nick:id,scope:'room',at:100,mode:'pve',quests:['q']});
  const room={self:{id:'a'},peers:[{id:'b'},{id:'c',sharing:{tasks:false}}],
    offlineQuests:[saved('c'),saved('d','甲'),saved('e','甲'),saved('f','2')]};
  const live = roomMemberBadges('a',room.peers);
  assert.deepEqual([...live.values()],['①','②','③']);
  const entries=offlineQuestMembers(room,'pve');
  assert.deepEqual(entries.map(p=>p.badge),['甲','④','⑤']);
  assert.ok(entries.every(p=>!('sync' in p)));
  assert.deepEqual(entries[0].saved,{id:'d',mode:'pve',at:100,scope:'room'});
  const timed=offlineQuestMembers({...room,offlineQuests:[...room.offlineQuests].reverse()},'pve',true);
  assert.deepEqual(timed.map(p=>p.badge).reverse(),entries.map(p=>p.badge));
  assert.ok(timed.every(p=>/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(p.sync)));
  const lines=questOwnerLines(['e','b',null],new Map(timed.map(m=>[m.peerId,m])),live.get('a'),id=>id,live);
  assert.deepEqual(lines.map(p=>[p.badge,p.name]),[['①','你'],['②','b'],['④','e（离线）']]);
  assert.equal(lines[2].sync,timed.find(p=>p.peerId==='e').sync);
});
