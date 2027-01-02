const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const { MAP_HOTKEY_DEFAULTS, migrateMapHotkeys, isHotkeyEnabled, mergeHotkeyEnabled } = require('../src/hotkey-enabled');

test('F8 在 30 米边界内核对高度与楼层，无有效位置不提交', async () => {
  const { completionBlocker } = await import('../renderer/common/route-planner.js');
  const floor = p => p.floor;
  const player = {x:0,y:1,z:0,floor:1};
  const check = point => completionBlocker(point, player, floor);
  assert.equal(check({x:30,z:0,y:2,floor:1}), '');
  assert.match(check({x:30,z:1}), /靠近/);
  assert.match(check({x:0,z:1,y:9}), /楼层/);
  assert.match(check({x:1,z:1,y:4,floor:2}), /楼层/);
  assert.match(check({x:NaN,z:1}), /不明/);
});

test('路线热键分别响应自定义改绑并持久保留各自开关', () => {
  const source = read('main.js');
  const settings = { routeToggleHotkey:'Alt+J', routeCompleteHotkey:'Alt+K' };
  const actions = {}, sent = [];
  const context = { settings, MAP_HOTKEY_DEFAULTS, broadcast() {},
    mainWin: { isDestroyed: () => false, webContents: { send: (...args) => sent.push(args) } },
    applyHotkey(name, input, fallback, callback) { actions[input || fallback] = callback; } };
  vm.runInNewContext(source.slice(source.indexOf('function applyRouteHotkeys'), source.indexOf('let routeNoticeWin')) +
    'applyRouteHotkeys()', context);
  actions['Alt+J']();
  actions['Alt+K']();
  actions.F9();
  actions['Shift+F8']();
  actions.F10();
  assert.deepEqual(sent, ['toggle','complete','exit-only','inspect','inactive'].map(c=>['route:command',c]));
  assert.deepEqual(mergeHotkeyEnabled({ routeToggleHotkey:false }, { routeCompleteHotkey:true }),
    { routeToggleHotkey:false, routeCompleteHotkey:true });
});

test('完成和撤销经进度队列只改当前目标，恢复部分数量，过期令牌无效', async () => {
  const src = read('renderer/map.js');
  const { saveObjectiveCount, objectiveCount } = await import('../renderer/common/quest-progress.js');
  const { quickObjective, completionBlocker, routeCompletionLabel } = await import('../renderer/common/route-planner.js');
  const progress = { completedObjectives: new Set(), objectiveSubmittedCounts: new Map([['o', 2]]) };
  const point = { taskId:'q', objectiveId:'o', mapId:'map', label:'任务点', x:0, z:0 };
  const notices = [];
  let revisions = 0;
  const context = vm.createContext({
    quest: { byMode:{pve:progress}, progressMode:'pve', ...progress, hiddenObjectives:new Set(),
      tasksById:new Map([['q', { objectives:[{id:'o', count:4}, {id:'other'}] }]]) },
    state: { questEpoch:1 }, questLine:{done:new Set()}, view:{player:null},
    api:{routeNotice:(message, id) => notices.push([message,id])}, currentMapId:()=>'map',
    createRadarGuide: (await import('../renderer/common/nearby-spawn.js')).createRadarGuide,
    document:{querySelectorAll:()=>[]}, saveObjectiveCount, objectiveCount, quickObjective, completionBlocker, routeCompletionLabel, routeFloorKey:()=>0,
    blockPrestigeTask:()=>false, refreshQuests() {}, saveQuestCfg() {}, renderTaskRoute(){ revisions++; },
    pendingQuestItemPickups:()=>[{id:'other'}], point,
  });
  vm.runInContext(src.slice(src.indexOf('let questItemSubmission'), src.indexOf('function questSuppressedObjectives')) +
    src.slice(src.indexOf('let quickBusy'), src.indexOf('let routeStart = null;')) +
    'routeActive = true; quickStops = [point];', context);
  for (const kind of ['search', 'door']) {
    vm.runInContext(`quickStops.unshift({carryKey:'key',kind:'${kind}'})`, context);
    await context.routeCommand('complete');
    assert.match(notices.pop()[0], kind === 'search' ? /找到钥匙/ : /门口/);
    assert.equal(progress.completedObjectives.size, 0);
    vm.runInContext('quickStops.shift()', context);
  }
  await context.routeCommand('complete');
  assert.match(notices.pop()[0], /定位/);
  context.view.player = {x:350, z:0};
  await context.routeCommand('complete');
  assert.match(notices.pop()[0], /350 米/);
  assert.equal(progress.completedObjectives.size, 0);
  context.view.player = {x:4, z:0};
  await context.routeCommand('complete');
  assert.deepEqual([...progress.completedObjectives], ['o']);
  assert.equal(progress.objectiveSubmittedCounts.size, 0);
  await context.routeCommand('undo', -1);
  assert.equal(progress.completedObjectives.size, 1);
  await context.routeCommand('undo', notices[0][1]);
  assert.equal(progress.completedObjectives.size, 0);
  assert.equal(progress.objectiveSubmittedCounts.get('o'), 2);
  assert.equal(revisions, 2);
});

