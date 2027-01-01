'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const resume = require('../src/raid-resume');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const main = read('main.js');
const renderer = read('renderer/map.js');
const cut = (src, a, b) => {
  const start = src.indexOf(a), end = src.indexOf(b, start);
  assert.ok(start >= 0 && end > start, a);
  return src.slice(start, end);
};
const map = 'woods';
const key = JSON.stringify([map, 't1', 'o', 1, null, 2]);
const route = {
  map, end: 'door:15:8', start: { x: 4, z: 5 }, members: ['self', 'peer:12'],
  target: { mapId: map, taskId: 't1', index: 0, point: { x: 1, y: 0, z: 2 } },
  decisions: [[key, 'inspect']], skipped: ['t2'], peerSkipped: ['o2'],
};

test('顺路记忆只保留本图的必要字段，过滤无效点、其他地图和额外资料', () => {
  const saved = resume.sanitizeRouteResume({ ...route, nickname: 'secret',
    target: { ...route.target, point: { ...route.target.point, imageUrls: ['private'] } },
    peerSkipped: ['o2', 'o2', '', null, 'x'.repeat(161)], skipped: ['t2', 't2', 3], decisions: [...route.decisions, ['bad', 'skip'],
      [key.replace(map, 'other'), 'skip'], [key, 'arbitrary']] }, map);
  assert.deepEqual(saved, route);
  assert.equal(resume.sanitizeRouteResume(route, 'other'), null);
});

test('同坐标标记续局只接受本图完整坐标键与合法标记编号', () => {
  const marked = key + ':' + 'a'.repeat(24);
  const decisions = [marked, key + ':bad', marked + ':extra', marked.replace(map, 'other'), marked + '0']
    .map(k => [k, 'inspect']);
  assert.deepEqual(resume.sanitizeRouteResume({map, decisions}, map).decisions, [[marked,'inspect']]);
});

function host(settings) {
  const state = { gameMode: 'pve', mapId: map, raidMapId: map, questEpoch: 0 };
  const sender = {};
  const ctx = { ...resume, settings, state, questPlan: null, currentRaidKey: null,
    mainWin: { webContents: sender }, ipcMain: { handle(name, fn) { ctx[name] = data => fn({ sender }, data); } },
    raidPreflight: { reset() {} }, mapsData: { getById() {} }, loggedRaidRole: 'pmc',
    saveSettings() {}, appLog() {}, pushQuests() {}, broadcast(patch) { Object.assign(state, patch); } };
  vm.runInNewContext(cut(main, 'function forgetRaidPlan(', 'let ocrOnlyRaid') +
    cut(main, "ipcMain.handle('route:memory'", "ipcMain.handle('route:local'") +
    cut(main, 'const plansByMap =', '/** 房间配置'), ctx);
  return ctx;
}

