'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inviteText,joinedInvite,parseInvite,diagnose,memberSharing}=require('../renderer/common/room-setup');
const {candidatePoints}=require('../renderer/common/quest-guide-points');
const {selectedCarry,teamEntrance,carrySatisfied}=require('../renderer/common/quest-carry-view');
const {sharingState}=require('../server/protocol');
const {roomQuestRenderSignature}=require('../renderer/common/quest-render-state');
const {attachTaskDeltas,aligned,checkAtlasSectors,routeTarget,offsetKey}=require('../renderer/common/atlas-offset');

test('急诊室的故事跨图预览八处，燃油危机按两区分别选择，完成一区只推荐另一区', () => {
  const {candidateGroups} = require('../renderer/common/quest-guide-points');
  const {questObjectiveModel} = require('../renderer/common/phase6-map-ui');
  const {tasks} = require('../src/quests-data').load(require.resolve('../data/quests-dump.json'));
  const city = tasks.find(t=>t.name==='急诊室的故事');
  const fuel = tasks.find(t=>t.name==='燃油危机');
  const model = questObjectiveModel(fuel, 'other');
  const {initial, groups} = candidateGroups(model, 'other', new Set([fuel.objectives[0].id]));
  assert.deepEqual(groups.map(g=>g.points.length), [2,2]);
  assert.deepEqual(groups.map(g=>g.label), ['发电站周边 · 任选一处','北部区域 · 任选一处']);
  assert.equal(initial.entry.objective.id,fuel.objectives[1].id);
  const other = candidateGroups(questObjectiveModel(city, 'other'),'other');
  assert.equal(other.initial.points.length,8);
  assert.equal(other.initial.map,city.objectives[0].spots[0].map);
  const missing = [];
  for (const task of tasks) for (const entry of questObjectiveModel(task, null).entries) {
    for (const map of entry.maps) {
      const points = entry.points.filter(r => r.point.map === map);
      if (points.length > 1 && !candidatePoints(entry, map).length) missing.push([task.name, entry.index]);
    }
  }
  assert.deepEqual(missing, []);
});

test('候选点限定同目标、同图、同一件物品，原始编号不变，判定区独立',()=>{
  const spots=[{map:'a',x:1,z:2},{map:'b',x:2,z:1},{map:'a',x:3,z:1}];
  const o={type:'findQuestItem',id:'obj',count:1,item:'item',spots,zones:[{map:'a'}]};
  assert.deepEqual(candidatePoints({objective:o},'a'),[spots[0],spots[2]]);
  assert.deepEqual(candidatePoints({objective:o},'b'),[]);
  for (const patch of [{type:'visit'},{count:2},{id:null},{item:null}])
    assert.deepEqual(candidatePoints({objective:{...o,...patch}},'a'),[]);
});

test('区域修正平移中心、轮廓和上下界，原始数据、标记和本机旧版偏移不受影响',()=>{
  const original={x:1,y:2,z:3,top:4,bottom:0,outline:[[0,0],[1,1],[0,1]]};
  const zone=Object.freeze({...original,map:'zones'});
  const row={map:'zones',taskId:'task',objectiveId:'area',original,kind:'zone',precision:'zone',
    source:{trigger:'test'},confidence:'high',delta:{dx:1,dy:-1,dz:3}};
  const o={id:'area',zones:[zone,{...zone,top:5}]};
  attachTaskDeltas([{id:'task',objectives:[o]}],{schema:2,records:[row]});
  const [p,stale]=o.zones;
  assert.equal(routeTarget('zones',p,false),p);
  assert.equal(aligned('zones',stale),stale);
  const target=aligned('zones',p);
  assert.deepEqual([target.x,target.y,target.z,target.top,target.bottom],[2,1,6,3,-1]);
  assert.deepEqual(target.outline,[[1,3],[2,4],[1,4]]);
  assert.deepEqual(zone.outline,original.outline);
  assert.notEqual(offsetKey('zones',p),offsetKey('zones',stale));
});

test('内置校正过期停用，手调优先，导航不沿用旧地标的接近点',t=>{
  const p={map:'fixture',deltaKey:'stale',x:0,y:1,z:2,atlasDelta:{source:{sector:'s',sha256:'before'},
    delta:{dx:1,dy:1,dz:1},approach:{x:2,y:1,z:2}}};
  assert.equal(routeTarget(p.map,p,true).x,2);
  checkAtlasSectors(p.map,[{id:'s',sha256:'after'}]);
  assert.equal(aligned(p.map,p),p);
  const previous=global.localStorage;
  global.localStorage={getItem:()=>JSON.stringify({x:4,y:3,z:2})};
  t.after(()=>{if (previous) global.localStorage=previous;else delete global.localStorage;});
  assert.equal(routeTarget(p.map,{...p,deltaKey:'manual'},true).x,4);
});

