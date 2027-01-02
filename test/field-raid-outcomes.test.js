'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { raidExits, exitCandidate, outcomeRecord, raidBook, outcomeStats } = require('../renderer/common/raid-outcomes');

const position = {x:0,y:3,z:0};
const exit = {id:'gate', name:'3号门', faction:'pmc', position};
const other = {id:'road', name:'公路', faction:'shared', position:{...position,x:100}};
const map = {id:'A', extracts:[exit,{...exit,faction:'scav'},other]};
const maps = new Map([[map.id,map],['B',{...map,id:'B'}]]);
const shot = {...position,at:10000};
const raid = {id:'one',mapId:map.id,start:9000,end:100000,role:'pmc',shots:[shot]};
function localStore() {
  return {getItem(k){return this[k]},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}};
}
test('出口需匹配地图和角色，合并相同编号的双角色轮廓',()=>{
  assert.equal(raidExits(raid,{...map,id:'B'}).length,0);
  assert.deepEqual(raidExits(raid,map),[exit,other]);
  assert.deepEqual(raidExits({...raid,role:'scav'},map).map(e=>e.faction),['scav','shared']);
  assert.deepEqual(raidExits({...raid,role:null},map).map(e=>e.faction),['shared','shared']);
  assert.equal(exitCandidate({...raid,role:'scav'},{...map,extracts:[exit]}),null);
  assert.equal(exitCandidate({...raid,role:'scav',shots:[{...shot,x:99}]},map).exit,other);
});
test('只用末帧，限制战局时间、高差和距离，超出中心半径但在长出口内也可建议',()=>{
  const at = p=>exitCandidate({...raid,shots:[shot,{...shot,...p}]},map);
  assert.equal(at({x:35,y:8}).seconds,90);
  for (const p of [{x:35.1},{y:8.1},{at:9999},{at:raid.end},{z:NaN}]) assert.equal(at(p),null);
  assert.equal(exitCandidate({...raid,shots:[]},map),null);
  const outline=[{x:-1,z:-5},{x:50,z:-5},{x:50,z:5},{x:-1,z:5}];
  const result=exitCandidate({...raid,shots:[{...shot,x:42}]},{...map,extracts:[{...exit,outline}]});
  assert.ok(result.inside && result.distance===42);
});
test('重叠出口、近距无法消歧和转移不会猜成功',()=>{
  for (const x of [0,4.9]) assert.equal(exitCandidate(raid,{...map,extracts:[exit,{...other,position:{...position,x}}]}),null);
  assert.equal(exitCandidate({...raid,transit:true},map),null);
  assert.equal(outcomeRecord({...raid,transit:true},map,'death'),null);
  assert.equal(outcomeRecord(raid,map,'pending'),null);
  assert.equal(outcomeRecord(raid,map,'survived','other'),null);
});
test('死亡允许无位置，只有明确选择才带坐标，不能混入图片路径或出口',()=>{
  const marked=outcomeRecord({...raid,shots:[{...shot,path:'never'}]},map,'death',exit.id,0);
  assert.deepEqual(marked.point,shot);
  assert.ok(!('exitId' in marked));
  assert.equal(outcomeRecord(raid,map,'death',null,1),null);
  assert.equal(outcomeRecord(raid,map,'death',null,{...shot,at:raid.end}),null);
  assert.deepEqual(outcomeRecord({...raid,shots:[]},map,'death',null,marked.point),marked);
  assert.equal(outcomeRecord({...raid,shots:[]},map,'death').point,undefined);
  assert.equal(outcomeRecord(raid,map,'survived',exit.id,0).point,undefined);
});
test('同局改判不重复，日志轮转后仍能统计，模式隔离、可撤销、跳过坏记录',()=>{
  const storage=localStore();
  const book=raidBook(storage,'pve');
  book.put(outcomeRecord(raid,map,'death',null,0));
  book.put(outcomeRecord(raid,map,'survived',exit.id));
  storage['sunmap.raid-outcome.v1.pve.damaged']='{';
  assert.equal(raidBook(storage,'pvps').entries.size,0);
  const reload=raidBook(storage,'pve');
  assert.equal(reload.entries.size,1);
  const s=outcomeStats(reload,[],maps);
  assert.equal(s.survived,1);
  assert.equal(s.death,0);
  assert.deepEqual(s.exits.map(e=>e.count),[1,0,0,0]);
  assert.equal(s.exits[0].exit.faction,'shared');
  reload.remove(raid.id);
  assert.equal(raidBook(storage,'pve').entries.size,0);
});
test('按地图与角色过滤，转移不计数，出口未知、失踪和待核对独立列出',()=>{
  const book=raidBook(localStore(),'pve');
  const rows=[raid,{...raid,id:'two',role:'scav'},{...raid,id:'three'},{...raid,id:'four',mapId:'B'},
    {...raid,id:'five',transit:true},{...raid,id:'six'},{...raid,id:'seven'}];
  for (const [i,status,key] of [[0,'runthrough','gate'],[1,'survived','gate'],[2,'survived'],[3,'death'],[5,'mia']])
    book.put(outcomeRecord(rows[i],map,status,key));
  const s=outcomeStats(book,rows,maps);
  assert.deepEqual([s.survived,s.runthrough,s.mia,s.death,s.pending,s.transit,s.unknownExit],[2,1,1,1,1,1,1]);
  assert.equal(s.exits[0].count,2);
  const pmc=outcomeStats(book,rows,maps,'A','pmc');
  assert.deepEqual(pmc.exits.map(e=>e.count),[1,0]);
  assert.equal(pmc.deaths.length,0);
});
