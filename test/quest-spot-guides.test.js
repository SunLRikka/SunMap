'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { applyQuestsOverlay } = require('../src/quests-data');
const { orderGuideSpots } = require('../renderer/common/quest-guide-points');
const { applyTaskWikiData } = require('../renderer/common/task-wiki-data');
const { auditQuestSpots } = require('../tools/audit-quest-spots');
const { guides } = require('../data/task-guides.json');
const data = path.resolve(__dirname, '../data');
const raw = name => structuredClone(require('../data/quests-dump.json').tasks.find(t => t.name === name));
const src = fs.readFileSync(require.resolve('../renderer/map.js'), 'utf8');
const part = (a,b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));

function route(task) {
  const dump = { tasks:[task] };
  applyQuestsOverlay(dump, data);
  applyTaskWikiData(dump, require('../data/task-spawn-images.json'));
  orderGuideSpots(dump.tasks, guides);
  const spot = task.objectives.find(o => o.spots?.length).spots[0], map = spot.map;
  const ctx = { ...require('../renderer/common/nearby-spawn'), ...require('../renderer/common/quest-filter'),
    ...require('../renderer/common/fieldfix-contract'), ...require('../renderer/common/quest-members'),
    ...require('../renderer/common/route-planner-contract'), ...require('../renderer/common/atlas-offset'),
    state:{ cfg:{miniSpawnGuide:true}, questEpoch:2, detail:{id:map} }, view:{}, guideOf:id=>guides[id],
    currentMapId:()=>map, selectedQuestTarget:null, routeFloorKey:()=>0, questLine:{done:new Set()},
    quest:{dump, ui:{}, pickRoute:members=>members, progressMode:'pve', byMode:{pve:{}}},
    questMembers:()=>[{id:'self',options:{checked:new Set([task.id]),hiddenObjectives:new Set()}}],
    api:{routeNotice(text,id){ ctx.undoId = id; }} };
  vm.runInNewContext(part('let quickBusy =', 'function markerDestination(') +
    part('function handleRouteStop(', 'async function completeRouteObjective(') +
    part('function remainingRouteTaskPoints(', 'function toggleTaskRoute(') +
    part('function routePoint(', 'function startTaskRoute(') +
    'routeActive=true; function renderTaskRoute(){ quickStops=remainingRouteTaskPoints(currentMapId()); }' +
    'this.stops=()=>remainingRouteTaskPoints(currentMapId()).filter(p=>p.isSpawn);' +
    'this.next=p=>{ quickStops=[p]; }; this.decisions=routeStopDecisions;',ctx);
  return ctx;
}

