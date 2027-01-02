const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { audit } = require('../scripts/audit-door-anchors');
const { tasksForMode, optionalObjective } = require('../renderer/common/quest-filter');
const { questItemDependencies } = require('../renderer/common/quest-item-dependencies.mjs');
const { orderGuideSpots } = require('../renderer/common/quest-guide-points');
const { planRoute } = require('../renderer/common/route-planner');

const { dump } = audit();
orderGuideSpots(dump.tasks, require('../data/task-guides.json').guides);
const maps = new Map(require('../src/maps-data').get().maps.map(m => [m.detail.id, m.detail]));
const start = { x:0, z:0 };
const source = fs.readFileSync(require.resolve('../renderer/map'), 'utf8');
function section(from, until) {
  const a = source.indexOf('function ' + from + '('), b = source.indexOf('function ' + until + '(', a);
  assert.ok(a >= 0 && b > a, from);
  return source.slice(a, b);
}

// 与快捷键和任务详情共用生产代码。预期点直接从原目标穷举，不能用规划器的去重键生成。
function fixture() {
  const quest = { checked:new Set(), hiddenObjectives:new Set(), pausedObjectives:new Set(),
    completedObjectives:new Set(), ui:{}, carried:new Set(), pickRoute:members=>members };
  const ctx = vm.createContext({
    ...require('../renderer/common/quest-filter'), ...require('../renderer/common/quest-members'),
    ...require('../renderer/common/quest-carry-view'), ...require('../renderer/common/quest-item-dependencies.mjs'),
    ...require('../renderer/common/route-planner-contract'), ...require('../renderer/common/fieldfix-contract'),
    ...require('../renderer/common/route-entrance'), ...require('../renderer/common/atlas-offset'),
    ...require('../renderer/common/radar-navigation'), ...require('../renderer/common/customs-camera-route'),
    quest, state:{ cfg:{} }, view:{ setQuestFocus(){} }, questLine:{ done:new Set() },
    routeActive:true, selectedQuestTarget:null, quickStops:[], routeStopDecisions:new Map(), skippedRouteTasks:new Set(),
    memberColorValue:()=>null, SELF_MEMBER_COLOR:'#fff', sortPeers:p=>p, peerNameOf:id=>id, effectiveMemberColor:()=>'',
    currentMapId:()=>ctx.state.detail.id, spawnGuide:()=>[], renderTaskRoute(){}, highlightQuestTarget(){}, syncQuestLocationButtons(){},
  });
  vm.runInContext(section('questSuppressedObjectives','updateTravelStatus') +
    section('questMembers','toggleTaskRoute') + section('routePoint','startTaskRoute') +
    section('handleRouteStop','completeRouteObjective').replace(/async\s*$/, '') +
    section('questLocationKey','syncQuestLocationButtons') + section('advanceQuestLocation','clearQuestLocation'), ctx);
  return ctx;
}

test('联机成员先于任务库到达，能恢复勾选与暂停状态，建索引后再计算前置限制', () => {
  const ctx = fixture();
  ctx.state.room = {self:{id:'me'},peers:[]};
  ctx.quest.hiddenObjectives.add('hidden');
  ctx.quest.pausedObjectives.add('paused');
  const hidden = () => [...ctx.questMembers()[0].options.hiddenObjectives];
  assert.deepEqual(hidden(), ['hidden','paused']);
  ctx.quest.tasksById = new Map([['q',{id:'q'}]]);
  ctx.blockedQuestObjectives = tasks => [...tasks].map(t => 'blocked-' + t.id);
  assert.deepEqual(hidden(), ['hidden','paused','blocked-q']);
});

function locations(task) {
  return task.objectives.flatMap((o,index) => ['zones','spots'].flatMap(key =>
    (o[key] || []).map(point => ({ o, index, point, spawn:key === 'spots' }))));
}

function variants() {
  const seen = new Map();
  for (const mode of ['regular','pve','pvps']) for (const faction of ['USEC','BEAR']) {
    for (const gameEdition of ['白边','黑边']) {
      for (const task of tasksForMode(dump.tasks,mode,{ gameEdition, pveFaction:faction, pvpFaction:faction })) {
        const key = task.id + JSON.stringify(task.objectives.map(o => o.id));
        if (!seen.has(key)) seen.set(key,task);
      }
    }
  }
  assert.equal(new Set([...seen.values()].map(t=>t.id)).size, dump.tasks.length);
  return [...seen.values()];
}

function setup(ctx, task, mapId, all) {
  const q = ctx.quest;
  ctx.state.detail = maps.get(mapId);
  assert.ok(ctx.state.detail, task.name + ' ' + mapId);
  ctx.state.room = null;
  ctx.routeStopDecisions.clear();
  ctx.skippedRouteTasks.clear();
  ctx.selectedQuestTarget = null;
  q.dump = { tasks:[task] };
  q.tasksById = new Map([[task.id,task]]);
  q.checked = new Set([task.id]);
  q.completedObjectives.clear();
  q.ui = { showKill:true, showOptional:true };
  q.carried.clear();
  for (const {point} of all) {
    const door = point.entrancePoint;
    if (door?.source !== 'auto-lock') continue;
    for (const id of [door.keyId, ...(door.requiredKeys || []).flat()]) q.carried.add('k:' + id);
  }
}

