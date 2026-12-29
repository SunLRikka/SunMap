'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { attachTaskDeltas, aligned, offsetKey, routeTarget, deltaAxes } = require('../renderer/common/atlas-offset');
const { createGround, cell } = require('../renderer/common/atlas-ground');
const { verifyDoorCell, terrainRoute } = require('../renderer/common/atlas-route');
const { routingPoint, localEntrance, setEntrance } = require('../renderer/common/route-entrance');
const { entranceCandidates, matchEntrance } = require('../renderer/common/door-anchors');
const data = require('../data/atlas-deltas.json');

function example(snapshot = data, patch = {}) {
  const r = data.records[0];
  const original = Object.freeze({ ...r.original, map:r.map, markerId:r.markerId, ...patch });
  const objective = {id:r.objectiveId, spots:[original]};
  attachTaskDeltas([{id:r.taskId,objectives:[objective]}],snapshot);
  return { r, original, p:objective.spots[0] };
}

test('任务校正表区分五辆地标和三处手机，车辆旁单独导航，原始点及 2D 默认结果不变', () => {
  const { dump } = require('../scripts/audit-door-anchors').audit();
  const task = dump.tasks.find(t=>t.name==='急诊室的故事');
  const spots = task.objectives[0].spots;
  const before = structuredClone(spots);
  attachTaskDeltas([task],data);
  assert.deepEqual(spots,before);
  const current = task.objectives[0].spots;
  assert.equal(current.length,8);
  assert.equal(current.filter(p=>p.atlasDelta?.precision==='item').length,3);
  assert.equal(current.filter(p=>p.atlasDelta?.precision==='landmark').length,5);
  const raw = require('../data/quests-dump.json').tasks.find(t=>t.id===task.id).objectives[0];
  for (const p of current) {
    assert.equal(routeTarget(p.map,p,false),p);
    const q = aligned(p.map,p);
    const stop=routeTarget(p.map,p,true);
    assert.deepEqual({x:stop.x,y:stop.y,z:stop.z},p.atlasDelta.approach);
    if (!p.atlasDelta) { assert.equal(q,p); continue; }
    const { original, source } = p.atlasDelta;
    assert.deepEqual(stop.original,original);
    assert.equal(q.deltaKey,p.deltaKey);
    assert.equal(source.item,raw.item);
    assert.equal(source.shots.length,2);
    for (const shot of source.shots) assert.ok(fs.existsSync(path.join(__dirname,'../data/task-shots',shot)));
    if (p.atlasDelta.precision==='item') assert.ok(raw.spots.some(r=>['x','y','z'].every(k=>Math.abs(r[k]-q[k])<.01)));
    else assert.equal(source.group,undefined);
    assert.ok(q.x>=source.box[0] && q.x<=source.box[3] && q.z>=source.box[2] && q.z<=source.box[5]);
    assert.ok(Math.hypot(q.x-source.car.x,q.z-source.car.z)<3);
    assert.equal(aligned('other',p),p);
  }
});

test('换版移动、标记不一致、低置信度、异常偏移和重复记录不自动生效', () => {
  const { r, p } = example();
  assert.notEqual(offsetKey(p.map,p),offsetKey(p.map,example(data,{z:p.z+1}).p));
  for (const row of [{...r,confidence:'low'},{...r,markerId:null},{...r,delta:{dx:0,dy:0,dz:101}},
    {...r,original:{...r.original,x:r.original.x+1}},{...r,source:null}]) {
    assert.equal(example({schema:1,records:[row]}).p.atlasDelta,null);
  }
  assert.equal(example({schema:1,records:[r,r]}).p.atlasDelta,null);
  assert.equal(deltaAxes({dx:0,dy:NaN,dz:0}),null);
  const target=routeTarget(p.map,p,true);
  const store=new Map();
  const storage={localStorage:{getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v)}};
  const stop={...p,spawnKey:p.deltaKey};
  assert.ok(setEntrance(stop,r.source.car,storage));
  assert.deepEqual(localEntrance({...target,spawnKey:p.deltaKey},storage),r.source.car);
});

test('SPT 门洞须有同层落脚面，开门只改变本次寻路副本，危险区、厚墙、未知高度和未带钥匙不放行', () => {
  // 纯栅格夹具，与游戏坐标无关。
  const g=createGround({min:[0,0,0],max:[10,1,10]});
  g.floor.fill(0);
  for(let i=10;i<g.w*g.h;i+=g.w) g.walls[i]=1;
  const door={x:5,y:0,z:5,source:'auto-spt-door',portal:{yaw:90,level:1,componentId:2}};
  const start={x:1,y:0,z:5},end={x:9,y:0,z:5,entrancePoint:door};
  const route=point=>terrainRoute(g,[],[start,routingPoint(point),start]);
  const mid=cell(g,door.x,door.z);
  assert.ok(route(end).legs.every(Boolean));
  assert.equal(g.walls[mid],1);
  assert.ok(route({...end,entrancePoint:{...door,source:'auto-lock',locked:true}}).legs.every(p=>p===null));
  assert.ok(route({...end,entrancePoint:{...door,source:'auto-lock',locked:false}}).legs.every(Boolean));
  for (const [i,bits] of [[mid,5],[mid+1,1],[mid-1,4]]) {
    const patch={...g,walls:g.walls.slice()};
    patch.walls[i]=bits;
    assert.equal(verifyDoorCell(patch,door),false);
  }
  g.floor[mid+1]=-32768;
  assert.equal(verifyDoorCell(g,door),false);
  g.floor[mid+1]=300;
  assert.equal(verifyDoorCell(g,door),false);
});

test('实际同层匹配保留 SPT 场景组件和门朝向，普通锁的坐标不能替代门洞', () => {
  const maps = require('../src/maps-data');
  const doors = require('../data/door-anchors.json').maps;
  const { matched } = require('../scripts/audit-door-anchors').audit();
  const row=[...matched.values()].find(r=>r.entrance.source==='auto-spt-door'&&r.entrance.portal);
  assert.ok(row);
  const detail=maps.get().maps.find(m=>m.id===row.point.map).detail;
  const {entrancePoint,...point}=row.point;
  const entry=matchEntrance(detail,entranceCandidates(detail,doors[detail.id]),row.objective,point);
  assert.deepEqual(routingPoint({...point,entrancePoint:entry}).entrancePoint.portal,row.entrance.portal);
  assert.ok(doors[detail.id].some(d=>d.componentId===entry.portal.componentId && d.level===entry.portal.level && d.yaw===entry.portal.yaw));
});

test('同目标重叠点按 markerId 独立校正，不让手调跨点生效',()=>{
  const r=data.records[0];
  const o={id:r.objectiveId,spots:[r.markerId,'second'].map(markerId=>({...r.original,map:r.map,markerId}))};
  attachTaskDeltas([{id:r.taskId,objectives:[o]}],data);
  assert.equal(o.spots[0].atlasDelta,r);
  assert.equal(o.spots[1].atlasDelta,null);
  assert.notEqual(...o.spots.map(p=>offsetKey(p.map,p)));
});