test('跨图跳转和回跳隔离本局已带、代带与跳过，清空后不复活也不跨局', () => {
  const app = host({});
  const jump = to => { app.switchQuestPlan(to); app.state.mapId = to; };
  const plan = { map, hidden:['plant'], carried:['k:key','i:hose','assist:peer'] };
  app.questPlan = plan;
  app.state.routeResume = route;
  jump('factory');
  assert.equal(app.state.questCarried.length, 0);
  app.questPlan = { map:'factory', hidden:[], carried:['i:camera'] };
  jump(map);
  assert.deepEqual(app.state.questCarried,plan.carried);
  assert.deepEqual(app.state.questSkipped,plan.hidden);
  assert.deepEqual(app.state.routeResume,route);
  app.questPlan = null;
  jump('factory');
  assert.deepEqual(app.state.questCarried,['i:camera']);
  jump(map);
  assert.equal(app.state.questCarried.length,0);
  app.resetQuestPlan();
  jump('factory');
  assert.equal(app.state.questCarried.length,0);
  assert.match(main,/if \(mapChanged\) \{ switchQuestPlan\(patch.mapId\)/);
});

test('不共享任何任务时也能跨重启恢复，过期广播、无完整编号和同图另一局不能误用', () => {
  const identity = { sid: 'server-1' };
  const settings = {}, old = host(settings);
  old.resumeRaidPlan(identity, Date.now());
  const data = { ...route, enabled: true, exitOnly: true, epoch: 0 };
  assert.equal(old['route:memory'](data), true);
  assert.equal(old['route:memory']({ ...data, epoch: 1, enabled: false }), false);
  assert.equal(old['route:memory']({ ...data, map: 'factory' }), false);
  assert.equal(settings.raidResume.plan, null);
  const cold = host(JSON.parse(JSON.stringify(settings)));
  cold.resumeRaidPlan({ shortId: 'server-1' }, Date.now());
  assert.equal(cold.state.routeResume, undefined);
  cold.resumeRaidPlan(identity, Date.now());
  assert.deepEqual(cold.state.routeResume, route);
  cold.resumeRaidPlan(identity, Date.now());
  assert.equal(cold.state.questEpoch, 1);
  const next = host(settings);
  next.resumeRaidPlan({ sid: 'server-2' }, Date.now());
  assert.equal(next.state.routeResume, undefined);
  cold.resetQuestPlan();
  assert.equal(cold.state.routeResume, null);
  assert.equal(cold.settings.raidResume, undefined);
  assert.equal(cold.settings.routeTracking.enabled, true);
  assert.equal(cold.settings.routeTracking.exitOnly, true);
});

function windowModel(saved, player) {
  const written = [], nodes = new Map();
  let members;
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, { dataset: {}, options: [{}], classList: { toggle() {} }, setAttribute() {} });
    return nodes.get(id);
  };
  const s = { questEpoch: 3, mapId: map, raidMapId: map, routeResume: saved };
  const ctx = vm.createContext({ $, state: { questEpoch: 3, cfg: { routeTracking: { enabled: true, exitOnly: true } } },
    BIGMAP: false, lastMainState: s, currentMapId: () => map, selectedQuestTarget: null,
    quest: { peerSkipped: new Set(), pickRoute: { restore(ids) { members = ids; }, selection: () => members } },
    questLocationKey: () => 'location', syncQuestLocationButtons() {}, isRoutePoint: p => p && Number.isFinite(p.x),
    routePoint: p => p, refreshRouteOptions() {}, renderTaskRoute(save) { if (save) ctx.rememberTaskRoute(); },
    api: { async saveRouteMemory(data) { written.push(data); } }, publishLocalRoute() {},
    view: { player, setQuestFocus() {}, cancelRouteStartPick() {}, clearRoute() {} } });
  vm.runInContext(cut(renderer, 'let routeActive = false;', 'async function completeRouteObjective(') +
    cut(renderer, 'function setTaskRouteVisible(', 'function publishLocalRoute('), ctx);
  return { ctx, $, s, written, run: code => vm.runInContext(code, ctx) };
}

test('本局恢复图例途经和直达目标时用当前地图重查名称，移除已失效的点', async () => {
  const marker = { group:'fieldHoliday', x:33, y:8, z:65, label:'旧名称', images:['private'] };
  const saved = resume.sanitizeRouteResume({ ...route, markers:[marker, {...marker,x:35},{x:0,z:0}], direct:marker },map);
  assert.deepEqual(saved.direct,{group:'fieldHoliday', x:33,y:8,z:65});
  const {ctx,s,run} = windowModel(saved,{x:1,z:2});
  Object.assign(ctx,await import('../renderer/common/legend-navigation.js'));
  ctx.view.markersOfGroup = () => [{ ...marker, label:'圣诞树' }];
  ctx.routePoint = (p,label) => ({ x:p.x, y:p.y, z:p.z, label });
  ctx.restoreTaskRoute(s);
  assert.equal(run('directMarker.label'),'圣诞树');
  assert.equal(run('routeMarkers.size'),1);
  assert.equal(run('Array.from(routeMarkers.values())[0].label'),'圣诞树');
  ctx.clearTaskRoute('map-change');
  assert.equal(run('routeMarkers.size'),0);
  assert.equal(run('directMarker'),null);
});