function verify(ctx, expected, scenario) {
  const mapId = ctx.state.detail.id;
  const tasks = ctx.remainingRouteTaskPoints(mapId);
  const result = planRoute({ start, tasks, mapId }).tasks;
  const key = (id, p, spawn) => JSON.stringify([id,p.x,p.z,spawn]);
  assert.deepEqual(result.map(s=>key(s.objectiveId, s.original || s, s.isSpawn)).sort(),
    expected.map(({o,point,spawn})=>key(o.id,point,spawn)).sort(), ctx.quest.dump.tasks[0].name + ' · ' + scenario);
  return result;
}

test('全库逐图核对本人、临时定位、队友、锁门和前置，完成目标或排查单点不影响其他站', t => {
  const ctx = fixture(), q = ctx.quest;
  const tasks = variants();
  let multi = 0, positions = 0;
  for (const task of tasks) {
    const rows = locations(task);
    const byMap = Map.groupBy(rows, r=>r.point.map);
    if (!rows.length) byMap.set(maps.keys().next().value, []);
    for (const [mapId, all] of byMap) {
      setup(ctx, task, mapId, all);
      const deps = questItemDependencies(task);
      verify(ctx, all.filter(r=>!deps.has(r.o.id)), '前置未完成');
      for (const pickups of deps.values()) for (const p of pickups) q.completedObjectives.add(p.id);
      // 本图也可能正是取件的地图，只标记异图的前置。
      for (const {o} of all) q.completedObjectives.delete(o.id);
      const checked = verify(ctx, all, '已接');
      if (!all.length) continue;
      positions += all.length;
      if (all.length > 1) multi++;
      if (all.some(r=>r.point.entrancePoint?.source === 'auto-lock')) {
        const saved = q.carried;
        q.carried = new Set();
        verify(ctx, all.filter(r=>r.point.entrancePoint?.source !== 'auto-lock'), '缺钥匙');
        q.carried = saved;
      }
      q.checked.clear();
      ctx.state.room = { self:{id:'a'}, peers:[{id:'b'}], quests:{b:[task.id]} };
      assert.ok(verify(ctx, all, '队友').every(p=>p.peerOnly));
      ctx.state.room = null;
      for (const {index,point} of all) {
        ctx.selectedQuestTarget = { taskId:task.id, mapId, index, point:{...point} };
        verify(ctx, all, '临时定位');
      }
      const target = ctx.selectedQuestTarget;
      const focus = task.objectives[target.index].id;
      ctx.quickStops = verify(ctx, all, '恢复');
      q.completedObjectives.add(focus);
      const rest = all.filter(r=>r.o.id !== focus);
      assert.equal(ctx.advanceQuestLocation(), rest.length > 0, task.name);
      verify(ctx, rest, '完成目标');
      q.completedObjectives.delete(focus);
      ctx.selectedQuestTarget = null;
      q.checked.add(task.id);
      ctx.handleRouteStop(checked[0], 'inspect');
      const remaining = ctx.remainingRouteTaskPoints(mapId);
      assert.deepEqual(Array.from(remaining,p=>p.spawnKey).sort(), checked.slice(1).map(p=>p.spawnKey).sort(), task.name);
      ctx.handleRouteStop(checked[0], 'task');
      verify(ctx, [], '跳过整项');
    }
  }
  t.diagnostic(`${dump.tasks.length} 项任务，${tasks.length} 种目标组合，${multi} 组同图多点，逐点定位 ${positions} 次`);
});

test('关闭击杀区时只为手动定位的击杀目标补齐本图区域，不打开其他任务或其他地图', () => {
  const ctx = fixture();
  let tested = 0;
  for (const task of variants()) {
    const rows = locations(task);
    for (const [mapId, all] of Map.groupBy(rows, r=>r.point.map)) {
      if (!all.some(r=>r.o.type === 'shoot')) continue;
      setup(ctx,task,mapId,all);
      ctx.quest.ui = { showKill:false, showOptional:false };
      const normal = all.filter(r=>!optionalObjective(r.o) && r.o.type !== 'shoot');
      verify(ctx,normal,'默认不去击杀区');
      for (const {o,index,point} of all.filter(r=>r.o.type === 'shoot' && !optionalObjective(r.o))) {
        ctx.selectedQuestTarget = { taskId:task.id, mapId, index, point };
        verify(ctx, [...normal,...all.filter(r=>r.o === o)], '手动定位击杀区');
        ctx.selectedQuestTarget = null;
        verify(ctx,normal,'清除定位');
        tested++;
      }
    }
  }
  assert.ok(tested > 0);
});