test('未开顺路时 F8 只完成本人最近的已接目标，稳定信号五站同步消失并可撤销', async () => {
  const src = read('renderer/map.js');
  const cut = (start,end) => src.slice(src.indexOf(start), src.indexOf(end,src.indexOf(start)));
  const task = require('../data/quests-dump.json').tasks.find(t => t.name === '稳定信号');
  const [obj] = task.objectives;
  const player = obj.zones.at(-1), map = player.map;
  const progress = { checked:new Set([task.id]), completedObjectives:new Set(), objectiveSubmittedCounts:new Map() };
  const notices = [];
  const ctx = vm.createContext({
    ...await import('../renderer/common/quest-progress.js'),
    ...await import('../renderer/common/quest-filter.js'),
    ...await import('../renderer/common/quest-locations.js'),
    hideoutMode:()=> 'pve',
    ...await import('../renderer/common/quest-members.js'),
    ...await import('../renderer/common/quest-item-dependencies.mjs'),
    ...await import('../renderer/common/fieldfix-contract.js'),
    ...await import('../renderer/common/route-planner.js'),
    ...await import('../renderer/common/atlas-offset.js'),
    ...await import('../renderer/common/route-planner-contract.js'),
    ...await import('../renderer/common/nearby-spawn.js'),
    quest:{byMode:{pve:progress}, progressMode:'pve', ...progress, hiddenObjectives:new Set(),
      dump:{ tasks:[task] }, ui:{}, tasksById:new Map([[task.id,task]]), tradersById:new Map(),
      pickRoute(){ throw Error('不应读取上次路线成员'); }},
    state:{ questEpoch:3, cfg:{}, detail:{id:map} }, questLine:{done:new Set()},
    selectedQuestTarget:{taskId:task.id,index:0,mapId:map,point:player},
    clearQuestLocation(){ ctx.selectedQuestTarget = null; },
    view:{player:null, setQuests(items){ this.items = items; }},
    currentMapId:()=>map, routeFloorKey:()=>0, memberColorValue:()=>null, SELF_MEMBER_COLOR:'#ffffff', sortPeers:p=>p,
    document:{ querySelectorAll:()=>[] }, api:{routeNotice:(message,id)=>notices.push({message,id})},
    blockPrestigeTask:()=>false, saveQuestCfg(){}, refreshQuests(){ ctx.syncQuestLayer(); },
    scheduleDollTracking(){}, personalMapQuests:()=>[], questOwnersText:()=>'', renderTaskRoute(){}, syncQuestColorStrips(){},
  });
  vm.runInContext(cut('let questItemSubmission', 'function updateTravelStatus(') +
    cut('let quickBusy', 'function setTaskRouteVisible(') + cut('function routePoint(', 'function startTaskRoute(') +
    cut('function syncQuestLayer()', 'function syncQuestColorStrips('), ctx);
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items[0].zones.length,5);
  await ctx.routeCommand('complete');
  assert.match(notices.at(-1).message, /先截图定位/);
  assert.equal(progress.completedObjectives.size,0);
  ctx.view.player = player;
  await ctx.routeCommand('complete');
  assert.equal(notices.at(-1).message, '已完成 · 稳定信号');
  assert.deepEqual([...progress.completedObjectives], [obj.id]);
  assert.equal(ctx.selectedQuestTarget,null);
  assert.equal(ctx.view.items.length,0);
  assert.equal(vm.runInContext('routeActive',ctx),false);
  ctx.state.room = { quests:{friend:[task.id]}, peers:[{id:'friend', plan:{hidden:[]}}] };
  ctx.quest.pickPeers = {selection:()=>['self']};
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items.length,0);
  ctx.quest.pickPeers.selection = () => ['peer:friend'];
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items[0].mine,false);
  assert.equal(ctx.view.items[0].zones.length,5);
  ctx.state.room.peers[0].plan.hidden.push(obj.id);
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items.length,0);
  ctx.quest.pickPeers.selection = () => null;
  await ctx.routeCommand('undo', notices.at(-1).id);
  assert.equal(ctx.view.items[0].mine,true);
  assert.equal(ctx.view.items[0].zones.length,5);
});

