'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sharedQuestPlan, sanitizeQuestPlan } = require('../server/protocol');
const { operationLocations, mapQuestLocations, questLegendKey, questExitIds, questExitContext } = require('../renderer/common/quest-locations');
const { questLocationGroups } = require('../renderer/common/quest-filter');
const { operationDetails } = require('../renderer/common/operation-tasks');
const item = 'a'.repeat(24), exit = 'e'.repeat(40), stage = 'b'.repeat(24);
const point = {x:4,y:1,z:6};
const dump = { maps:{woods:{name:'森林'}},traders:[{name:'滑雪者',slug:'skier',nickname:'Skier'}],
  traderDisplay:t=>t.nickname, items:{[item]:'净水器'},
  operationExits:()=>[{id:exit,name:'东门',position:point,outline:[point,{x:2,z:1},{x:3,z:2}]}] };
const setup = {map:'woods', exits:dump.operationExits, loose:[{position:point,items:[{id:item},{id:item}]}],
  ownersText:owners=>[...owners].join('+'),itemName:id=>dump.items[id],
  storyStage:id=>id===stage ? {label:'剧情', points:[point], item:true} : null};

const detail = {id:'woods',extracts:[
  ...dump.operationExits(), {id:'west',name:'西门',position:{x:1,z:3},faction:'shared'},
  {id:'scav',name:'Scav 门',position:{x:2,z:4},faction:'scav'},
  {id:'coop',name:'合作撤离',position:{x:3,z:5},faction:'shared'},
  {id:'season',name:'赛季门',position:{x:5,z:6},wikiDetails:{modeMasks:{pmc:4}}},
  {id:'missing',name:'未收录位置'}, {id:'closed',name:'关闭',position:point,available:false}
]};
function context(rows, peers, mapId='woods') {
  const raid = rows && {mapId,entries:rows.map(([id,status='available'])=>({id,status}))};
  return questExitContext(detail,'pve',false,questExitIds('woods',raid,peers));
}

test('行动任选出口按本人和队友各自本局的可用 ID 拆分归属，指定出口和散物不泛化',()=>{
  const key='escape:pmc';
  const mine=new Map([[key,true],['exit:pmc:'+exit,true],['item:'+item,true]]);
  const peer={id:'p',map:'woods',extracts:['west',exit],plan:{map:'woods',locations:[key]}};
  const exits = rows => mapQuestLocations({...setup,mine,peers:[peer],...context(rows,[peer])});
  const available = exits([[exit],['west','conditional'],['scav'],['coop'],['season'],['closed'],['missing'],['other']]);
  assert.deepEqual(available.filter(r=>r.id===key).map(r=>[r.mine,r.peers,r.zones.map(z=>z.label)]),
    [[true,['p'],['东门']],[false,['p'],['西门']]]);
  const changed=exits([['west'],[exit,'unavailable']]);
  assert.deepEqual(changed.filter(r=>r.mine&&r.id===key).flatMap(r=>r.zones.map(z=>z.label)),['西门']);
  assert.equal(changed.find(r=>r.id==='exit:pmc:'+exit).zones[0].label,'东门');
  assert.deepEqual(changed.find(r=>r.id==='item:'+item).spots,[point]);
  assert.equal(exits([[exit,'unavailable']]).some(r=>r.mine&&r.id===key),false);
  assert.deepEqual(exits(null).filter(r=>r.mine&&r.id===key).flatMap(r=>r.zones.map(z=>z.label)),['东门','西门']);
});

test('幸存撤离支线按地图、本人及队友的参与状态动态补点，换局、异图和条件撤离均不残留',()=>{
  const objective={id:'goal',type:'extract',text:'以幸存状态撤离该区域',maps:[],zones:[],spots:[]};
  const task={maps:['woods'],objectives:[objective,{id:'real',type:'visit',zones:[{map:'woods',...point}]}]};
  const peers=[{id:'a',map:'woods',extracts:['west']},{id:'b',map:'other',extracts:[exit]}];
  const hidden = new Map();
  const zones=(ctx,show=false)=>questLocationGroups(task,'woods',['','a','b'],hidden,false,show,ctx)
    .flatMap(g=>g.zones.map(z=>[[...g.owners],z.label||'原区域']));
  const original=[[['','a','b'],'原区域']];
  const raid=context([[exit],['west','conditional']],peers);
  assert.deepEqual(zones(raid),[...original,[[''],'东门'],[['a'],'西门']]);
  assert.deepEqual(zones(context(null)),original);
  assert.deepEqual(zones(context([[exit]],[],'other')),original);
  assert.deepEqual(zones(context([['west','conditional'],[exit,'unavailable']])),original);
  hidden.set('',new Set(['goal']));
  assert.deepEqual(zones(raid),[...original,[['a'],'西门']]);
  objective.optional=true;
  assert.deepEqual(zones(raid),original);
  assert.deepEqual(zones(raid,true),[...original,[['a'],'西门']]);
  objective.maps=['other'];
  assert.deepEqual(zones(raid,true),original);
  assert.deepEqual(objective.zones,[]);
});

test('只把普通幸存目标映射到可用出口，指定出口、转移、原有坐标都保持原义',()=>{
  const ctx=context([[exit]]);
  const zones=(text,extra)=>questLocationGroups({objectives:[{type:'extract',text,maps:['woods'],...extra}]},
    'woods',[''],new Map(),false,false,ctx).flatMap(g=>g.zones);
  for (const text of ['以“幸存”状态撤离森林或立交桥','从森林幸存撤离','撤离森林','幸存撤离'])
    assert.equal(zones(text)[0].label,'东门',text);
  for (const text of ['以幸存状态从秘密出口撤离','用转移功能从森林转移到灯塔','在森林幸存，并通过大桥载具撤离点撤离',
    '在森林以幸存状态通过车站撤离点撤离','在中心区使用载具撤离点'])
    assert.equal(zones(text).length,0,text);
  const prior={...point,map:'woods'};
  assert.deepEqual(zones('以幸存状态撤离森林',{zones:[prior]}),[prior]);
});

test('任意地图的行动仅在识别后标出出口，Scav 使用所属角色的出口',()=>{
  const row={title:'撤离地点',trader:'黑商',location:'任意地图',goal:'以幸存状态撤离 0/3'};
  const rows=[{row,detail:operationDetails(row,dump)}];
  assert.equal(operationLocations(rows,'woods','scav').size,0);
  const mine=operationLocations(rows,'woods','scav',true);
  const result=mapQuestLocations({...setup,mine,...context([['west'],['scav'],[exit]])});
  assert.equal(result[0].role,'scav');
  assert.deepEqual(result[0].zones.map(z=>z.label),['西门','Scav 门']);
  assert.equal(operationLocations(rows,'woods','pmc',true).size,0);
});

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