test('成员转发实连地址，域名、加密连接、IPv6 和非默认端口可往返，不附加口令',()=>{
  const {parseServer}=require('../src/room-client');
  for (const url of ['10.1.2.3','ws://game.example:9090/ws','https://room.example:443','wss://room.example/ws','[2001:db8::1]:9000']) {
    const server=parseServer(url,8787);
    const room={status:'online',server,pass:'hidden'};
    const text=joinedInvite(room,' 二队 ',{running:true,port:server.port},'10.9.9.9');
    assert.ok(text && !text.includes('hidden') && !text.includes('10.9.9.9'),url);
    const parsed=parseInvite(text);
    assert.equal(parsed.roomId,'二队');
    assert.deepEqual(parseServer(parsed.url,parsed.port),server);
    assert.equal(joinedInvite({...room,status:'reconnecting'},'二队'),'');
  }
  for (const invalid of ['ws://a.example','user:pw@game.example','game.example?token=test','foo#x','[::1]','localhost',
    '0x7f000001','127.1','[0:0:0:0:0:0:0:1]','[ff01::1]','wss://127.0.0.1','wss://localhost','wss://x/ws']) {
    assert.equal(parseInvite('SunMap 邀请 '+invalid+':8787 / 房间'),null,invalid);
  }
  const room={status:'online',server:parseServer('127.0.0.1',17887)};
  assert.equal(joinedInvite(room,'一队',{running:true,port:8787},'10.3.2.1'),'');
  assert.equal(joinedInvite(room,'一队',{running:true,port:17887},'10.3.2.1'),'SunMap 邀请 10.3.2.1:17887 / 一队');
});

test('邀请只发送用户选择的网卡地址、实际端口与房间号，拒绝回环、附加参数和非法地址',()=>{
  const text=inviteText('10.23.5.4',23456,' 带新手 一队 ','secret');
  assert.equal(text,'SunMap 邀请 10.23.5.4:23456 / 带新手 一队');
  assert.deepEqual(parseInvite(text),{url:'10.23.5.4',port:23456,roomId:'带新手 一队'});
  for(const input of ['127.0.0.1','0.0.0.0','1.2.3.500','169.254.3.2','224.0.0.1','host/path','10.0.0.1?pass=x'])
    assert.equal(inviteText(input,111,'a'),'');
  assert.equal(parseInvite(text+'\npass=secret'),null);
  assert.equal(parseInvite('SunMap 邀请 10.23.5.4:80000 / 123'),null);
  const room={status:'online',self:{id:'self'},peers:[],caps:[]};
  const steps=diagnose(null,room,true,true);
  assert.ok(steps.at(-1)[1].includes('核对'));
  assert.doesNotMatch(JSON.stringify(steps),/密码错误|口令错误/);
  assert.equal(diagnose({ok:true,serviceOk:false,protoOk:true},room,false,true)[1][1],'服务身份不符');
  assert.match(memberSharing({...room,peers:[{id:'old'}]},{id:'old'},{},'map'),/状态未知/);
  assert.deepEqual(sharingState({position:true,tasks:false,pass:'secret',files:['private']}),{position:true,tasks:false});
  assert.equal(sharingState({position:true,tasks:1}),null);
});

test('同一份全队钥匙用于携带与顺路，替代钥匙、双锁、筛选、旧服、撤回、重连和换图',()=>{
  const me={id:'self'},peer={id:'teammate',map:'a',plan:{map:'a',carried:['k:a|b']}};
  const room={status:'online',leaderId:'self',caps:['quest-plan'],quests:{teammate:['task']},peers:[peer]};
  const mine=new Set(['k:c']), all=[me,{id:'peer:teammate'}];
  const door={source:'auto-lock',keyId:'a',requiredKeys:[['a','b'],['c']]};
  const scoped=(r=room,list=all)=>selectedCarry(r,'a',list,mine);
  const open=records=>teamEntrance(door,records,()=> '队友');
  assert.deepEqual(open(scoped()).companions,['队友']);
  assert.ok(carrySatisfied(scoped(),'k:a|b','self'));
  assert.ok(!carrySatisfied(scoped(),'k:a','self'));
  assert.ok(!mine.has('k:a|b'));
  assert.ok(open(scoped(room,[me])).locked);
  for(const patch of [{status:'reconnecting'},{quests:{}},{caps:[]},{peers:[]},{peers:[{...peer,map:'b'}]},
    {peers:[{...peer,plan:null}]},{peers:[{...peer,sharing:{tasks:false}}]}])
    assert.ok(open(scoped({...room,...patch})).locked);
  const signature=roomQuestRenderSignature(room,[peer]);
  assert.notEqual(signature,roomQuestRenderSignature({...room,leaderId:'teammate'},[peer]));
  peer.plan.carried=[];
  assert.ok(open(scoped()).locked);
  assert.notEqual(signature,roomQuestRenderSignature(room,[peer]));
  peer.plan.carried=['k:b'];
  assert.ok(!open(scoped()).locked);
  mine.clear();
  assert.ok(open(scoped()).locked);
});
