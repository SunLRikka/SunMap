'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validateLayer, applyTacticalPoints } = require('../src/tactical-points');
const { classifyWay } = require('../scripts/import-boss-tactical-points');
const events = require('../data/event-points.json');
const tactical = require('../data/boss-tactical-points.json');
const layers = Object.values(tactical.maps);
const all = k => layers.flatMap(m=>m[k]);

test('SPT 导出点有来源与三轴，主树唯一，候选与巡逻节点分离', () => {
  validateLayer(events, 'event-points.json');
  validateLayer(tactical, 'boss-tactical-points.json');
  const trees = Object.values(events.maps).filter(x=>x.eventPoints.length);
  assert.equal(trees.length, 6);
  for (const {eventPoints} of trees) {
    assert.equal(eventPoints.filter(t=>t.kind==='mainTree').length, 1);
    assert.ok(eventPoints.every(p=>/NewYear_Event\/.*Christmas_Pine_/.test(p.evidence)));
    assert.equal(new Set(eventPoints.map(p=>JSON.stringify(p.position))).size, eventPoints.length);
  }
  assert.ok(all('bossStays').every(p=>p.tag==='BossGluhar'));
  assert.ok(all('guardPosts').every(p=>p.tag==='Scout' && p.role==='followerGluharScout'));
  assert.ok(layers.every(m=>!Object.hasOwn(m,'patrolRoutes') && !Object.hasOwn(m,'sightLines')));
});

test('旧巡逻数据不能重新显示', async()=>{
 const {addTacticalMarkers}=await import('../renderer/common/tactical-overlay.js');
 addTacticalMarkers({patrolRoutes:[{points:[{}]}]},()=>assert.fail('意外显示巡逻标记'));
});

test('六图优先用实测与搜索区，缺少记录时只显示一个 SPT 主树候选', async () => {
  const {addTacticalMarkers,tacticalCard}=await import('../renderer/common/tactical-overlay.js');
  const notes=require('../data/field-notes.json').maps;
  const maps=Object.keys(events.maps).map(id=>({detail:{id,...structuredClone(notes[id])}}));
  const before=structuredClone(notes);
  applyTacticalPoints(maps,path.join(__dirname,'../data'));
  const candidates=[];
  for (const {detail} of maps) {
    if (notes[detail.id]) {
      assert.deepEqual(detail.fieldNotes,before[detail.id].fieldNotes);
      assert.ok(!detail.eventPoints?.length);
    }
    const mixed={...detail,...events.maps[detail.id]};
    addTacticalMarkers(mixed,(group,x,z,y,label,extra)=>{
      if(group!=='fieldHoliday') return;
      assert.ok(!notes[detail.id]);
      assert.match(label,/SPT 待核对/);
      assert.match(tacticalCard({group,x,y,z,...extra},s=>s),/场景候选 · 待核对/);
      candidates.push(detail.id);
    });
  }
  assert.equal(candidates.length,0);
  for (const [id, layer] of Object.entries(events.maps)) {
    if (!layer.eventPoints.length) continue;
    const markers=[];
    addTacticalMarkers({id, ...layer}, (group,x,z,y,label,extra) => {
      if (group !== 'fieldHoliday') return;
      assert.match(label,/SPT 待核对/);
      assert.match(tacticalCard({group,x,y,z,...extra},s=>s),/场景候选 · 待核对/);
      markers.push(extra.tactical.kind);
    });
    assert.deepEqual(markers,['mainTree']);
  }
  assert.deepEqual(notes,before);
});

test('跳过损坏的驻留点，禁止补零、重复节点、缺少来源或假装已实测', () => {
  for (const edit of [p=>delete p.position.y,p=>p.position.x=NaN,p=>p.source='inferred',p=>delete p.confidence]) {
    const copy = structuredClone(tactical);
    const route = Object.values(copy.maps).flatMap(m=>m.bossStays)[0];
    edit(route);
    assert.throws(()=>validateLayer(copy,'boss-tactical-points.json'));
  }
  const copy = structuredClone(tactical);
  const route = Object.values(copy.maps).flatMap(m=>m.bossStays)[0];
  Object.values(copy.maps)[0].bossStays.push(route);
  assert.throws(()=>validateLayer(copy,'boss-tactical-points.json'),/重复/);
});

