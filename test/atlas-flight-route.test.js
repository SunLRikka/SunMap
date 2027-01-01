'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {flightVisible, sameMarker, flightLabelsAll, saveFlightLabels, flightRadius, saveFlightRadius} = require('../renderer/common/atlas-flight-labels.js');
const {aligned, offsetKey, selectAtlasMarker} = require('../renderer/common/atlas-offset.js');
const {bossGroundZone, drawZone} = require('../renderer/common/atlas-zones.js');
const {createGround, cell} = require('../renderer/common/atlas-ground.js');
const {terrainRoute} = require('../renderer/common/atlas-route.js');
const {coords, viaEntrances, routingPoint, setEntrance, withEntrance, bindEntrancePicker} = require('../renderer/common/route-entrance.js');
const {directionCue, routeMode} = require('../renderer/common/route-direction.js');

test('中心区化学品容器在脚下时，先下银行楼梯，过车库通道后恢复目标，不增加任务编号', () => {
  const {planRoute}=require('../renderer/common/route-planner.js');
  const task = require('../data/quests-dump.json').tasks.find(t=>t.name==='塔科夫屠夫');
  const points = task.objectives.find(o=>o.text.includes('在中心区')).spots;
  const start = {x:76.74,y:24.06,z:101.42};
  for (const end of points) {
    const plan = planRoute({start,end,mapId:end.map});
    assert.equal(plan.points.length,2);
    const to = plan.points[1];
    assert.match(to.passage.label,/楼梯下车库/);
    const {legs,uncertain}=terrainRoute(null,[],plan.points.map(routingPoint));
    assert.equal(legs[0],null);
    assert.deepEqual(uncertain[0].map(p=>p.y),[start.y,24.93,15.81,15.73,15.45,end.y]);
    assert.equal(end.passage,undefined);
    const route = p=>planRoute({mapId:end.map,start:p,end}).points[1];
    assert.equal(route({x:49.46,y:18.94,z:152.08}).passage.via[0].y,15.81);
    assert.match(route({x:54.73,y:15.88,z:149.43}).passage.label,/通道/);
    assert.equal(route({x:82.17,y:15.48,z:105.24}).passage,undefined);
    assert.equal(route({...start,y:undefined}).passage,undefined);
    assert.equal(planRoute({mapId:'other',start,end}).points[1].passage,undefined);
    assert.equal(planRoute({mapId:end.map,start,end:{...end,entrancePoint:start}}).points[1].passage,undefined);
    assert.match(planRoute({mapId:end.map,start:end,end:start}).points[1].passage.label,/上地面/);
  }
});