test('钱包的总览不占刷点，数据重排后地板、桌面、桌下和电视仍按坐标对应编号', () => {
  const task = raw('私人俱乐部');
  const spots = task.objectives.find(o=>o.spots?.length).spots;
  spots.push(spots.shift());
  const ctx = route(task), stops = ctx.stops();
  const html = guides[task.id].guideHtml;
  const shots = [...html.matchAll(/刷新点#\d+[^<]+<\/p><p><img data-shot="([\w-]+)"/g)].map(m=>m[1]);
  assert.equal(shots.length,4);
  assert.deepEqual(Array.from(stops,p=>[p.x,p.y,p.z]),
    [[44.59,4.44,-58.4],[46.58,5.28,-57.78],[46.78,4.46,-58.13],[50.02,5.24,-57.85]]);
  const radar = ctx.createRadarGuide();
  for (const [i,stop] of stops.entries()) {
    radar.update({position:stop, detail:ctx.state.detail, points:stops, next:stop});
    assert.ok(radar.selectPoint(stop.spawnKey));
    assert.equal(radar.preview(2).src,'app://data/task-shots/'+shots[i]+'.webp');
    assert.ok(radar.preview(2).label.endsWith('点位'+(i+1)));
  }
});

test('工欲善其事四处刷点，移动和路线重排不换图，手动切点后也不抢回', () => {
  const ctx = route(raw('工欲善其事'));
  const stops = ctx.stops();
  assert.equal(stops.length,4);
  const radar = ctx.createRadarGuide();
  const move = (position, points=stops) => {
    radar.update({position, detail:ctx.state.detail, points, next:position});
    return radar.preview(2);
  };
  const first = move(stops[0]);
  assert.equal(first.spawnKey,stops[0].spawnKey);
  assert.ok(first.src);
  for (const spot of stops) {
    const page = move(spot,[...stops].reverse());
    assert.deepEqual([page.spawnKey,page.src,page.index],[first.spawnKey,first.src,first.index]);
    assert.equal(page.meters,Math.round(Math.hypot(first.x-spot.x,first.z-spot.z)));
  }
  radar.nextPoint();
  const picked = radar.preview(2);
  assert.notEqual(picked.spawnKey,first.spawnKey);
  const held = move(stops[0]);
  assert.deepEqual([held.spawnKey,held.src,held.index],[picked.spawnKey,picked.src,picked.index]);
  assert.equal(radar.selectPoint('removed'),false);
  assert.equal(move(stops[0],stops.filter(p=>p.spawnKey!==picked.spawnKey)).spawnKey,first.spawnKey);
  assert.equal(move({x:0,y:0,z:0}),null);
  assert.equal(move(stops[3]).spawnKey,stops[3].spawnKey);
});

test('多点拾取拒绝跨地图、跨高度、不同物品或冲突标记，不能退回按序号猜图', () => {
  for (const change of [(o,p)=>p.map='other',(o,p)=>p.y+=0.01,(o)=>o.item='other',(o,p)=>p.markerId='other']) {
    const task = raw('私人俱乐部'), o = task.objectives.find(o=>o.spots?.length), point = o.spots[1];
    change(o,point);
    applyQuestsOverlay({tasks:[task]},data);
    assert.ok(!point.imageUrls);
  }
  const task = raw('挖矿'), o = task.objectives.find(o=>o.spots?.length);
  o.spots[0].y += 0.1;
  assert.equal(route(task).stops().filter(p=>!p.images.length).length,1);
});

test('同坐标不同标记独立排查和撤销，旧版跳过键仍生效，普通坐标的键不变', async () => {
  const ctx = route(raw('城市的解药'));
  const stops = ctx.stops(), [first,a,,,b] = stops;
  assert.equal(stops.length,10);
  assert.deepEqual([a.x,a.y,a.z],[b.x,b.y,b.z]);
  assert.notEqual(a.spawnKey,b.spawnKey);
  assert.notEqual(a.imageUrl,b.imageUrl);
  const task = ctx.quest.dump.tasks[0];
  const index = task.objectives.findIndex(o=>o.id===a.objectiveId);
  const point = task.objectives[index].spots.find(p=>p.x===a.x && p.z===a.z && p.markerId);
  ctx.selectedQuestTarget = { mapId:a.mapId, taskId:a.taskId, index,
    point:{x:point.x, y:point.y, z:point.z, markerId:point.markerId} };
  assert.equal(ctx.remainingRouteTaskPoints(a.mapId).filter(p=>p.objectiveId===a.objectiveId).length,10,
    '恢复已定位的同坐标刷点时，不能额外生成没有标记编号的站点');
  const oldKey = p=>ctx.taskSpawnKey(p.mapId,p.taskId,p.objectiveId,p);
  assert.equal(first.spawnKey,oldKey(first));
  ctx.next(a);
  await ctx.routeCommand('inspect');
  assert.ok(!ctx.stops().some(p=>p.spawnKey===a.spawnKey));
  assert.ok(ctx.stops().some(p=>p.spawnKey===b.spawnKey));
  const saved = require('../src/raid-resume').sanitizeRouteResume({ map:a.mapId, decisions:[...ctx.decisions] },a.mapId);
  assert.deepEqual(saved.decisions,[[a.spawnKey,'skip']], '重开后仍能区分同坐标的两张照片');
  await ctx.routeCommand('undo',ctx.undoId);
  assert.equal(ctx.stops().length,10);
  ctx.decisions.set(oldKey(a),'skip');
  assert.equal(ctx.stops().length,8);
});

test('全库核对攻略照片与雷达，单目标错链按标题和照片交叉确认，缺图不跨图补齐', () => {
  const { rows, all } = auditQuestSpots();
  assert.equal(all.differs,0);
  assert.ok(all.covered>=311);
  assert.deepEqual([...new Set(rows.filter(r=>!r.ids.length).map(r=>r.name))].sort(),['平易近人','维他命'].sort());
  for (const r of rows) for (const id of r.ids) assert.ok(fs.existsSync(path.join(data,'task-shots',id+'.webp')),r.name);
  const files = rows.filter(r=>r.name==='多鱼之漏');
  assert.equal(files.length,3);
  for(const r of files) assert.deepEqual(r.card,r.ids);
});

test('白鲸餐厅按攻略标记给出每个点的短位置，不把相邻酒吧写到厨房', () => {
  const stops = route(raw('好吃到上瘾')).stops();
  assert.match(stops[1].locationHint,/酒吧/);
  assert.match(stops[2].locationHint,/三楼厨房里，四个水槽右边的橱柜内/);
  assert.ok(!stops[2].locationHint.includes('酒吧'));
});
