'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sharedQuestPlan, sanitizeQuestPlan } = require('../server/protocol');
const { operationLocations, mapQuestLocations, questLegendKey } = require('../renderer/common/quest-locations');
const { operationDetails } = require('../renderer/common/operation-tasks');
const item = 'a'.repeat(24), exit = 'e'.repeat(40), stage = 'b'.repeat(24);
const point = {x:4,y:1,z:6};
const dump = { maps:{woods:{name:'森林'}},traders:[{name:'滑雪者',slug:'skier',nickname:'Skier'}],
  traderDisplay:t=>t.nickname, items:{[item]:'净水器'},
  operationExits:()=>[{id:exit,name:'东门',position:point,outline:[point,{x:2,z:1},{x:3,z:2}]}] };
const setup = {map:'woods', exits:dump.operationExits, loose:[{position:point,items:[{id:item},{id:item}]}],
  ownersText:owners=>[...owners].join('+'),itemName:id=>dump.items[id],
  storyStage:id=>id===stage ? {label:'剧情', points:[point], item:true} : null};

test('三类图例分别控制本人、队友和目标，同时保留旧版支线键',()=>{
  assert.equal(questLegendKey('side','zone'),'quest:zone');
  assert.equal(questLegendKey('story','spot'),'quest:story:spot');
  assert.equal(questLegendKey('operation','peer:a'),'quest:operation:peer:a');
  assert.equal(questLegendKey('story','mine'),'quest:story:mine');
  assert.equal(questLegendKey('operation','spot','b'),'quest:operation:spot:peer:b');
  assert.equal(questLegendKey('side','zone','b'),'quest:zone:peer:b');
});

test('任务图例按稳定成员 ID 分组，重排、改名和重载保留各人各分类折叠状态',()=>{
  const { questBranches, questFolds } = require('../renderer/common/quest-legend');
  const rows = [{ ownerId:'p', ownerName:'同名', kind:'operation' },{ ownerId:null, ownerName:'我', kind:'side' },
    { ownerId:'q', ownerName:'同名', kind:'operation' },{ ownerId:'p', ownerName:'同名', kind:'story' }];
  const branches = questBranches(rows);
  assert.deepEqual(branches.map(b=>b.id),[null,'p','q']);
  assert.deepEqual([...branches[1].categories.keys()],['operation','story']);
  const data = new Map(), storage = {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const opened = questFolds(storage);
  opened.toggle('p','story');
  opened.toggle('q',null);
  const restored = questFolds(storage);
  rows[0].ownerName = '改名';
  assert.equal(questBranches(rows.reverse()).length,3);
  assert.ok(restored.isClosed('q',null) && restored.isClosed('p','story'));
  assert.ok(!restored.isClosed('p',null) && !restored.isClosed('q','story') && !restored.isClosed('p','operation'));
});

test('行动按真实角色、地图和未完成目标生成区域与散物点，无法确认的出口不泛化',()=>{
  const row={title:'撤离地点',trader:'滑雪者',location:'森林',
    goal:'通过东门撤离点撤离 0/1\n收集净水器 1/3\n上交净水器 0/1\n通过某个撤离点撤离 0/1'};
  const detail=operationDetails(row,dump);
  assert.equal(detail.traderName,'Skier');
  assert.equal(operationDetails({...row,trader:'Skier'},dump).trader.slug,'skier');
  assert.equal(operationLocations([{row,detail}],'woods','scav').size,0);
  assert.equal(operationLocations([{row,detail}],'factory','pmc').size,0);
  const any = operationDetails({...row,goal:'以幸存状态撤离 0/3'},dump);
  assert.ok(operationLocations([{row,detail:any}],'woods','pmc').has('escape:pmc'));
  const mine=operationLocations([{row,detail}],'woods','pmc');
  assert.deepEqual([...mine.keys()],['exit:pmc:'+exit,'item:'+item]);
  const [area,spot]=mapQuestLocations({...setup,mine});
  assert.deepEqual(area.zones[0].outline,[[4,6],[2,1],[3,2]]);
  assert.equal(area.operation,row);
  assert.deepEqual(spot.spots,[point]);
  detail.goals[0].progress.remaining=detail.goals[1].progress.remaining=0;
  assert.equal(operationLocations([{row,detail}],'woods','pmc').size,0);
});

test('只共享本图目标 ID，关闭共享和异图不显示，迟加入后按目标合并归属',()=>{
  const key='story:'+stage;
  const plan=sharedQuestPlan([],{map:'woods',hidden:['private'],locations:[key,key,'item:'+item,'exit:pmc:'+exit,'私密文字',{x:3}]});
  assert.deepEqual(plan,{map:'woods',hidden:[],carried:[],locations:['exit:pmc:'+exit,'item:'+item,key]});
  assert.equal(sanitizeQuestPlan({locations:[key]}),null);
  assert.equal(sharedQuestPlan([],null),null);
  const peer={id:'a',plan};
  const mine=new Map([[key,true]]);
  const peers=[peer,{id:'b',plan:{...plan,map:'shoreline'}},{id:'c',plan,sharing:{tasks:false}}];
  const result=mapQuestLocations({...setup,mine,peers});
  assert.equal(result.length,3);
  assert.ok(result[0].mine && result[0].kind==='story' && result[0].spots.length===1);
  for(const entry of result) assert.deepEqual(entry.peers,['a']);
  assert.equal(mapQuestLocations({...setup,mine:new Map(),peers:peers.slice(1)}).length,0);
});
