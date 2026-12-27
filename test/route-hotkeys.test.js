const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const { MAP_HOTKEY_DEFAULTS, migrateMapHotkeys, isHotkeyEnabled, mergeHotkeyEnabled } = require('../src/hotkey-enabled');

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
  assert.deepEqual(sent, [['route:command','toggle'],['route:command','complete'], ['route:command','exit-only']]);
  assert.deepEqual(mergeHotkeyEnabled({ routeToggleHotkey:false }, { routeCompleteHotkey:true }),
    { routeToggleHotkey:false, routeCompleteHotkey:true });
});

test('完成和撤销经进度队列只改当前目标，恢复部分数量，过期令牌无效', async () => {
  const src = read('renderer/map.js');
  const { saveObjectiveCount, objectiveCount } = await import('../renderer/common/quest-progress.js');
  const { quickObjective } = await import('../renderer/common/route-planner.js');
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
    document:{querySelectorAll:()=>[]}, saveObjectiveCount, objectiveCount, quickObjective,
    blockPrestigeTask:()=>false, refreshQuests() {}, saveQuestCfg() {}, renderTaskRoute(){ revisions++; },
    pendingQuestItemPickups:()=>[{id:'other'}], point,
  });
  vm.runInContext(src.slice(src.indexOf('let questItemSubmission'), src.indexOf('function questSuppressedObjectives')) +
    src.slice(src.indexOf('let quickBusy'), src.indexOf('let routeStart = null;')) +
    'routeActive = true; quickStops = [point];', context);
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

test('旧默认只迁移一次，自定义绑定和显式启用沿用', () => {
  const settings = { routeToggleHotkey: 'Alt+R', routeCompleteHotkey: 'Alt+P', bigMapHotkey: 'F7' };
  migrateMapHotkeys(settings);
  assert.equal(settings.routeToggleHotkey, 'F7');
  assert.equal(settings.routeCompleteHotkey, 'Alt+P');
  assert.equal(settings.bigMapHotkey, 'F10');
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
    assert.equal(cfg.bigMapHotkey, patch.hotkeyEnabled ? 'F9' : 'F10');
    assert.equal(isHotkeyEnabled(cfg, 'routeExitOnlyHotkey'), !Object.keys(patch).length);
  }
});

test('F8 取同层最近的队友点，仅在本机跳过并可撤销，F9 来回切换仅撤离', async () => {
  const src = read('renderer/map.js');
  const peer = {mapId:'map',taskId:'peer',objectiveId:'o',x:1,z:0,peerOnly:true,spawnKey:'spot',label:'队友点'};
  const mine = {...peer, x:30, peerOnly:false, taskId:'mine',spawnKey:'mine'};
  const notices = [], decisions = new Map();
  const toggle = { checked:false, click(){ this.checked = !this.checked; } };
  const context = {state:{questEpoch:2}, quest:{byMode:{pve:{}},progressMode:'pve'}, view:{player:{x:0,z:0}},
    quickBusy:false,quickId:0,quickUndo:null,routeActive:true,quickStops:[mine,peer],routeStopDecisions:decisions,
    routeFloorKey:()=>0, quickObjective:(await import('../renderer/common/route-planner.js')).quickObjective,
    currentMapId:()=>'map',renderTaskRoute(){}, $:()=>toggle,api:{routeNotice:(msg,id)=>notices.push({msg,id})}};
  vm.runInNewContext(src.slice(src.indexOf('async function routeCommand('),src.indexOf('let routeActive = false;')) +
    src.slice(src.indexOf('function handleRouteStop('),src.indexOf('async function completeRouteObjective(')),context);
  await context.routeCommand('complete');
  assert.deepEqual([...decisions],[['spot','peer-skip']]);
  assert.match(notices[0].msg,/仅本机跳过/);
  await context.routeCommand('undo',notices[0].id);
  assert.equal(decisions.size,0);
  for (const expected of [true,false]) {
    await context.routeCommand('exit-only');
    assert.equal(toggle.checked,expected);
  }
});