test('重读目标、已搜、跳过和出口，优先使用新定位，重复位置广播不覆盖新操作', () => {
  const { ctx, $, s, run, written } = windowModel(route, { x: 42, z: 43 });
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeActive'), true);
  assert.equal(run('routeStart'), null);
  assert.equal(run('routeEnd.exitKey'), route.end);
  assert.equal(ctx.selectedQuestTarget.taskId, 't1');
  assert.equal(run('routeStopDecisions').get(key), 'inspect');
  assert.equal(run('skippedRouteTasks.has("t2")'), true);
  assert.equal($('#route-exit-only').checked, true);
  assert.equal(written.length, 0);
  ctx.handleRouteStop({ mapId: map, spawnKey: key }, 'skip');
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeStopDecisions').get(key), 'skip');
  assert.equal(written.length, 1);
  assert.deepEqual(written[0].members, route.members);
  ctx.clearTaskRoute('escape');
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeActive'), false);
  assert.equal(written.at(-1).enabled, false);
  assert.equal(written.at(-1).exitOnly, true);
  assert.equal(written.at(-1).end, 'auto');
});

test('新局仅沿用模式，等待首张定位再开启，失去定位或换图不写关闭', () => {
  const { ctx, $, s, run, written } = windowModel(null, null);
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeActive'), false);
  ctx.view.player = { x: 2, z: 4 };
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeActive'), true);
  assert.equal($('#route-exit-only').checked, true);
  assert.equal(run('routeEnd'), undefined);
  assert.equal(run('routeStopDecisions.size + skippedRouteTasks.size'), 0);
  ctx.clearTaskRoute('position-lost');
  ctx.restoreTaskRoute(s);
  ctx.clearTaskRoute('map-change');
  assert.equal(written.length, 0);
  const manual = windowModel({ ...route, end: 'none' }, null);
  manual.ctx.state.cfg.routeTracking = { enabled: true, tasksOnly: true, exitOnly: false };
  manual.ctx.restoreTaskRoute(manual.s);
  assert.deepEqual(manual.run('routeStart'), route.start);
  assert.equal(manual.run('routeEnd'), null);
});

test('仅规划任务作为模式跨局保留，关闭时不重置，切回自动才恢复撤离点', () => {
  const main = host({});
  const save = main['route:memory'];
  save({ ...route, end: 'none', epoch: 0, enabled: true, exitOnly: false });
  const { ctx, run, s, written } = windowModel(null, { x: 2, z: 4 });
  ctx.state.cfg.routeTracking = main.settings.routeTracking;
  ctx.restoreTaskRoute(s);
  assert.equal(run('routeEnd'), null);
  ctx.clearTaskRoute();
  assert.equal(written.at(-1).end, 'none');
  assert.equal(written.at(-1).enabled, false);
  save({ ...route, end: 'auto', epoch: 0, enabled: true, exitOnly: false });
  assert.equal(main.settings.routeTracking.tasksOnly, false);
});

test('房间晚于地图恢复时，按原 ID 恢复跟踪，未共享成员不提供目标', () => {
  const element = () => ({ addEventListener() {}, setAttribute() {}, append() {}, matches() { return false; }, replaceChildren() {} });
  const context = { document: { createElement: element, body: element() } };
  vm.runInNewContext(read('renderer/common/quest-members.js').replace(/^import .*$/gm, '').replaceAll('export function', 'function'), context);
  const picker = context.memberPicker(element(), '顺路跟踪', '全队', () => {}, true);
  const self = { id: 'self', name: '我' }, peer = { id: 'peer:12', name: '队友' };
  picker.restore([peer.id]);
  assert.deepEqual(picker([self]), [self]);
  assert.deepEqual(picker([self, peer]), [peer]);
  picker.restore(null);
  assert.deepEqual(picker([self, peer]), [self, peer]);
  picker.restore(undefined);
  assert.deepEqual(picker([self, peer]), [self]);
});
