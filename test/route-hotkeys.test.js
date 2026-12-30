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
  const { quickObjective, completionBlocker } = await import('../renderer/common/route-planner.js');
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
    document:{querySelectorAll:()=>[]}, saveObjectiveCount, objectiveCount, quickObjective, completionBlocker, routeFloorKey:()=>0,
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
    scheduleDollTracking(){}, syncStoryPins(){}, questOwnersText:()=>'', renderTaskRoute(){}, syncQuestColorStrips(){},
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
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items[0].mine,false);
  assert.equal(ctx.view.items[0].zones.length,5);
  ctx.state.room.peers[0].plan.hidden.push(obj.id);
  ctx.syncQuestLayer();
  assert.equal(ctx.view.items.length,0);
  await ctx.routeCommand('undo', notices.at(-1).id);
  assert.equal(ctx.view.items[0].mine,true);
  assert.equal(ctx.view.items[0].zones.length,5);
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
  await context.routeCommand('complete');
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
  for (const flag of [true,false]) {
    actions['Shift+F5']();
    assert.equal(state.guideHidden, flag);
    actions['Shift+F6']();
    assert.equal(state.guidePresetB, flag);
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
});
