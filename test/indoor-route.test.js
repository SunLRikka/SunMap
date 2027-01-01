'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const zlib=require('node:zlib');
const {maps}=require('../src/maps-data').load(require.resolve('../data/maps-dump.json'));
const {accessEdges,decodeWalkRows,floorGrid,crossedDoors,restrictLocks}=require('../renderer/common/indoor-route');
const {terrainRoute}=require('../renderer/common/atlas-route');
const {routingPoint}=require('../renderer/common/route-entrance');
const {matchEntrance}=require('../renderer/common/door-anchors');
const customs=maps.find(m=>m.detail.key==='customs').detail;
const a={x:181.791,y:6.85,z:170.147},b={x:170.79,y:6.88,z:172};
function loadRows(key) {
  const data=zlib.gunzipSync(fs.readFileSync(require.resolve('../data/navigation/'+key+'.gz')));
  return decodeWalkRows(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
}

test('主图可走面可离线解码，错版、损坏和无楼层依据不用于同层规划',()=>{
  const keys=new Set(maps.filter(m=>m.detail.freeDoors?.length).map(m=>m.detail.key));
  assert.equal(keys.size,13);
  for(const k of keys) assert.ok(loadRows(k).n>0,k);
  assert.throws(()=>decodeWalkRows(new ArrayBuffer(16)));
  const rows=loadRows('customs');
  assert.equal(floorGrid(rows,{...a,y:undefined},b),null);
  assert.equal(floorGrid(rows,{...a,y:a.y+4},b),null);
  assert.equal(floorGrid(rows,{...a,y:11},{...b,y:11}),null);
});

test('海关 311 房去对面厨房绕墙过门，愿者上钩只采用真实敞口，危险区不穿越',()=>{
  const objective={id:'5b4796c086f7745877352c2c'};
  const entrancePoint=matchEntrance(customs,[],objective,b);
  assert.equal(entrancePoint.source,'scene-passage');
  assert.match(entrancePoint.label,/315 房对面厨房右上角的微波炉/);
  assert.equal(matchEntrance(customs,[],objective,{...b,x:175}),null);
  const rows=loadRows('customs');
  const door=customs.freeDoors.find(d=>d.room==='311 房');
  const doors=accessEdges(customs,{[door.id]:'我的门'});
  const points=[a,{...b,entrancePoint}];
  const route=terrainRoute(null,[],points,rows,doors);
  assert.ok(route.sampled && route.legs[0]?.length>4);
  assert.ok(route.legs[0].some(p=>p.x===entrancePoint.x && p.z===entrancePoint.z));
  assert.deepEqual(route.crossings[0].map(d=>d.name),['我的门']);
  const danger=[{outline:[{x:178,z:169},{x:184,z:169},{x:184,z:174},{x:178,z:174}]}];
  const blocked=terrainRoute(null,danger,points,rows,doors);
  assert.equal(blocked.legs[0],null);
  assert.deepEqual(blocked.crossings[0],[]);
});

test('未携带的锁门保持封闭，已确认携带也只能开启对应的同层门',()=>{
  const grid=()=>({x:0,z:0,step:1,w:5,h:5,walls:new Uint8Array(25),floor:new Int16Array(25).fill(100)});
  const door={key:'k',edge:[[1,2],[3,2]],x:2,y:1,z:2};
  for (const [keyId,locked,y,expected] of [['k',true,1,1],['x',false,1,1],['k',false,4,1],['k',false,1,0]]) {
    const p=routingPoint({...a,entrancePoint:{...door,source:'auto-lock',keyId,locked,y}});
    const g=grid();
    restrictLocks(g,[door],[p.entrancePoint]);
    assert.equal(g.walls[12],expected);
  }
});

test('相交同一扇门只提示一次，走到门口、折返、擦过门边及楼上经过均不提示',()=>{
  const doors=[{edge:[[1,2],[3,2]],id:'d',y:0}];
  const path=(...zz)=>zz.map(z=>({x:2,y:0,z}));
  assert.equal(crossedDoors(path(1,2,3,1,3),doors).length,1);
  for(const p of [path(1,2),path(1,2,1),path(1,3).map(q=>({...q,y:3})),path(1,3).map(q=>({...q,x:1}))])
    assert.deepEqual(crossedDoors(p,doors),[]);
});
