'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createCustomQuestProgressStore } = require('../src/custom-quest-progress');
const { LIVE_FIELDS, patchFor, readLiveValue, paintBackpackSettings } = require('../renderer/common/settings-live');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const map = fs.readFileSync(path.join(__dirname, '../renderer/map.js'), 'utf8');
const get = (obj, key) => key.split('.').reduce((v, k) => v?.[k], obj);

function part(source, start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i, j);
}

// 在两个独立上下文执行主进程实际的合并、异步写盘和读档逻辑，隔离窗口与库存通知。
function boot(dir) {
  const file = path.join(dir, 'settings.json');
  const ctx = vm.createContext({
    ...require('../src/json-file'), ...require('../src/settings-migration'), ...require('../src/quest-filters'),
    ...require('../src/hotkey'), ...require('../src/hotkey-enabled'), ...require('../src/raid-alerts'),
    ...require('../src/raid-mascots'), ...require('../src/mini-geometry'), ...require('../src/game-input-health'),
    ...require('../src/backpack-value-contract'), ...require('../src/backpack-hud'), ...require('../src/screenshot-path'),
    ...require('../src/raid-experience-state'), ...require('../src/prestige-state'),
    ...require('../renderer/common/player-state'), ...require('../renderer/common/ritual-plan'),
    ...require('../renderer/common/display-names'),
    fs, SETTINGS_FILE: file, DOCUMENTS_DIR: dir, DEFAULT_SCREENSHOTS_DIR: path.join(dir, 'shots'),
    INVENTORY_MODES: ['pve', 'regular', 'pvps'], randomPeerId: () => 'test-peer',
    customQuestProgress: createCustomQuestProgressStore(file, dir),
    appLog: assert.fail, state: {}, currentGameMode: () => 'pve', resetQuestPlan() {},
    setTimeout: () => ({}), clearTimeout() {}, configDirty: false,
  });
  vm.runInContext(part(main, 'function isGroupScale(', '// ---- 卡顿探针'), ctx);
  ctx.settings = ctx.loadSettings();
  ctx.customQuestProgress.initialize(ctx.settings);
  vm.runInContext('function apply(patch) {' +
    part(main, '    const togglePatch =', '    if (patch?.quests) {') +
    part(main, '    // 图例单独倍率：只收', '    const tSave =') + '}', ctx);
  return ctx;
}

function paint(cfg) {
  const controls = new Map();
  const createElement = () => ({ dataset: {}, parentElement: {}, append() {}, replaceChildren() {}, showModal() {} });
  function $(sel) {
    if (!controls.has(sel)) controls.set(sel, createElement());
    return controls.get(sel);
  }
  const ctx = vm.createContext({
    $, document: { createElement, querySelector: $ }, state: { cfg, maps: [] }, quest: { ui: cfg.quests },
    api: { mascotAvatarClick: async () => {} }, gameInputUI: null, normMode: () => 'pve',
    offFloorOf: c => c.offFloorStyle, paintBackpackSettings,
    s: { config: cfg, displays: [{ id: 42 }] },
  });
  for (const name of ['renderIgnoredItems', 'renderManualPrices', 'renderGameModeNow', 'syncModeButtons',
    'syncCarryPreferences', 'applyMiniSettingsDisabled', 'renderOcrHotkey', 'renderMiniHotkey',
    'syncAppearance', 'renderPlayerSettings', 'renderHideoutLevels', 'renderRoomStatus', 'renderRoomColors',
    'refreshServerStatus', 'syncRangeVals', 'showSettingsPage']) ctx[name] = () => {};
  vm.runInContext(part(map, 'function openSettings()', '\n}\n') + '\n}\n' +
    part(map, 'function profileStashLocked()', 'async function renderHideoutLevels') +
    'openSettings();' + part(map, 'function openAbout()', '  mirrorSettings.refresh()') + '} openAbout();' +
    part(map, '  if (Array.isArray(s.displays)', '  // 软件缩放倍率'), ctx);
  return $;
}

function sample(field, initial, dir) {
  const strings = {
    logsPath: path.join(dir, 'logs'), screenshotsPath: path.join(dir, 'screens'),
    updateProxyMode: 'manual', updateProxyAddress: 'http://localhost:1234', gameMode: 'pvps',
    facilityOrder: 'built', healthPosition: 'top', raidWarningMode: 'fixed', offFloorStyle: 'hide',
    miniShape: 'square', miniDisplayId: '42', miniAvoidStyle: 'fade', miniAvoidKey: 'P',
    miniPlayerStyle: 'avatar', backpackStrategy: 'average', 'room.pass': ' keep spaces ',
    'room.url': 'localhost', 'room.roomId': 'room-test', 'room.nick': '测试',
    ocrHotkey: 'F9', miniHotkey: 'F10', routeToggleHotkey: 'Alt+Y', routeCompleteHotkey: 'Alt+U',
    bigMapHotkey: 'M', miniSizeUpHotkey: 'F11', miniSizeDownHotkey: 'F12',
  };
  if (field.kind === 'bool') return !(initial ?? field.fallback);
  if (field.kind === 'int' || field.kind === 'num') {
    if (field.path === 'quests.opacity') return 0.18;
    return field.min === initial ? field.max : field.min;
  }
  return strings[field.path];
}

test('所有注册设置逐项写非默认值，异步落盘后重启回显，再反向写入并退出', async t => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'settings-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'quests-dump.json'), '{"tasks":[]}');
  let app = boot(dir);
  const expected = new Map();
  for (const field of LIVE_FIELDS) {
    const initial = get(app.settings, field.path);
    const value = sample(field, initial, dir);
    assert.notEqual(value, undefined, field.path);
    assert.notEqual(value, initial, field.path);
    app.apply(patchFor(field, { checked: value, value: String(value) }));
    expected.set(field, value);
  }
  await app.settingsPump();
  app = boot(dir);
  const controls = paint(app.settings);
  for (const [field, value] of expected) {
    assert.equal(get(app.settings, field.path), value, field.path);
    const control = controls(field.sel);
    assert.notEqual(control[field.kind === 'bool' ? 'checked' : 'value'], undefined, field.sel);
    assert.equal(readLiveValue(field, control), value, field.sel);
  }
  app.apply({ raidStallAlerts: true, facilityOrder: 'game' });
  app.flushSettingsSync();
  const restored = paint(boot(dir).settings);
  assert.equal(restored('#set-raid-stall-alerts').checked, true);
  assert.equal(restored('#set-facility-order').value, 'game');
});

test('资料库重开仍按最后一次选择隐藏或显示远期任务', () => {
  const source = fs.readFileSync(path.join(__dirname, '../renderer/library.js'), 'utf8');
  const values = new Map();
  function open() {
    const input = {};
    vm.runInNewContext(part(source, 'function lsGet(', 'function loadCollect()') +
      part(source, 'const LS_HIDE_DISTANT', '\nlet hideDistant =') +
      source.match(/let hideDistant = [^;]+;/)[0] + 'input.checked = hideDistant;' +
      part(source, "  $('#hide-distant').onchange", '\n  };') + '\n  };', {
      localStorage: { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) },
      $: () => input, input, state: { pages: {} }, renderCollect() {},
    });
    return input;
  }
  for (const checked of [true, false]) {
    open().onchange({ target: { checked } });
    assert.equal(open().checked, checked);
  }
});