function storage() {
  const map = new Map();
  return {localStorage:{getItem:k=>map.get(k) ?? null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
}
// 以下均为独立测试网格，不依赖游戏点位。
const eye = {x:0,y:2,z:0};
const selected = {group:'wikiKey',sourceId:'fixture',x:100,y:2,z:0};

test('自由飞行对勾选的各类图例统一按相机三维距离过滤，包含 50 米边界',()=>{
  for(const group of ['extract_pmc','label','wikiTask','boss:test','lock','quest:spot','wikiKey','wikiDoll','loose']) {
    const point={x:30,y:2,z:40,group};
    assert.ok(flightVisible(point,eye),group);
    assert.equal(flightVisible({...point,y:3},eye),false,group);
    assert.equal(flightVisible(point,eye,49),false,group);
    assert.ok(flightVisible(point,{...eye,x:2},49),group);
  }
  assert.ok(flightVisible({x:0,z:50},eye));
  assert.equal(flightVisible({x:0,z:50},eye,50,5),false);
  assert.equal(flightVisible({x:0,z:50.01},eye),false);
  assert.ok(sameMarker({...selected},selected));
  assert.equal(sameMarker({...selected,sourceId:'other'},selected),false);
});

test('自由飞行默认显示附近，记住图例距离和显示全部偏好，容忍损坏或不可用的存储',()=>{
  const store=storage();
  assert.equal(flightLabelsAll(store),false);
  assert.equal(flightRadius(store),50);
  for (const metres of [1,3500,25]) {
    assert.ok(saveFlightRadius(metres,store));
    assert.equal(flightRadius(store),metres);
  }
  for (const invalid of [0,-1,2.1,3501,NaN,Infinity]) {
    assert.equal(saveFlightRadius(invalid,store),false);
    assert.equal(flightRadius(store),25);
    assert.equal(flightRadius({localStorage:{getItem:()=>String(invalid)}}),50);
  }
  assert.equal(saveFlightRadius(40,{}),false);
  assert.equal(flightRadius({}),50);
  for(const all of [true,false]) {
    assert.ok(saveFlightLabels(all,store));
    assert.equal(flightLabelsAll(store),all);
  }
  assert.equal(saveFlightLabels(true,{}),false);
  assert.equal(flightLabelsAll({}),false);
});

test('微调预览不落盘，换卡撤销，旧坐标和其它地图不动',()=>{
  const m=Object.freeze({...selected}),key=offsetKey('fake',m);
  const view={detail:{id:'fake'},scene:{},invalidate(){}};
  selectAtlasMarker(view,m);
  view.atlasPreview={key,delta:{x:.05,y:-.1,z:.01}};
  assert.equal(aligned('fake',m,view.atlasPreview).x,100.05);
  assert.equal(aligned('fake',m,view.atlasPreview).y,1.9);
  assert.equal(aligned('other',m,view.atlasPreview),m);
  selectAtlasMarker(view,null);
  assert.equal(aligned('fake',m,view.atlasPreview),m);
});

test('BOSS 遮罩使用世界坐标、弱填充和虚线，后续任务边界恢复实线',()=>{
  const area=[{x:1,z:2},{x:3,z:4},{x:5,z:2}];
  const zone=bossGroundZone(area,'#ff865d'), grid={x:0,z:0,step:.5};
  const lines=[], fills=[], dashes=[], strokes=[];
  const ctx={
    beginPath(){},lineTo(x,y){lines.push([x,y]);},closePath(){},setLineDash(d){dashes.push(d);},
    fill(){fills.push(this.globalAlpha);},stroke(){strokes.push(this.globalAlpha);},
  };
  drawZone(ctx,grid,zone);
  drawZone(ctx,grid,{outline:zone.outline,color:'#aaaaaa',opacity:.2});
  assert.deepEqual(lines.slice(0,3),[[2.5,4.5],[6.5,8.5],[10.5,4.5]]);
  assert.ok(fills[0]>0 && fills[0]<.1 && strokes[0]>fills[0]);
  assert.equal(fills[1],.2);
  assert.deepEqual(dashes,[[10,8],[]]);
});

test('室内目标进出都走指定门口，分段避墙，不改站点和里程索引',()=>{
  const g=createGround({min:[0,0,0],max:[12,0,12]});
  g.floor.fill(0);
  for(let z=0;z<=12;z+=g.step) if(z!==9) g.walls[cell(g,6,z)]=1;
  const door={x:6,z:9,y:0};
  const start={x:1,z:2}, room=Object.freeze({x:9,z:2,entrancePoint:door});
  const points=[start,room,{x:1,z:3}].map(routingPoint);
  const {legs}=terrainRoute(g,[],points);
  assert.equal(legs.length,2);
  for(const [i,path] of legs.entries()) {
    assert.ok(path.some(p=>p.x===door.x && p.z===door.z));
    assert.ok(path.every(p=>!g.walls[cell(g,p.x,p.z)]));
    assert.deepEqual(path[0],points[i]);
    assert.deepEqual(path.at(-1),points[i+1]);
  }
  assert.deepEqual(viaEntrances(start,room),[start,door,room]);
  assert.deepEqual(terrainRoute(null,[],points).uncertain[0],[start,door,room]);
  assert.equal(terrainRoute(null,[],points).legs[0],null);
  assert.equal(coords({x:0,y:Infinity,z:1}),null);
  assert.deepEqual(routingPoint({...start,entrancePoint:{x:null,z:0}}),start);
});

test('自选入口按任务刷点隔离，不覆盖内置锚点，取消或切换目标不写入',()=>{
  const store=storage(), a={...selected,spawnKey:'a',entrancePoint:eye},b={...a,spawnKey:'b'};
  const door={x:10,z:2};
  assert.ok(setEntrance(a,door,store));
  assert.deepEqual(withEntrance(a,store).entrancePoint,door);
  assert.equal(withEntrance(b,store),b);
  assert.ok(setEntrance(a,null,store));
  assert.equal(withEntrance(a,store).entrancePoint,eye);
  const button={},clear={};
  let target=a, cancelled=false,callback;
  const view={beginRouteStartPick(onPick,onCancel,entrance){assert.ok(entrance);callback=onCancel;return true;},
    cancelRouteStartPick(){cancelled=true;callback();}};
  const render=bindEntrancePicker(view,button,clear,()=>target,()=>assert.fail('不应写入'),()=>{});
  button.onclick();
  target=b;
  render();
  assert.ok(cancelled);
  assert.equal(clear.hidden,true);
});

test('仅方向采用屏幕朝向、直线米数，未知模式安全回到避障折线',()=>{
  assert.equal(routeMode('direction'),'direction');
  assert.equal(routeMode('other'),'terrain');
  assert.deepEqual(directionCue({x:20,y:10},{x:20,y:50},eye,{x:3,z:4}),{x:20,y:30,angle:90,meters:5});
});