test('临时定位在还没选起点或旧路线暂时没有站点时也能接续同图另一个目标', () => {
  const task = dump.tasks.find(t=>t.name === '美味香肠');
  const all = locations(task), {index,point,o} = all[0], mapId = point.map;
  const ctx = fixture();
  setup(ctx,task,mapId,all);
  ctx.quest.checked.clear();
  ctx.selectedQuestTarget = { taskId:task.id, mapId, index, point };
  ctx.quest.completedObjectives.add(o.id);
  assert.ok(ctx.advanceQuestLocation());
  verify(ctx, all.filter(r=>r.o !== o), '新路线');
});

test('剧情按当前分支和地图逐点规划，排查可撤销，队友可单独筛选，行动候选不串成必经点', async t => {
  const { prepareStorylines } = require('../renderer/common/story-quests');
  const { stageMaps } = require('../renderer/common/story-stage-maps');
  const { mapQuestLocations } = require('../renderer/common/quest-locations');
  const { storylines } = prepareStorylines(structuredClone(require('../data/storylines.json')),
    structuredClone(require('../data/storylines-branches.json')),require('../data/story-point-fixes.json'));
  const ctx = fixture();
  const notices = [];
  Object.assign(ctx,{ quickBusy:false, quickUndo:null, quickId:0, directMarker:null,
    completionBlocker:require('../renderer/common/route-planner').completionBlocker, api:{routeNotice:msg=>notices.push(msg)} });
  ctx.quest.byMode = { pve:{} };
  ctx.quest.progressMode = 'pve';
  ctx.quest.dump = { tasks:[] };
  ctx.quest.tasksById = new Map();
  vm.runInContext(section('storyWorldPoints','applyPendingStoryPin') +
    source.slice(source.indexOf('async function routeCommand('),source.indexOf('let routeActive = false;')),ctx);
  const ids = new Set(), multiple = new Set(), points = new Set();
  for (const sl of storylines) for (const branch of [sl,...sl.variants || []]) for (const step of branch.steps) {
    ids.add(step.objId);
    const id = 'story:' + step.objId;
    for (const [map, group] of Map.groupBy(stageMaps(step).filter(p=>!p.mapOnly),p=>p.mapId)) {
      assert.ok(maps.has(map),step.title);
      ctx.view.detail = ctx.state.detail = maps.get(map);
      const options = {map, mine:new Map([[id,true],['escape:pmc',true],['item:sample',true]]),
        ownersText:()=>'', itemName:()=>'', loose:group.map(p=>({position:{x:p.worldX,z:p.worldZ},items:[{id:'sample'}]})),
        exits:()=>group.map(p=>({position:{x:p.worldX,z:p.worldZ}})),
        storyStage:()=>({sl,step,label:step.title,item:['item','key'].includes(step.kind),points:ctx.storyWorldPoints(group,step.title)})};
      // 顺路按成员单独筛选，需要全部剧情候选，不能依赖右侧只显示部分队友的任务层。
      ctx.quest.storyMarkers = mapQuestLocations(options).filter(row => row.kind === 'story');
      ctx.view.questItems = [];
      const route = () => planRoute({start, tasks:ctx.remainingRouteTaskPoints(map)}).tasks;
      const stops = route();
      assert.deepEqual(stops.map(s=>[s.x,s.z]).sort(),group.map(p=>[p.worldX,p.worldZ]).sort(),step.title);
      assert.ok(stops.every(s=>s.kind === 'story' && !s.objectiveId && !s.peerOnly));
      assert.equal(ctx.remainingRouteTaskPoints(map,true,true).length,stops.length);
      assert.equal(ctx.remainingRouteTaskPoints(map,true).length,0);
      assert.equal(ctx.remainingRouteTaskPoints('other').length,0);
      for (const s of stops) points.add(s.spawnKey);
      if (stops.length < 2) continue;
      multiple.add(id + map);
      ctx.quickStops = stops;
      await ctx.routeCommand('complete');
      assert.match(notices.at(-1),/剧情/);
      await ctx.routeCommand('inspect');
      assert.equal(route().length,stops.length - 1);
      await ctx.routeCommand('undo',ctx.quickId);
      assert.equal(route().length,stops.length);
      await ctx.routeCommand('inactive');
      assert.equal(route().length,0);
      ctx.skippedRouteTasks.clear();
      const peers = [{id:'b',plan:{map,locations:[id]}}];
      ctx.state.room = { self:{id:'a'}, peers, quests:{} };
      ctx.quest.storyMarkers = mapQuestLocations({...options, peers, mine:new Map()}).filter(row => row.kind === 'story');
      assert.equal(route().filter(p=>p.peerOnly).length,stops.length);
      ctx.quest.pickRoute = ms=>ms.filter(m=>m.id==='self');
      assert.equal(route().length,0);
      ctx.quest.pickRoute = ms=>ms;
      ctx.state.room = null;
    }
  }
  t.diagnostic(`${storylines.length} 条剧情，${ids.size} 个阶段，${multiple.size} 组同图多点，${points.size} 处定位`);
});