async function hotkeyFixture(active, player, tasks, detail) {
  const source = read('renderer/map.js');
  const part = (a,b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
  const map = detail.id;
  const progress = { checked:new Set(tasks.map(t => t.id)), done:new Set(), completedObjectives:new Set(),
    pausedObjectives:new Set(), objectiveSubmittedCounts:new Map() };
  const quest = { ...progress, byMode:{pve:progress}, progressMode:'pve', hiddenObjectives:new Set(),
    tasksById:new Map(tasks.map(t => [t.id,t])), dump:{tasks}, ui:{showKill:false}, pickRoute:ms=>ms };
  const notices = [];
  const ctx = vm.createContext({
    ...await import('../renderer/common/quest-progress.js'), ...await import('../renderer/common/quest-filter.js'),
    ...await import('../renderer/common/quest-members.js'), ...await import('../renderer/common/quest-item-dependencies.mjs'),
    ...await import('../renderer/common/fieldfix-contract.js'), ...await import('../renderer/common/route-planner.js'),
    ...await import('../renderer/common/atlas-offset.js'), ...await import('../renderer/common/route-planner-contract.js'),
    ...await import('../renderer/common/nearby-spawn.js'), ...await import('../renderer/common/radar-navigation.js'),
    ...await import('../renderer/common/quest-notice-target.js'), ...await import('../renderer/common/customs-camera-route.js'),
    lastPosAt:Date.now(),
    state:{ questEpoch:1, detail, cfg:{} }, quest, view:{player}, selectedQuestTarget:null, active,
    $:key=>key === '#route-exit-only' ? {checked:false} : null,
    questLine:{done:new Set()}, currentMapId:()=>map, sortPeers:p=>p, memberColorValue:()=>null, SELF_MEMBER_COLOR:'#fff',
    api:{routeNotice:(message,id)=>notices.push({message,id})}, document:{querySelectorAll:()=>[]},
    blockPrestigeTask:()=>false, saveQuestCfg(){}, refreshQuests(){}, renderTaskRoute(){}, spawnGuide:()=>[],
  });
  vm.runInContext(part('let questItemSubmission', 'function updateTravelStatus(') +
    part('let quickBusy', 'function setTaskRouteVisible(') + part('function routePoint(', 'function startTaskRoute('), ctx);
  return { ctx, quest, notices };
}

test('从美味香肠的任一商店规划，四处都入线，临时定位不修改已接任务或快捷完成范围', async () => {
  const task = structuredClone(require('../data/quests-dump.json').tasks.find(t => t.name === '美味香肠'));
  const visits = task.objectives.filter(o => o.type === 'visit');
  const point = visits[1].zones[0], map = point.map;
  const start = { x: 0, z: 0 };
  const { ctx, quest } = await hotkeyFixture(true, start, [task], { id:map });
  quest.checked.clear();
  ctx.selectedQuestTarget = { taskId:task.id, mapId:map, index:1, point };
  const plan = () => ctx.planRoute({ start, tasks:ctx.remainingRouteTaskPoints(map) }).tasks;
  const ids = () => plan().map(p => p.objectiveId).sort();
  assert.equal(visits.length, 4);
  assert.deepEqual(ids(), [visits[1].id]);
  vm.runInContext('routeActive = active', ctx);
  assert.deepEqual(ids(), visits.map(o => o.id).sort());
  assert.equal(quest.checked.size, 0);
  assert.equal(ctx.remainingRouteTaskPoints(map, true, true).length, 0);
  assert.equal(ctx.remainingRouteTaskPoints('other').length, 0);
  ctx.selectedQuestTarget.preview = true;
  assert.deepEqual(ids(), []);
  ctx.selectedQuestTarget.preview = false;
  ctx.handleRouteStop(plan().find(p => p.objectiveId === visits[0].id), 'inspect');
  assert.deepEqual(ids(), visits.slice(1).map(o => o.id).sort());
  quest.completedObjectives.add(visits[1].id);
  quest.pausedObjectives.add(visits[2].id);
  assert.deepEqual(ids(), [visits[3].id]);
  quest.hiddenObjectives.add(visits[3].id);
  assert.deepEqual(ids(), []);
  quest.hiddenObjectives.clear();
  ctx.selectedQuestTarget = null;
  assert.deepEqual(ids(), []);
});

async function customsHotkeyFixture(active, player, action = 'inspect') {
  const dump = {tasks:structuredClone(require('../data/quests-dump.json').tasks.filter(t => ['猎人必修课', '收视灵药'].includes(t.name)))};
  require('../src/quests-data').applyQuestsOverlay(dump, require('node:path').resolve(__dirname,'../data'));
  const tasks = require('../src/quests-data').createQuestCatalog(dump.tasks).forMode('pve', {})
    .filter(t => ['猎人必修课', '收视灵药'].includes(t.name));
  const visit = tasks.find(t => t.name === '猎人必修课').objectives.find(o => o.text.includes('海关'));
  const camera = tasks.find(t => t.name === '收视灵药').objectives.find(o => o.text.includes('第三个'));
  const map = visit.zones[0].map;
  const detail = require('../data/maps-dump.json').maps.find(m => m.detail.id === map).detail;
  const { ctx, quest, notices } = await hotkeyFixture(active, player, tasks, detail);
  const stops = ctx.remainingRouteTaskPoints(map);
  const hunter = stops.find(p => p.objectiveId === visit.id);
  ctx.first = stops.find(p => p.objectiveId === camera.id);
  ctx.handleRouteStop(hunter, action);
  vm.runInContext('routeActive = active; quickStops = active ? [first] : [];', ctx);
  const hasVisit = (self, manual) => ctx.remainingRouteTaskPoints(map, self, manual).some(p => p.objectiveId === visit.id);
  const notify = () => ctx.applyQuestNotice({title:'收视灵药', kind:'objective', mode:'pve', mapId:map, at:ctx.lastPosAt, ...ctx.view.player});
  return { ctx, quest, notices, visit, hunter, hasVisit, notify };
}

test('街区软禁实测走廊与触发区被旧图层分开，手动 F8 只完成找到老赖，撤销不影响其他项', async () => {
  const task = require('../data/quests-dump.json').tasks.find(t => t.name === '软禁');
  const visit = task.objectives.find(o => o.text.includes('老赖'));
  const map = visit.zones[0].map;
  // 保留历史分界，后续底图修正也要能回归触发区跨分界的情形。
  const detail = { id:map, layers:[
    { svgLayer:'Second_Floor', extents:[{height:[4,6.5]}] },
    { svgLayer:'Third_Floor', extents:[{height:[6.5,12]}] },
  ] };
  for (const active of [true,false]) for (const player of [
    {x:-81.60,y:6.53,z:57.59}, {x:-80.68,y:6.54,z:59.40}, {x:-79.93,y:6.28,z:50.65},
  ]) {
    const { ctx, quest, notices } = await hotkeyFixture(active, player, [task], detail);
    const target = manual => ctx.remainingRouteTaskPoints(map,true,manual).find(p=>p.objectiveId===visit.id);
    const floor = p => ctx.routeFloorKey(detail,p);
    ctx.first = target(false);
    vm.runInContext('routeActive = active; quickStops = active ? [first] : [];', ctx);
    if (player.y > 6.5) {
      assert.match(ctx.completionBlocker(ctx.first,player,floor), /楼层/, '自动识别不能放宽');
      const peer = { pos:{ ...player, map, ts:ctx.lastPosAt } };
      assert.equal(ctx.atSharedObjective(target(true),player,ctx.lastPosAt,peer,floor), false);
    }
    await ctx.routeCommand('complete');
    assert.deepEqual([...quest.completedObjectives], [visit.id]);
    assert.match(notices.at(-1).message, /软禁.*第 2 项/);
    const undo = notices.at(-1).id;
    await ctx.routeCommand('complete');
    assert.deepEqual([...quest.completedObjectives], [visit.id], '重复确认不应代勾另一处或上交钥匙');
    await ctx.routeCommand('undo', undo);
    assert.equal(quest.completedObjectives.size, 0);
  }
  for (const patch of [{optional:true},{count:2}]) {
    const objective = { ...visit, ...patch };
    const { ctx,quest,notices } = await hotkeyFixture(false, {x:-81.6,y:6.53,z:57.59},
      [{ ...task, objectives:[objective] }], detail);
    quest.ui.showOptional = true;
    await ctx.routeCommand('complete');
    assert.equal(quest.completedObjectives.size, 0);
    assert.match(notices.at(-1).message, /楼层/);
  }
});

test('手动探索触发区的高度证据仅限近处小范围，同图异楼、邻层、偏移、队友目标仍拦截', async () => {
  const { completionBlocker } = await import('../renderer/common/route-planner.js');
  const zone = { x:0,y:5.98,z:0,bottom:4.98,top:6.98,outline:[[-1,-1],[-1,1],[1,1],[1,-1]] };
  const target = { x:0,y:zone.y,z:0,visitArea:zone }, player = { x:8,y:6.53,z:0 };
  const floor = p => p.y > 6.5 ? 3 : p.y < 4 ? 1 : 2;
  assert.equal(completionBlocker(target,player,floor), '');
  for (const pos of [{y:9.4}, {y:2.29}, {x:10.01}, {y:6.99}])
    assert.match(completionBlocker(target,{...player,...pos},floor), /楼层/);
  for (const patch of [{ peerOnly:true }, { original:zone }, { visitArea:null },
    {visitArea:{...zone,top:10}}, {visitArea:{...zone,floor:2}}, {visitArea:{...zone,top:undefined}}])
    assert.match(completionBlocker({...target,...patch},player,floor), /楼层/);
  assert.match(completionBlocker(target,player,p=>p.x>4?3:2), /楼层/);
});

test('海关楼梯间手动 F8 保留已排查的猎人必修课，顺路首站 219 米外的收视灵药不受影响', async () => {
  // 两次实测定位都在到访区内，刚好跨过二层 2.70 米分界。
  for (const active of [true, false]) for (const player of [
    {x:170.44, y:2.72, z:159.21}, {x:170.51, y:2.69, z:159.57},
  ]) {
    const { ctx, quest, notices, visit, hunter, hasVisit } = await customsHotkeyFixture(active, player);
    const floor = p => ctx.routeFloorKey(ctx.state.detail, p);
    assert.equal(floor(player) === floor(hunter), player.y < 2.7);
    assert.equal(Math.round(Math.hypot(player.x - ctx.first.x, player.z - ctx.first.z)), 219);
    assert.equal(hasVisit(false, false), false);
    assert.equal(hasVisit(true, false), false, '截图自动识别仍排除已排查点');
    assert.equal(hasVisit(true, true), true);
    await ctx.routeCommand('complete');
    assert.equal(notices.at(-1).message, '猎人必修课 · 第 2 项已完成 1/2');
    assert.deepEqual([...quest.completedObjectives], [visit.id]);
    assert.equal(hasVisit(true, true), false);
    await ctx.routeCommand('undo', notices.at(-1).id);
    assert.equal(quest.completedObjectives.size, 0);
    assert.equal(hasVisit(false, false), false, '撤销完成仍保留原排查记录');
  }
});

test('收视灵药按原机位编号提示安放进度，先 4 后 1，截图和撤销都保留分项语义', async () => {
  const { ctx, quest, notices } = await customsHotkeyFixture(true, {x:279.50, y:2.86, z:-51.50});
  const task = quest.tasksById.get(ctx.first.taskId);
  const [one,,,four] = task.objectives.filter(o => o.type === 'plantItem');
  const stop = obj => ctx.remainingRouteTaskPoints(ctx.currentMapId()).find(p => p.objectiveId === obj.id);
  ctx.first = stop(four);
  vm.runInContext('quickStops = [first]',ctx);
  await ctx.routeCommand('complete');
  assert.equal(notices.at(-1).message, '收视灵药 · 4 号机位已安放 1/4');
  assert.deepEqual([...quest.completedObjectives], [four.id]);
  ctx.view.player = {x:257.21, y:14.13, z:-75.98};
  await ctx.routeCommand('complete', null, stop(one));
  assert.equal(notices.at(-1).message, '截图识别 · 收视灵药 · 1 号机位已安放 2/4');
  assert.deepEqual([...quest.completedObjectives], [four.id, one.id]);
  await ctx.routeCommand('undo', notices.at(-1).id);
  assert.deepEqual([...quest.completedObjectives], [four.id]);
  const regular = require('../data/quests-dump.json').tasks.find(t => t.id === task.id);
  const done = new Set([four.id, regular.objectives.find(o => o.type === 'shoot').id]);
  assert.equal(ctx.routeCompletionLabel({...task, objectives:[...task.objectives].reverse()}, four, done),
    '收视灵药 · 4 号机位已安放 1/4');
});

test('收视灵药 F8 与截图按真实机位和高度匹配，复按不会勾选上下层或远处机位', async () => {
  for (const [camera, player] of [
    [4, {x:279.53,y:2.71,z:-51.53}], [1, {x:257.66,y:14.07,z:-76.10}],
    [2, {x:254.7,y:2.54,z:-75.2}], [3, {x:264.03,y:7.03,z:-38.9}],
  ]) for (const active of [true,false]) {
    const {ctx,quest,notices,notify} = await customsHotkeyFixture(active,player);
    const task = quest.tasksById.get(ctx.first.taskId);
    const obj = task.objectives.find(o=>o.zones.some(z=>z.camera === camera));
    const stop = ctx.remainingRouteTaskPoints(ctx.currentMapId()).find(p=>p.objectiveId === obj.id);
    assert.equal(stop.camera,camera);
    quest.ui.noticeCompletion = true;
    if (active) await ctx.routeCommand('complete');
    else await notify();
    assert.deepEqual([...quest.completedObjectives],[obj.id]);
    assert.equal(notices.at(-1).message,(active?'':'截图识别 · ')+'收视灵药 · '+camera+' 号机位已安放 1/4');
    // 模拟重排后选择下一站，并跳过自动识别后两秒的按键保护。
    vm.runInContext('quickUndo = null; quickStops = active ? remainingRouteTaskPoints(currentMapId()) : [];',ctx);
    await ctx.routeCommand('complete');
    assert.deepEqual([...quest.completedObjectives],[obj.id]);
  }
});

test('收视灵药同层路过和错层不报完成，地图偏移只改变导航位置', async () => {
  for (const player of [
    {x:271.86,y:7.29,z:-39.92}, {x:264.61,y:2.98,z:-35.21}, {x:267.98,y:3.01,z:-56.91},
    {x:260.11,y:7.48,z:-72.57}, {x:264.03,y:2.98,z:-38.9},
  ]) for (const active of [true,false]) {
    const {ctx,quest,notify} = await customsHotkeyFixture(active,player);
    quest.ui.noticeCompletion = true;
    await notify();
    await ctx.routeCommand('complete');
    assert.equal(quest.completedObjectives.size,0);
  }
  const {completionBlocker,quickObjective} = await import('../renderer/common/route-planner.js');
  const original = {x:278.25,y:2.71,z:-51.58};
  const shifted = {x:300,y:8,z:-50,camera:4,original,taskId:'t',objectiveId:'a'};
  const floor = () => null;
  assert.equal(completionBlocker(shifted,original,floor),'');
  assert.match(completionBlocker(shifted,{...original,y:7},floor),/楼层/);
  assert.match(completionBlocker(shifted,{...original,y:undefined},floor),/楼层/);
  assert.match(completionBlocker(shifted,shifted,floor),/靠近/);
  assert.equal(quickObjective([shifted,{...shifted,camera:3,objectiveId:'b'}],original,floor),null);
});

test('目标文案仅借摄像头描述地点不计为机位，单目标多刷新点沿用完成提示', async () => {
  const { routeCompletionLabel } = await import('../renderer/common/route-planner.js');
  const tasks = require('../data/quests-dump.json').tasks;
  const stash = tasks.find(t => t.name === '一报还一报');
  const single = tasks.find(t => t.name === '稳定信号');
  const label = task => routeCompletionLabel(task, task.objectives[0], new Set([task.objectives[0].id]));
  assert.equal(label(stash), '一报还一报 · 第 1 项已安放 1/3');
  assert.equal(label(single), '已完成 · 稳定信号');
});

test('海关楼上不能隔层完成，手动确认也不恢复跳过、暂停和本局不参与的目标', async () => {
  for (const active of [true, false]) {
    const upstairs = await customsHotkeyFixture(active, {x:173.38, y:4.37, z:159.61});
    await upstairs.ctx.routeCommand('complete');
    assert.equal(upstairs.quest.completedObjectives.size, 0);
    assert.match(upstairs.notices.at(-1).message, /猎人必修课.*楼层/);
    for (const reason of ['skip', 'pausedObjectives', 'hiddenObjectives']) {
      const { ctx, quest, visit, hasVisit, notices } = await customsHotkeyFixture(active,
        {x:170.51, y:2.69, z:159.57}, reason === 'skip' ? 'skip' : 'inspect');
      if (reason !== 'skip') quest[reason].add(visit.id);
      assert.equal(hasVisit(true, true), false, reason);
      await ctx.routeCommand('complete');
      assert.equal(quest.completedObjectives.size, 0);
      assert.match(notices.at(-1).message, /收视灵药.*靠近/);
    }
  }
});

test('顺路首站过远时，F8 只允许改选脚边 10 米内本人的目标', async () => {
  const { ctx, quest, hunter, visit, notices } = await customsHotkeyFixture(true, {x:0,y:0,z:0});
  ctx.view.player = {x:hunter.x - 10.1, y:hunter.y, z:hunter.z};
  await ctx.routeCommand('complete');
  assert.equal(quest.completedObjectives.size, 0);
  assert.match(notices.at(-1).message, /收视灵药.*靠近/);
  ctx.view.player.x = hunter.x - 10;
  await ctx.routeCommand('complete');
  assert.deepEqual([...quest.completedObjectives], [visit.id]);
});

test('跟随队长时新截图和 F8 独立核对本人附近目标，保留跟随且不改队友进度', async () => {
  for (const active of [true,false]) for (const screenshot of [true,false]) {
    const { ctx, quest, notices, notify } = await customsHotkeyFixture(active,{x:254.7,y:2.54,z:-75.2});
    const task = quest.tasksById.get(ctx.first.taskId);
    const target = task.objectives.find(o=>o.zones.some(z=>z.camera === 2));
    assert.notEqual(ctx.first.objectiveId,target.id);
    const route = { mapId:ctx.currentMapId(), points:[{},ctx.first] };
    ctx.state.leaderRoute = route;
    const peer = {id:'leader',plan:{hidden:[]},position:{...ctx.view.player,mapId:route.mapId,at:ctx.lastPosAt}};
    ctx.state.room = {status:'online',self:{id:'me'},peers:[peer],quests:{leader:[task.id]}};
    ctx.peerNameOf = id => id;
    ctx.effectiveMemberColor = () => '#fff';
    quest.peerSkipped = new Set();
    quest.pickRoute = () => { throw new Error('不应使用本机旧路线的成员筛选'); };
    if (screenshot) {
      await notify();
      assert.equal(quest.completedObjectives.size,0);
      quest.ui.noticeCompletion = true;
      await notify();
      assert.match(notices.at(-1).message,/截图识别/);
    } else await ctx.routeCommand('complete');
    assert.deepEqual([...quest.completedObjectives],[target.id]);
    assert.equal(quest.peerSkipped.size,0);
    await ctx.routeCommand('undo',notices.at(-1).id);
    assert.equal(quest.completedObjectives.size,0);
    quest.checked.delete(task.id);
    await ctx.routeCommand('complete');
    assert.match(notices.at(-1).message,/猎人必修课.*靠近/);
    assert.equal(quest.completedObjectives.size,0);
    assert.deepEqual(peer.plan.hidden,[]);
    assert.equal(quest.peerSkipped.size,0);
    assert.equal(ctx.state.leaderRoute,route);
  }
});

test('剧情 F8 只完成当前已接阶段，未开顺路和跟随队长时也能完成，撤销保留其他进度', async () => {
  const src = read('renderer/map.js');
  const point = {x:10,y:3,z:20};
  for (const mode of ['active','off','follow']) {
    const {ctx,quest,notices} = await hotkeyFixture(mode==='active', point, [], {id:'map'});
    const step = {kind:'item',objId:'stage'}, sl = {id:'line',name:'章节',steps:[step,{objId:'later'}]};
    const story = {data:{storylines:[sl]},progressMode:'pve',paused:new Set(),accepted:new Set([sl.id]),
      checked:new Set(['line:later']),choices:{}};
    const row = {kind:'story', id:'story:stage', mine:true, peers:[], label:'取回物品', stage:{sl,step,item:true},
      zones:[], spots:[point,{...point,x:50}]};
    const saves = [];
    Object.assign(ctx,{...await import('../renderer/common/story-quests.js'), ...await import('../renderer/common/story-progress.js'), story,
      saveStoryCfg(immediate){ assert.equal(immediate,true); saves.push([...story.checked]); },
      refreshStoryProgressView(){}});
    ctx.state.cfg.trackStoryQuests = true;
    ctx.view.detail = ctx.state.detail;
    ctx.quest.storyMarkers = [row];
    vm.runInContext(src.slice(src.indexOf('const storyKey ='),src.indexOf('function changeStoryParticipation(')) +
      'routeActive=active; quickStops=active ? remainingRouteTaskPoints(currentMapId()) : [];',ctx);
    if (mode === 'follow') ctx.state.leaderRoute = {mapId:'map',points:[{}, {x:100,z:99}]};
    ctx.view.player = {...point,y:20};
    await ctx.routeCommand('complete');
    assert.match(notices.at(-1).message,/高度/);
    ctx.view.player = point;
    story.paused.add('story:line:stage');
    await ctx.routeCommand('complete');
    story.paused.clear();
    sl.variants = [{when:{route:'b'},steps:[{objId:'changed'}]}];
    story.choices.route = 'b';
    await ctx.routeCommand('complete');
    delete story.choices.route;
    step.kind = 'choice';
    await ctx.routeCommand('complete');
    step.kind = 'item';
    assert.equal(saves.length,0);
    await ctx.routeCommand('complete');
    assert.deepEqual(saves,[['line:later','line:stage']]);
    assert.equal(quest.completedObjectives.size,0);
    assert.match(notices.at(-1).message,/剧情.*第 1 阶段已完成/);
    await ctx.routeCommand('undo',notices.at(-1).id);
    assert.deepEqual(saves.at(-1),['line:later']);
    ctx.saveStoryCfg = () => Promise.reject(new Error('保存失败'));
    await ctx.routeCommand('complete');
    assert.match(notices.at(-1).message,/保存失败/);
    assert.deepEqual([...story.checked],['line:later']);
  }
});

test('独立大地图跟随主窗口进度和撤销，自己的回写保留原有集合', async () => {
  const src = read('renderer/map.js');
  const progress = await import('../renderer/common/quest-progress.js');
  const previous = progress.serializeByMode(progress.loadProgressByMode({}));
  previous.pve.checked.push('task');
  const ctx = { ...progress, quest:{byMode:progress.loadProgressByMode({byMode:previous}),sessionMode:'pve'},
    lastMainState:{config:{quests:{byMode:previous}}}, questLine:{}, withPrestigeDone:set=>set };
  vm.runInNewContext(src.slice(src.indexOf('function syncBigMapProgress('), src.indexOf('function resetQuestProgress(')),ctx);
  const byMode = structuredClone(previous);
  byMode.pve.completedObjectives.push('goal');
  assert.equal(ctx.syncBigMapProgress({byMode},'pve'),true);
  assert.equal(ctx.quest.completedObjectives.has('goal'),true);
  const first = ctx.quest.completedObjectives;
  assert.equal(ctx.syncBigMapProgress({byMode},'pve'),false);
  assert.equal(ctx.quest.completedObjectives,first);
  ctx.lastMainState.config.quests = { byMode };
  assert.equal(ctx.syncBigMapProgress({byMode:previous},'pve'),true);
  assert.equal(ctx.quest.completedObjectives.size,0);
  assert.equal(ctx.quest.checked.has('task'),true);
});

test('圣诞晚餐连续上交和撤回不重建任务列表、库存面板或目标组', async () => {
  const src = read('renderer/map.js');
  const progress = { checked:new Set(['dinner']), completedObjectives:new Set(), objectiveSubmittedCounts:new Map() };
  const task = {id:'dinner',objectives:[{id:'pickle', type:'giveItem', count:3, maps:[]}]};
  const ctx = { ...await import('../renderer/common/quest-progress.js'), state:{questEpoch:1},
    quest:{...progress, byMode:{pve:progress}, progressMode:'pve', tasksById:new Map([[task.id,task]]), hiddenObjectives:new Set()},
    questLine:{done:new Set()}, saveQuestCfg(){}, renderQuestCarry(){}, syncParticipation(){},
    refreshQuests:()=>assert.fail('数量变更不应重建列表'), document:{querySelectorAll:()=>assert.fail('不应重建目标组')} };
  vm.runInNewContext(src.slice(src.indexOf('let questItemSubmission'),src.indexOf('function questSuppressedObjectives')),ctx);
  for (const n of [1,2,3,2,0]) {
    await ctx.setQuestItemSubmitted(task.id,'pickle',n);
    assert.equal(ctx.objectiveCount(progress,task.objectives[0]),n);
  }
});

test('旧默认只迁移一次，自定义绑定和显式启用沿用', () => {
  const settings = { routeToggleHotkey: 'Alt+R', routeCompleteHotkey: 'Alt+P', bigMapHotkey: 'F7' };
  migrateMapHotkeys(settings);
  assert.equal(settings.routeToggleHotkey, 'F7');
  assert.equal(settings.routeCompleteHotkey, 'Alt+P');
  assert.equal(settings.bigMapHotkey, 'Shift+F10');
  assert.equal(isHotkeyEnabled(settings, 'bigMapHotkey'), false);
  settings.routeToggleHotkey = 'Alt+R';
  settings.hotkeyEnabled = { bigMapHotkey: true };
  migrateMapHotkeys(settings);
  assert.equal(settings.routeToggleHotkey, 'Alt+R');
  assert.equal(isHotkeyEnabled(settings, 'bigMapHotkey'), true);
});

test('F9 只迁移未启用的旧默认，不抢占大地图、其他功能或游戏截图键', () => {
  for (const patch of [{hotkeyEnabled:{bigMapHotkey:true}}, {gameScreenshotKey:'F9'}, {ocrHotkey:'F9'}, {}]) {
    const cfg = {...MAP_HOTKEY_DEFAULTS, bigMapHotkey:'F9', mapHotkeysMigrated:true, ...patch};
    migrateMapHotkeys(cfg);
    assert.equal(cfg.bigMapHotkey, patch.hotkeyEnabled ? 'F9' : 'Shift+F10');
    assert.equal(isHotkeyEnabled(cfg, 'routeExitOnlyHotkey'), !Object.keys(patch).length);
  }
});

test('新增快捷键保留玩家已启用的大地图、截图和自定义绑定', () => {
  for (const patch of [{hotkeyEnabled:{bigMapHotkey:true}}, {gameScreenshotKey:'F10'}, {miniHotkey:'F10'}, {}]) {
    const cfg = {...MAP_HOTKEY_DEFAULTS, bigMapHotkey:'F10', mapHotkeysMigrated:true, ...patch};
    migrateMapHotkeys(cfg);
    assert.equal(cfg.bigMapHotkey, patch.hotkeyEnabled ? 'F10' : 'Shift+F10');
    assert.equal(isHotkeyEnabled(cfg,'routeInactiveHotkey'), Object.keys(patch).length === 0);
  }
  const cfg = { ...MAP_HOTKEY_DEFAULTS, ocrHotkey:'Shift+F8' };
  migrateMapHotkeys(cfg);
  assert.equal(isHotkeyEnabled(cfg,'routeInspectHotkey'),false);
});

test('F8 只处理顺路下一站，附近有自己的目标也只跳过队友点，F9 来回切换仅撤离', async () => {
  const src = read('renderer/map.js');
  const peer = {mapId:'map',taskId:'peer',objectiveId:'o',x:1,z:0,peerOnly:true,spawnKey:'spot',label:'队友点'};
  const mine = {...peer, x:0, peerOnly:false, taskId:'mine',spawnKey:'mine'};
  const notices = [], decisions = new Map();
  const toggle = { checked:false, click(){ this.checked = !this.checked; } };
  const context = {state:{questEpoch:2}, quest:{byMode:{pve:{}},progressMode:'pve',peerSkipped:new Set()}, refreshPeerSkips(){}, view:{player:{x:0,z:0}},
    quickBusy:false,quickId:0,quickUndo:null,routeActive:true,directMarker:null,quickStops:[peer,mine],routeStopDecisions:decisions,
    routeFloorKey:()=>0, ...await import('../renderer/common/route-planner.js'),
    currentMapId:()=>'map',renderTaskRoute(){}, $:()=>toggle,api:{routeNotice:(msg,id)=>notices.push({msg,id})}};
  vm.runInNewContext(src.slice(src.indexOf('async function routeCommand('),src.indexOf('let routeActive = false;')) +
    src.slice(src.indexOf('function handleRouteStop('),src.indexOf('async function completeRouteObjective(')),context);
  await context.routeCommand('complete');
  assert.deepEqual([...context.quest.peerSkipped], ['o']);
  assert.equal(decisions.size,0);
  assert.match(notices[0].msg,/仅本机跳过/);
  await context.routeCommand('undo',notices[0].id);
  assert.equal(decisions.size,0);
  assert.equal(context.quest.peerSkipped.size,0);
  await context.routeCommand('inspect');
  assert.deepEqual([...decisions],[['spot','skip']]);
  assert.equal(context.quest.peerSkipped.size,0);
  await context.routeCommand('inactive');
  assert.deepEqual([...context.quest.peerSkipped], ['o']);
  await context.routeCommand('undo',notices.at(-1).id);
  assert.equal(context.quest.peerSkipped.size,0);
  assert.deepEqual([...decisions],[['spot','skip']]);
  decisions.clear();
  context.quickStops = [mine,peer];
  await context.routeCommand('inspect');
  assert.deepEqual([...decisions],[['mine','skip']]);
  await context.routeCommand('undo',notices.at(-1).id);
  assert.equal(decisions.size,0);
  context.quest.tasksById = new Map([['mine',{objectives:[{id:'o'},{id:'sibling'}]}]]);
  context.quest.byMode.pve.completedObjectives = new Set();
  context.quest.hiddenObjectives = new Set();
  context.blockPrestigeTask = () => false;
  context.changeParticipation = (_,ids,include) => ids.forEach(id=>context.quest.hiddenObjectives[include?'delete':'add'](id));
  await context.routeCommand('inactive');
  assert.deepEqual([...context.quest.hiddenObjectives],['o']);
  await context.routeCommand('undo',notices.at(-1).id);
  assert.equal(context.quest.hiddenObjectives.size,0);
  context.state.leaderRoute = {};
  await context.routeCommand('inspect');
  assert.match(notices.at(-1).msg,/跟随队长/);
  context.state.leaderRoute = null;
  for (const expected of [true,false]) {
    await context.routeCommand('exit-only');
    assert.equal(toggle.checked,expected);
  }
});

test('攻略图显隐与 A/B 独立切换，恢复原预设，不夺取用户已有改键', () => {
  const { GUIDE_HOTKEY_DEFAULTS, validateHotkeyPatch } = require('../src/hotkey-enabled');
  const source = read('main.js');
  const settings = {...MAP_HOTKEY_DEFAULTS,...GUIDE_HOTKEY_DEFAULTS,miniVisible:true};
  const events = [];
  const miniWin = { isVisible:()=>true, getOpacity:()=>.8, webContents:{ invalidate:()=>events.push('paint') } };
  const actions = {}, state = {};
  vm.runInNewContext(source.slice(source.indexOf('function applyGuideHotkeys'), source.indexOf('function applyRouteHotkeys')) +
    'applyGuideHotkeys()', { settings, GUIDE_HOTKEY_DEFAULTS, state, syncSystemHotkeysForForeground() {},
    miniWin, miniHidden:false, miniAlive:()=>true, miniLog() {}, exemptMiniAvoidance:()=>events.push('exempt'), miniReassert:()=>events.push('top'),
    broadcast(patch) { Object.assign(state,patch); }, applyHotkey(k, input, _, action) { actions[input] = action; } });
  const map = read('renderer/map.js'), hints = [{}, {}];
  const paint = vm.runInNewContext(map.slice(map.indexOf('function paintGuideKeys('), map.indexOf('function applyMiniSettingsDisabled(')) +
    'paintGuideKeys', { state, document:{querySelectorAll:()=>hints} });
  for (const flag of [true,false]) {
    actions['Shift+F5']();
    assert.equal(state.guideHidden, flag);
    actions['Shift+F6']();
    assert.equal(state.guidePresetB, flag);
    paint(settings);
    for (const hint of hints) assert.match(hint.textContent, flag ? /当前 B（已隐藏）/ : /当前 A ·/);
  }
  assert.deepEqual(events,['exempt','top','paint','exempt','top','paint']);
  assert.equal(settings.miniVisible,true);
  settings.miniVisible = false;
  actions['Shift+F5']();
  assert.equal(events.length,6);
  assert.throws(()=>validateHotkeyPatch(settings,{guidePresetHotkey:'Shift+F5'},{}), /冲突/);
  settings.ocrHotkey = 'Shift+F6';
  migrateMapHotkeys(settings);
  assert.equal(isHotkeyEnabled(settings,'guidePresetHotkey'),false);
  paint(settings);
  assert.match(hints[0].textContent, /切换 A\/B 未启用/);
});

test('两人同在 ZB-014，水和口粮各按一次 F8。只推定同目标的近处队友，撤销只恢复末次', async () => {
  const source = read('renderer/map.js');
  const part = (a,b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
  const task = require('../data/quests-dump.json').tasks.find(t => t.name.includes('省吃俭用'));
  const goals = task.objectives.filter(o => o.text.includes('ZB-014'));
  const player = goals[0].zones[0];
  const map = player.map, now = Date.now();
  const friend = { id:'friend', pos:{ ...player, ts:now }, plan:{hidden:[]} };
  const room = {status:'online', self:{id:'me'}, quests:{friend:[task.id]}, peers:[friend]};
  const progress = { checked:new Set([task.id]), completedObjectives:new Set(), objectiveSubmittedCounts:new Map() };
  const quest = { byMode:{pve:progress}, progressMode:'pve', ...progress, hiddenObjectives:new Set(),
    peerSkipped:new Set(), tasksById:new Map([[task.id,task]]), dump:{tasks:[task]}, ui:{}, pickRoute:ms=>ms };
  const messages = [];
  const ctx = vm.createContext({
    ...await import('../renderer/common/quest-progress.js'), ...await import('../renderer/common/quest-filter.js'),
    ...await import('../renderer/common/quest-members.js'), ...await import('../renderer/common/quest-item-dependencies.mjs'),
    ...await import('../renderer/common/fieldfix-contract.js'), ...await import('../renderer/common/route-planner.js'),
    ...await import('../renderer/common/atlas-offset.js'), ...await import('../renderer/common/route-planner-contract.js'),
    ...await import('../renderer/common/nearby-spawn.js'), ...await import('../renderer/common/map-member-marks.js'),
    state:{room, questEpoch:1, detail:{id:map},cfg:{}}, quest, view:{player}, lastPosAt:now, selectedQuestTarget:null,
    $:key=>key === '#route-exit-only' ? {checked:false} : null,
    questLine:{done:new Set()}, currentMapId:()=>map, peerNameOf:id=>id, sortPeers:p=>p, effectiveMemberColor:()=>'#fff',
    memberColorValue:()=>null, SELF_MEMBER_COLOR:'#fff', routeFloorKey:()=>0, spawnGuide:()=>[],
    api:{routeNotice:(m,id)=>messages.push([m,id])}, document:{querySelectorAll:()=>[]},
    blockPrestigeTask:()=>false, saveQuestCfg(){}, refreshQuests(){},
  });
  vm.runInContext(part('let questItemSubmission', 'function updateTravelStatus(') +
    part('let quickBusy', 'function setTaskRouteVisible(') + part('function routePoint(', 'function startTaskRoute(') +
    'routeActive=true; function renderTaskRoute(){ quickStops = remainingRouteTaskPoints(currentMapId()).filter(p=>p.x===view.player.x) } renderTaskRoute();',ctx);
  const stops = () => vm.runInContext('quickStops',ctx);
  assert.equal(stops().length,2);
  const first = stops()[0].objectiveId;
  await ctx.routeCommand('complete');
  assert.match(messages.at(-1)[0],/省吃俭用 · 第 3 项已安放 1\/4 · 本机同步 1 名附近队友/);
  assert.equal(stops().length,1);
  const second = stops()[0].objectiveId;
  assert.notEqual(first,second);
  await ctx.routeCommand('complete');
  assert.match(messages.at(-1)[0],/省吃俭用 · 第 4 项已安放 2\/4 · 本机同步 1 名附近队友/);
  assert.equal(stops().length,0);
  assert.equal(progress.completedObjectives.size,2);
  assert.equal(quest.peerSkipped.size,2);
  assert.deepEqual(friend.plan.hidden,[]);
  await ctx.routeCommand('undo',messages.at(-1)[1]);
  assert.deepEqual([...progress.completedObjectives],[first]);
  assert.deepEqual([...ctx.peerObjectiveMask(friend,quest.peerSkipped)],[first]);
  assert.equal(stops()[0].objectiveId,second);
  const other = {id:'other',pos:{ ...friend.pos,x:player.x+40 }};
  room.peers.push(other);
  room.quests.other=[task.id];
  ctx.renderTaskRoute();
  assert.equal(stops().length,2);
  assert.equal(stops().find(p=>p.objectiveId===first).peerOnly,true);
  assert.equal(ctx.peerObjectiveMask(other,quest.peerSkipped).size,0);
  quest.pickRoute = ms=>ms.filter(m=>m.id==='self');
  assert.equal(ctx.nearbyCompletionKeys(stops().find(p=>p.objectiveId===second)).length,0);
  quest.pickRoute = ms=>ms;
  ctx.saveQuestCfg = async()=>{ throw Error('写入失败'); };
  ctx.renderTaskRoute();
  vm.runInContext('quickStops=quickStops.filter(p=>!p.peerOnly)',ctx);
  await ctx.routeCommand('complete');
  assert.match(messages.at(-1)[0],/保存失败/);
  assert.equal(quest.peerSkipped.size,1);
});

test('F8 同行判定要求同图同层、彼此和目标均在 30 米内、双方定位新鲜且仍在共享', async () => {
  const {atSharedObjective} = await import('../renderer/common/route-planner.js');
  const now=100000, point={x:0,y:1,z:0,mapId:'m',floor:1}, player={...point,x:-15};
  const peer={id:'p', map:'m', pos:{...point,map:'m',ts:now,x:15}};
  const near = (patch={}, pos={}, at=now) => atSharedObjective(point, player, at, {...peer,...patch,pos:{...peer.pos,...pos}}, p=>p.floor, now);
  assert.equal(near(),true);
  for (const pos of [{map:'n'},{x:16},{x:-31},{floor:2},{y:7},{ts:now-30001},{ts:NaN},{ts:now+10000},{y:null}])
    assert.equal(near({},pos),false,JSON.stringify(pos));
  for (const patch of [{map:'n'},{sharing:{position:false}},{sharing:{tasks:false}}]) assert.equal(near(patch),false);
  assert.equal(near({}, {},now-30001),false);
});
