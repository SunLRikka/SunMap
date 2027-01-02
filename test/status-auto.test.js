'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { hudRaidRole, inferRaidRole } = require('../src/raid-role');
const { readRaidResume } = require('../src/raid-resume');
const { mapChoicePatch, squadMapPatch } = require('../src/squad-preview');
const { isMode, modeFromSessionToken, modeLabel } = require('../src/game-mode');
const main = fs.readFileSync(require.resolve('../main.js'), 'utf8');
const map = fs.readFileSync(require.resolve('../renderer/map.js'), 'utf8');

function fn(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert.ok(start > 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

function status() {
  const state = { questEpoch: 2, gameMode: 'pve', gameModeLogs: 'pve', mapId: 'woods', floor: 'auto', trail: [],
    autoRaidRole: true, raidRole: null, raidRoleOverride: null, raidMapId: null };
  const settings = { autoRaidMap: true, autoSquadMap: false, gameMode: 'auto' };
  const mapsData = { getById: id => ({ id, key: id }), getByRaidCode: code => ({ id: code, key: code }) };
  const webContents = { mainFrame: {} };
  const handlers = {};
  const ctx = vm.createContext({ state, settings, mapsData, mainWin: { webContents },
    ipcMain: { handle: (id, cb) => { handlers[id] = cb; } }, mapChoicePatch, squadMapPatch,
    currentGameMode: () => state.gameMode, DEFAULT_MODE: 'pve', isMode, modeFromSessionToken, modeLabel,
    modeCacheAt: 0, questNoticeEpoch: 0, currentRaidKey: null, loggedRaidRole: null, questPlan: null,
    raidSeen: false, raidPreflightReady: false, ocrOnlyRaid: false, countdownSeen: false,
    ocrPricePayload: null, room: null, inferRaidRole, extractsForMode: () => [],
    raidPreflight: { feed: () => null, reset() {} }, traderRestocks: { select() {} }, squadPreview: { tick() {}, reset() {} },
    migrateLegacyProgress: () => false, detectGameMode: () => 'pve', broadcast: patch => Object.assign(state, patch),
    resetQuestPlan() {}, appLog() {}, saveSettings() {}, refreshFieldProfile() {}, notifyLibraryCollectionChanged() {}, notifySquadNeeds() {},
    feedRaidAlerts() {}, feedAutoShow() {}, maybeGoonAlert() {}, stopClock() {}, resetRaidExtracts() {},
    performance, pushPosition() {},
  });
  for (const name of ['resolvedGameMode','refreshGameMode','applyRaidLogEvent','applyPosition','setRaidRoleOverride','rememberRaidPlan']) {
    vm.runInContext(fn(main, name), ctx);
  }
  for (const name of ['map:select', 'mode:choose', 'raid:role']) {
    const start = main.indexOf("ipcMain.handle('" + name + "'");
    assert.ok(start > 0, name);
    vm.runInContext(main.slice(start, main.indexOf('\n  });', start) + 6), ctx);
  }
  const send = (id, ...args) => handlers[id]({ sender: webContents, senderFrame: webContents.mainFrame }, ...args);
  return { ctx, send, state, settings, event: ctx.applyRaidLogEvent };
}

test('手动切图不退出自动，关闭时保持查看图但照常记录战局图，开启时回到战局', () => {
  const { send, state, settings, event } = status();
  send('map:select', { id: 'customs' });
  assert.ok(settings.autoRaidMap);
  event({ type: 'raid-role', raidRole: 'pmc' });
  assert.equal(state.mapId, 'customs');
  event({ type: 'scene-preset', raidCode: 'shoreline' });
  assert.equal(state.mapId, 'shoreline');
  send('map:select', { auto: false });
  state.floor = 'second';
  event({ type: 'scene-preset', raidCode: 'woods' });
  assert.equal(state.raidMapId, 'woods');
  assert.equal(state.mapId, 'shoreline');
  assert.equal(state.floor, 'second');
  send('map:select', { auto: true });
  assert.equal(state.mapId, 'woods');
  assert.equal(state.floor, 'auto');
  assert.equal(settings.autoSquadMap, false);
});

test('组队预选需明确开启，重新选择同图不清除刚选的楼层或位置', () => {
  const { send, state, settings } = status();
  state.squadPreview = { mapId: 'customs', mode: 'pve', until: Date.now() + 10000 };
  send('map:select', { auto: true, squad: true });
  assert.ok(settings.autoSquadMap);
  assert.equal(state.mapId, 'customs');
  state.floor = 'second';
  state.position = { x: 1 };
  send('map:select', { id: 'customs' });
  assert.equal(state.floor, 'second');
  assert.equal(state.position.x, 1);
});

test('地图与楼层两处自动按钮同态同提示，角色仍只有底栏入口', () => {
  const buttons = {};
  const render = vm.runInNewContext(fn(map, 'renderStatusAuto') + '\nrenderStatusAuto', { $: sel => buttons[sel] });
  for (const key of ['floor','map','role']) {
    const create = () => ({setAttribute(name, value) { this[name] = value; }});
    const bottom = buttons['#st-' + key + '-auto'] = create();
    const top = key === 'role' ? null : buttons['#' + key + '-auto'] = create();
    for (const enabled of [true, false]) {
      render(key, enabled, '日志');
      for (const button of [bottom, top].filter(Boolean)) {
        assert.equal(button['aria-pressed'], String(enabled));
        assert.equal(button.title, bottom.title);
        assert.ok(button.title.includes(enabled ? '已开启' : '已关闭'));
      }
    }
  }
});

test('楼层选择器显示实际层，兼容未定位、Atlas、切图与单层', () => {
  const view = { baseLayer:'ground',floor:'auto' };
  const sel = {options:['basement','ground'],selectedIndex:-1,
    set value(v) { this.selectedIndex = this.options.indexOf(v); },
    get value() { return this.options[this.selectedIndex]; }};
  const sync = vm.runInNewContext(fn(map, 'syncFloorPicker') + '\nsyncFloorPicker', {
    view, $: () => sel, pickFloorLayer:v => v.floor === 'auto' ? v.baseLayer : v.floor, renderBigmapHead() {},
  });
  sync();
  assert.equal(sel.value,'ground');
  view.atlasLevels = { selected:'auto', active:'b1' };
  sel.options = ['first','b1'];
  sync();
  assert.equal(sel.value,'b1');
  view.atlasLevels = null;
  sel.options = ['only'];
  sync();
  assert.equal(sel.value,'only');
  sel.options = [];
  sync();
  assert.equal(sel.selectedIndex,-1);
});

test('普通广播不覆盖手选楼层，同坐标的新截图恢复自动，关闭自动时锁定当前楼层', () => {
  const { ctx, state, settings } = status();
  const next = vm.runInNewContext(fn(map, 'nextStatusFloor') + '\nnextStatusFloor', { pickFloorLayer: () => 'ground' });
  const view = { floor: 'second' };
  ctx.applyPosition({ x: 2, z: 3, y: 4, at: 100 });
  state.floor = 'second';
  const before = { ...state };
  assert.equal(next(view, { ...state }, before), null);
  ctx.applyPosition({ x: 2, z: 3, y: 4, at: 101 });
  assert.equal(state.floor, 'auto');
  assert.equal(next(view, state, before), 'auto');
  const atlas = { atlasLevels: { selected: 'basement', active: 'basement' } };
  assert.equal(next(atlas, before, before), null);
  assert.equal(next(atlas, state, before), 'auto');
  settings.autoFloor = false;
  state.floor = 'second';
  ctx.applyPosition({ x: 2, z: 3, y: 4, at: 102 });
  assert.equal(state.floor, 'second');
  const locked = { ...state, floor: 'auto', config: settings };
  assert.equal(next({ floor: 'auto' }, locked, locked), 'ground');
  assert.equal(next({ atlasLevels: { selected:'auto', active:'basement' } }, locked, locked), 'basement');
  assert.equal(next(atlas, locked, before), null);
  assert.equal(next(atlas, { ...locked, config:{ autoFloor:true } }, locked), 'auto');
});

test('角色手选在自动下等新身份，关掉后同局重连保留，重新开启应用最新日志', () => {
  const { ctx, send, state, settings, event } = status();
  ctx.currentRaidKey = 'raid';
  state.raidMapId = state.mapId;
  assert.equal(send('raid:role', 'pmc', 1), false);
  assert.ok(send('raid:role', 'scav', 2));
  assert.equal(state.autoRaidRole, true);
  event({ type: 'session-mode', mode: 'Pve' });
  assert.equal(state.raidRole, 'scav');
  event({ type: 'raid-role', raidRole:'pmc' });
  assert.equal(state.raidRole, 'pmc');
  assert.equal(state.raidRoleOverride, null);
  assert.equal(settings.raidResume, undefined);
  send('raid:role', null, 2, false);
  event({ type: 'raid-role', raidRole:'scav' });
  assert.equal(state.raidRole, 'pmc');
  assert.deepEqual(readRaidResume(settings.raidResume, 'raid', state.mapId, Date.now()),
    { plan:null, role:'pmc', autoRole:false });
  send('raid:role', null, 2, true);
  assert.equal(state.raidRole, 'scav');
  assert.equal(state.autoRaidRole, true);
});

test('只有明确 HUD 身份证据才覆盖临时手选，关闭自动仍允许选择角色', () => {
  const { send, state, event } = status();
  send('raid:role', 'pmc', 2);
  assert.equal(hudRaidRole(state, null, null).raidRole, 'pmc');
  assert.deepEqual(hudRaidRole(state, null, 'scav'), { raidRole:'scav', raidRoleOverride:null });
  send('raid:role', null, 2, false);
  assert.equal(hudRaidRole(state, null, 'scav').raidRole, 'pmc');
  send('raid:role', 'scav', 2);
  event({ type: 'raid-role', raidRole:'pmc' });
  assert.equal(state.raidRole, 'scav');
});

test('模式临时选择跨普通广播、进图和未知日志保留，收到新模式才更新，固定模式拒绝临时切换', () => {
  const { send, state, settings, event } = status();
  assert.equal(send('mode:choose', 'auto'), false);
  assert.ok(send('mode:choose', 'pvps'));
  assert.equal(state.gameMode, 'pvps');
  assert.equal(state.gameModeSource, 'manual');
  assert.equal(settings.gameMode, 'auto');
  event({ type:'scene-preset', raidCode:'woods' });
  event({ type:'session-mode', mode:'unknown' });
  assert.equal(state.gameMode, 'pvps');
  event({ type:'session-mode', mode:'Regular' });
  assert.equal(state.gameMode, 'regular');
  assert.equal(state.gameModeSource, 'logs');
  settings.gameMode = 'pvps';
  assert.equal(send('mode:choose', 'regular'), false);
  event({ type:'session-mode', mode:'Pve' });
  assert.equal(state.gameMode, 'pvps');
  assert.equal(state.gameModeSource, 'config');
});