test('严格按地图 ID 装配，森林出生与战利品目标不产生驻留点', () => {
  const maps = require('../data/maps-dump.json').maps.map(({detail:{id,key}})=>({detail:{id,key}}));
  const woods = maps.find(m=>m.detail.key==='woods').detail;
  const variant = {detail:{id:'variant',key:woods.key}};
  applyTacticalPoints([...maps,variant],path.join(__dirname,'../data'));
  assert.equal(variant.detail.eventPoints,undefined);
  assert.ok(woods.eventPoints.length);
  for (const key of ['bossStays','guardPosts']) assert.deepEqual(woods[key],[]);
  const spawn = [{BossName:'bossKojaniy',BossZone:'ZoneWoodCutter'}];
  const way = { zone:'ZoneWoodCutter',path:'ZoneWoodCutter/Patrol',active:true,component:'PatrolWay',points:[{}] };
  assert.equal(classifyWay(way,spawn),null);
  assert.equal(classifyWay({...way,path:'ZoneWoodCutter/KojaniyTargetLoot'},spawn),null);
});

test('具名路线仍须同区同角色，警报、禁用、无护卫配置不得混入', () => {
  const way = { zone:'ZoneCenterBot',path:'ZoneCenterBot/Boss_Killa_way',active:true,tag:'BossWay1',
    component:'PatrolWayWithName',points:[{}] };
  const spawn = [{BossName:'bossKilla',BossZone:way.zone}];
  assert.equal(classifyWay(way,spawn).bossId,'bossKilla');
  assert.equal(classifyWay(way,[]),null);
  assert.equal(classifyWay({...way,active:false},spawn),null);
  assert.equal(classifyWay({...way,path:'ZoneCenterBot/Patrol_Killa_alarm1'},spawn),null);
  const shared = {zone:'ZoneTagilla',path:'ZoneTagilla/Patrol',active:true,component:'PatrolWay',points:[{},{}]};
  assert.equal(classifyWay(shared,[{BossName:'bossTagilla',BossZone:shared.zone}]),null);
  const scout = {...way,zone:'ZoneBarrack',path:'ZoneBarrack/PatrolScout_1.1',tag:'Scout'};
  const gluhar = {BossName:'bossGluhar',BossZone:scout.zone};
  assert.equal(classifyWay(scout,[gluhar]),null);
  assert.equal(classifyWay(scout,[{...gluhar,Supports:[{BossEscortType:'followerGluharScout'}]}]).confidence,'medium');
});

test('气泡展示角色、区域、实取坐标和使用限制，转义地名', async () => {
  const {addTacticalMarkers,tacticalCard} = await import('../renderer/common/tactical-overlay.js');
  const {detail} = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='reserve');
  const entry = {...detail,...tactical.maps[detail.id],...events.maps[detail.id],name:'<储备站>'};
  const markers = [];
  addTacticalMarkers(entry,(group,x,z,y,label,extra)=>markers.push({group,x,z,y,label,...extra}),true);
  for (const m of markers) {
    const html = tacticalCard(m,s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;'));
    assert.doesNotMatch(html,/<储备站>/);
    assert.match(html,/&lt;储备站&gt;/);
    for (const k of ['x','y','z']) assert.ok(html.includes(k+' '+m[k].toFixed(2)));
    if (m.group==='fieldHoliday') assert.match(html,/活动|装饰树/);
    else {
      assert.match(html,/Glukhar|格鲁哈|格鲁/);
      assert.match(html,/尚未核实|顺序/);
    }
  }
});
