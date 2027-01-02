'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DOMParser } = require('@xmldom/xmldom');
const { load } = require('../src/maps-data');
const { doorSection, matchDoor } = require('../src/lock-rooms');
const { makeProjection, mapPixelBounds } = require('../src/projection');
const { freeDoorMarkers } = require('../renderer/common/free-doors');
const { abstractLockPoint, doorIconLayout, lockPlans, appendLockPlans } = require('../renderer/common/lock-rooms');
const { atlasLevels } = require('../renderer/common/atlas-floors');
const { fitGap } = require('../scripts/calibrate-door-gaps');
const { maps } = load(path.join(__dirname,'../data/maps-dump.json'));
const locks = require('../data/lock-rooms.json').maps;
const free = require('../data/free-doors.json').maps;
const reserve = maps.find(m=>m.detail.key==='reserve').detail;
const towers = reserve.freeDoors.filter(d=>d.doorSection?.tower);

test('实体门补充方向和宽度，导航原始门沿与交互位置不变，原点失配即回退', () => {
  let regular = 0, locked = 0, gaps = 0;
  for (const {detail:d} of maps) {
    for (const [index,m] of freeDoorMarkers(d).entries()) {
      const original = free[d.id][index];
      const {doorSection:section,...door} = m.door;
      assert.deepEqual(door,original);
      assert.equal(m.doorSection,section);
      if (section?.edge || door.edge) regular++;
      if (section?.gap) gaps++;
      if (section) assert.equal(doorSection(d,{...door,y:door.y+.01}),null);
    }
    for (const row of locks[d.id]?.doors || []) {
      const lock = matchDoor(d,row);
      assert.deepEqual(lock.abstractDoor?.edge,row.edge);
      if (lock.doorSection?.edge || row.edge) locked++;
      if (lock.doorSection?.gap) gaps++;
    }
  }
  assert.deepEqual([regular,locked,gaps],[2373,226,16]);
});

test('抽象图只接受方向一致的连续墙缝，歧义、窄缝与空白均不补', () => {
  const edge = [[-.5,0],[.5,0]];
  const wall = x=>Math.abs(x-.125)<.5 ? 1 : 0;
  assert.deepEqual(fitGap(edge,(x,z)=>Math.abs(z-.125)<.1 ? wall(x) : 1),[[-.344,.125],[.594,.125]]);
  assert.equal(fitGap(edge,(x,z)=>Math.abs(z)>.12 ? wall(x) : 1),null);
  assert.equal(fitGap(edge,x=>Math.abs(x)<.25?1:0),null);
  assert.equal(fitGap(edge,()=>1),null);
  const anchor = reserve.freeDoors.find(d=>d.doorSection?.gap && d.edge);
  assert.equal(doorSection(reserve,{...anchor,edge:[[1,1],[2,2]]}),null);
  assert.equal(doorSection({...reserve,layers:[],svgLayer:'Other'},anchor),null);
});

test('门图标按屏幕朝向旋转，最大缩放时 2 倍图标的可见宽度覆盖窄门及宽门', () => {
  const marker = { group:'lock', x:1, y:2, z:3, abstractDoor:{edge:[[0,0],[0,2]]},
    doorSection:{gap:[[1,0],[2,0]]} };
  const screen = (x,z)=>({x:z*22,y:x*9});
  assert.deepEqual(abstractLockPoint(marker),{x:1.5,y:2,z:0});
  const lock = doorIconLayout(marker,screen,2,{zoom:60});
  assert.ok(Math.abs(lock.size*.8-9)<1e-6);
  assert.equal(lock.transform,'rotate(-90)');
  const physical = doorIconLayout(marker,screen,2,{abstract:false,zoom:60});
  assert.equal(physical.size*.8,44);
  assert.equal(physical.transform,'rotate(0)');
  const free = doorIconLayout({...marker,group:'freeDoor'},screen,2,{zoom:60});
  assert.ok(Math.abs(free.size*17.6/24-9)<1e-6);
  assert.match(free.transform,/^rotate\(-90\) translate/);
  assert.ok(doorIconLayout(marker,screen,1).size>10);
  assert.equal(doorIconLayout({},screen,1),null);
  assert.equal(doorIconLayout(marker,()=>({x:1,y:1}),2),null);
  assert.equal(doorIconLayout(marker,(x,z)=>({...screen(x,z),behind:true}),1),null);
});

test('储备站四座岗哨在二层，初始开启的门按关门位置落到墙缝，Atlas 切面高于门轴', () => {
  const plans = lockPlans(reserve);
  assert.equal(towers.length,4);
  assert.equal(plans.get('Second_Floor').towers.length,4);
  assert.equal(plans.get('Ground_Level').towers.length,0);
  assert.ok(towers.some(d=>d.open) && towers.some(d=>!d.open));
  const view = { detail:reserve, floor:'auto', view:{}, proj:{ unproject:()=>view.player } };
  const levels = atlasLevels(view,'reserve');
  for (const p of towers) {
    const {edge,tower} = p.doorSection;
    assert.ok(tower.walls.length>0 && tower.deck.length>0);
    for (const [x,z] of edge) {
      assert.ok(tower.walls.flat().some(([u,v])=>Math.hypot(x-u,z-v)<.09),p.id);
    }
    view.player=p;
    assert.equal(levels.active,'l2');
    assert.equal(levels.section().elevation,tower.elevation);
    assert.ok(levels.section().ceiling>p.y);
    assert.equal(levels.floorAt({...p,y:tower.elevation-2}),'first');
  }
  assert.equal(lockPlans({svgLayer:'base',freeDoors:[{x:0,z:0,y:1,edge:[[1,2],[1,3]]}]}).size,0);
});

test('储备站克隆底图只替换经剖面复核的旧岗哨，不改未配对的第五处', () => {
  const file = path.join(__dirname,'../data/maps',path.basename(reserve.svgPath));
  const doc = new DOMParser().parseFromString(fs.readFileSync(file,'utf8'),'image/svg+xml');
  const svg = doc.documentElement;
  svg.children = Array.from(svg.childNodes).filter(n=>n.nodeType===1);
  const floor = doc.getElementById('Second_Floor');
  svg.querySelectorAll = selector=>{
    assert.equal(selector,'#Second_Floor > path.reserve-floor-plan');
    return Array.from(floor.childNodes).filter(n=>n.localName==='path' && n.getAttribute('class')==='reserve-floor-plan')
      .map(n=>Object.assign(n,{remove:()=>floor.removeChild(n)}));
  };
  const proj=makeProjection(reserve);
  appendLockPlans(svg,reserve,proj,mapPixelBounds(reserve,proj),{dx:0,dy:25*reserve.transform[2]});
  for (const i of [16,17,19,20]) assert.equal(doc.getElementById('reserve-2nd-floor-'+i),null);
  assert.ok(doc.getElementById('reserve-2nd-floor-18'));
});
