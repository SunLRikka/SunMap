const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const { MAP_HOTKEY_DEFAULTS, migrateMapHotkeys, isHotkeyEnabled, mergeHotkeyEnabled } = require('../src/hotkey-enabled');

test('双热键分别响应自定义改绑并持久保留各自开关', () => {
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
  assert.deepEqual(sent, [['route:command','toggle'],['route:command','complete']]);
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
  assert.equal(settings.bigMapHotkey, 'F9');
  assert.equal(isHotkeyEnabled(settings, 'bigMapHotkey'), false);
  settings.routeToggleHotkey = 'Alt+R';
  settings.hotkeyEnabled = { bigMapHotkey: true };
  migrateMapHotkeys(settings);
  assert.equal(settings.routeToggleHotkey, 'Alt+R');
  assert.equal(isHotkeyEnabled(settings, 'bigMapHotkey'), true);
});
