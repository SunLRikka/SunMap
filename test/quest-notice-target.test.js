'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const targets = import('../renderer/common/quest-notice-target.js');
const task = require('../data/quests-dump.json').tasks.find(t => t.name.endsWith('省吃俭用'));
const [food, water, otherFood, otherWater] = task.objectives;
const zone = water.zones[0];
const notice = { ...zone, title:task.name, mapId:zone.map, mode:'pve', kind:'objective' };
const point = { ...zone, mapId:zone.map, taskId:task.id, objectiveId:water.id };

function fixture() {
  return { tasks:[task], progress:{ checked:new Set([task.id]), done:new Set(), completedObjectives:new Set([food.id]),
    pausedObjectives:new Set(), hiddenObjectives:new Set(), objectiveSubmittedCounts:new Map() }, floor: p => p.floor || 1, points:()=>[point] };
}

test('地堡同地点的水与口粮不能凭标题猜，剩下唯一目标时才允许确认', async () => {
  const { noticeTarget } = await targets;
  const f = fixture();
  assert.equal(noticeTarget(notice, f), point);
  f.progress.completedObjectives.clear();
  assert.equal(noticeTarget(notice, f), null);
  f.progress.pausedObjectives.add(food.id);
  assert.equal(noticeTarget(notice, f), null, '暂停同地另一项不能消除标题歧义');
  f.progress.completedObjectives.add(food.id);
  assert.equal(noticeTarget({ ...notice, kind:'requirements' }, f), null);
  f.progress.completedObjectives.add(otherFood.id);
  f.progress.completedObjectives.add(otherWater.id);
  assert.equal(noticeTarget({ ...notice, kind:'requirements' }, f), point);
  f.progress.completedObjectives.add(water.id);
  assert.equal(noticeTarget(notice, f), null);
});

test('邪教的到点通知只确认找到线人，幸存撤离仍需独立完成', async () => {
  const { noticeTarget } = await targets;
  const cult = require('../data/quests-dump.json').tasks.find(t => t.name === '邪教');
  const visit = cult.objectives.find(o => o.type === 'visit');
  const zone = visit.zones[0];
  const marker = { ...zone, taskId:cult.id, objectiveId:visit.id, mapId:zone.map };
  const n = { ...marker, kind:'objective', title:cult.name };
  const f = { ...fixture(), tasks:[cult], points:()=>[marker] };
  f.progress.checked = new Set([cult.id]);
  f.progress.completedObjectives.clear();
  assert.equal(noticeTarget(n, f), marker);
  assert.equal(noticeTarget({...n,kind:'requirements'}, f), null);
  assert.equal(noticeTarget({...n,x:n.x+11}, f), null);
  f.progress.completedObjectives.add(visit.id);
  assert.equal(noticeTarget(n, f), null);
});

test('同任务悬而未决的无坐标击杀也可能触发黄字，不能借脚下访问点代勾', async () => {
  const { noticeTarget } = await targets;
  const f = fixture();
  const shoot = { id:'generic',type:'shoot',count:1 };
  f.tasks = [{...task, objectives:[water,shoot]}];
  assert.equal(noticeTarget(notice,f),null);
  shoot.maps = ['other-map'];
  assert.equal(noticeTarget(notice,f),point);
});

test('不接受相似标题、不可参与、计数、队友、错图、错层和超过十米的目标', async () => {
  const { noticeTarget } = await targets;
  for (const changes of [{title:task.name.slice(1)}, {kind:'started'}, {floor:2}, {y:zone.y+6}, {x:zone.x+10.1}, {mapId:'other'}])
    assert.equal(noticeTarget({...notice,...changes}, fixture()), null);
  assert.equal(noticeTarget({...notice,x:zone.x+10}, fixture()), point);
  for (const field of ['pausedObjectives','hiddenObjectives','checked','done']) {
    const f = fixture();
    if (field === 'checked') f.progress.checked.clear();
    else f.progress[field].add(field === 'done' ? task.id : water.id);
    assert.equal(noticeTarget(notice, f), null, field);
  }
  for (const patch of [{count:2},{optional:true},{type:'shoot'}])
    assert.equal(noticeTarget(notice, {...fixture(),tasks:[{ ...task, objectives:[{ ...water, ...patch }] }]}), null);
  for (const choices of [[], [{...point,peerOnly:true}], [{...point,mapId:'other'}], [{...point,x:zone.x+11}]])
    assert.equal(noticeTarget(notice, {...fixture(),points:()=>choices}), null);
  const f = fixture();
  f.tasks.push({...task,id:'duplicate'});
  f.progress.checked.add('duplicate');
  assert.equal(noticeTarget(notice, f), null);
});

test('截图与手动 F8 共用完成和撤销，旧档、旧定位、重复和撤销后的通知均不会连勾', async () => {
  const src = fs.readFileSync(path.resolve(__dirname,'../renderer/map.js'),'utf8');
  const cut = (a,b) => src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
  const f = fixture(), p = f.progress, calls = [];
  const state = {questEpoch:1,raidRole:'pmc'};
  const ctx = vm.createContext({
    ...await targets, ...await import('../renderer/common/route-planner.js'),
    ...await import('../renderer/common/quest-progress.js'), ...await import('../renderer/common/nearby-spawn.js'),
    state, quest:{progressMode:'pve', byMode:{pve:p}, ui:{}, dump:{tasks:f.tasks}, tasksById:new Map([[task.id,task]])},
    view:{player:zone}, routeFloorKey:()=>1, currentMapId:()=>zone.map, lastPosAt:Date.now(),
    remainingRouteTaskPoints:()=>[point], blockPrestigeTask:()=>false, renderTaskRoute(){},
    api:{routeNotice:(...args)=>calls.push(args)}, point,
    setQuestItemSubmitted(_id,oid,value){ if (value) p.completedObjectives.add(oid); else p.completedObjectives.delete(oid); },
  });
  vm.runInContext(cut('let quickBusy','let routeStart = null;') + 'routeActive = true; quickStops = [point];',ctx);
  const apply = patch=>ctx.applyQuestNotice({...notice,at:ctx.lastPosAt,...patch});
  await apply();
  ctx.quest.ui.noticeCompletion = true;
  for (const patch of [{mode:'regular'},{x:10},{mapId:'other'},{at:ctx.lastPosAt-1}]) await apply(patch);
  ctx.lastPosAt = Date.now()-6000;
  await apply();
  ctx.lastPosAt = Date.now();
  state.raidRole = 'scav';
  await apply();
  state.raidRole = 'pmc';
  state.lastQuestActionAt = ctx.lastPosAt;
  await apply();
  assert.equal(calls.length,0);
  state.lastQuestActionAt = 0;
  await apply();
  assert.equal(p.completedObjectives.has(water.id),true);
  assert.match(calls[0][0], /截图识别/);
  await ctx.routeCommand('complete');
  assert.match(calls[1][0], /截图已确认/);
  await ctx.routeCommand('undo',calls[0][1]);
  assert.equal(p.completedObjectives.has(water.id),false);
  ctx.lastPosAt = state.lastQuestActionAt + 1;
  await apply();
  assert.equal(calls.length,3);
  assert.equal(p.completedObjectives.has(water.id),false);
});
