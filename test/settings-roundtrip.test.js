'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createCustomQuestProgressStore } = require('../src/custom-quest-progress');
const { LIVE_FIELDS, patchFor, readLiveValue, paintBackpackSettings, paintExtractPreferences, paintFieldSettings } = require('../renderer/common/settings-live');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const map = fs.readFileSync(path.join(__dirname, '../renderer/map.js'), 'utf8');
const itemModel = fs.readFileSync(path.join(__dirname, '../renderer/common/item-3d.js'), 'utf8');
const get = (obj, key) => key.split('.').reduce((v, k) => v?.[k], obj);

function part(source, start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, start);
  return source.slice(i, j);
}

// 在两个独立上下文执行主进程实际的合并、异步写盘和读档逻辑，隔离窗口与库存通知。
function boot(dir, appLog = assert.fail) {
  const file = path.join(dir, 'settings.json');
  const ctx = vm.createContext({
    ...require('../src/settings-writer'), ...require('../src/json-file'), ...require('../src/settings-migration'), ...require('../src/quest-filters'),
    ...require('../src/hotkey'), ...require('../src/hotkey-enabled'), ...require('../src/raid-alerts'),
    ...require('../src/raid-mascots'), ...require('../src/route-hud'), ...require('../src/mini-geometry'), ...require('../src/game-input-health'),
    ...require('../src/backpack-value-contract'), ...require('../src/backpack-hud'), ...require('../src/screenshot-path'),
    ...require('../src/raid-experience-state'), ...require('../src/prestige-state'),
    ...require('../renderer/common/player-state'), ...require('../renderer/common/ritual-plan'),
    ...require('../renderer/common/library-filters'),
    ...require('../renderer/common/display-names'),
    fieldDefaults: require('../renderer/common/field-contract'),
    fs, SETTINGS_FILE: file, DOCUMENTS_DIR: dir, DEFAULT_SCREENSHOTS_DIR: path.join(dir, 'shots'),
    INVENTORY_MODES: ['pve', 'regular', 'pvps'], randomPeerId: () => 'test-peer',
    customQuestProgress: createCustomQuestProgressStore(file, dir),
    appLog, state: { prestigeEpochs: {} }, currentGameMode: () => 'pve', resetQuestPlan() {},
    setTimeout: () => ({}), clearTimeout() {}, configDirty: false,
  });
  vm.runInContext(part(main, 'function isGroupScale(', '// ---- 卡顿探针'), ctx);
  ctx.writer = vm.runInContext('settingsWriter', ctx);
  ctx.settings = ctx.loadSettings();
  ctx.customQuestProgress.initialize(ctx.settings);
  vm.runInContext('function apply(patch) {' +
    part(main, '    const togglePatch =', '    if (patch?.quests) {') +
    part(main, '    // 图例单独倍率：只收', '    const tSave =') + '}', ctx);
  return ctx;
}

function paint(cfg) {
  const controls = new Map();
  const createElement = () => ({ dataset: {}, parentElement: {}, children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }, showModal() {} });
  function $(sel) {
    if (!controls.has(sel)) controls.set(sel, createElement());
    return controls.get(sel);
  }
  const ctx = vm.createContext({
    $, document: { createElement, querySelector: $, getElementById: id => $('#' + id) }, state: { cfg, maps: [] }, quest: { ui: cfg.quests },
    queueMicrotask, refreshChoiceSettings() {},
    api: { mascotAvatarClick: async () => {} }, gameInputUI: null, normMode: () => 'pve',
    offFloorOf: c => c.offFloorStyle, paintBackpackSettings, paintExtractPreferences, paintFieldSettings,
    s: { config: cfg, displays: [{ id: 42 }] },
  });
  for (const name of ['paintToolbar', 'paintFoodOptions', 'paintGuideKeys', 'renderIgnoredItems', 'renderManualPrices', 'renderGameModeNow', 'syncModeButtons',
    'refreshImeGuard', 'syncCarryPreferences', 'applyMiniSettingsDisabled', 'renderOcrHotkey', 'renderMiniHotkey',
    'syncAppearance', 'renderPlayerSettings', 'renderHideoutLevels', 'renderRoomStatus', 'renderRoomColors',
    'refreshServerStatus', 'syncRangeVals', 'showSettingsPage']) ctx[name] = () => {};
  vm.runInContext(part(itemModel, 'const dependency =', 'export function bindItemModelSettings').replace('export function', 'function'), ctx);
  vm.runInContext(part(map, 'function openSettings()', '\n}\n') + '\n}\n' +
    part(map, 'function profileStashLocked()', 'async function renderHideoutLevels') +
    'openSettings();' + part(map, 'function openAbout()', '  mirrorSettings.refresh()') + '} openAbout();' +
    part(map, '  if (Array.isArray(s.displays)', '  // 软件缩放倍率'), ctx);
  return $;
}

function sample(field, initial, dir) {
  const strings = {
    backpackDropIcon:'cross', backpackDropPosition:'center',
    backpackNeedIcon:'down', backpackNeedPosition:'top-right', backpackNeedColor:'#008b83',
    logsPath: path.join(dir, 'logs'), screenshotsPath: path.join(dir, 'screens'),
    routeDisplayMode: 'direction', rightClickAction:'measure', itemInspectMode: 'model',
    updateProxyMode: 'manual', updateProxyAddress: 'http://localhost:1234', gameMode: 'pvps',
    facilityOrder: 'built', healthPosition: 'top', raidWarningMode: 'fixed', offFloorStyle: 'hide',
    miniGuidePosition: 'left', nearbyGuidePosition: 'center', miniShape: 'square', miniDisplayId: '42', miniAvoidStyle: 'fade', miniAvoidKey: 'P',
    miniPlayerStyle: 'avatar', backpackStrategy: 'average', backpackSort: 'advice-asc', 'room.pass': ' keep spaces ',
    'room.url': 'localhost', 'room.roomId': 'room-test', 'room.nick': '测试',
    guideToggleHotkey: 'Shift+F1', guidePresetHotkey: 'Shift+F2', ocrHotkey: 'F4', routeExitOnlyHotkey: 'Alt+I', miniHotkey: 'F2', routeToggleHotkey: 'Alt+Y', routeCompleteHotkey: 'Alt+U',
    carryPosition: 'sidebar', carryRaidPosition: 'corner', carryAccess: 'never', memberMark: 'M',
    routeInspectHotkey: 'Alt+H', routeInactiveHotkey: 'Alt+N',
    bigMapHotkey: 'M', miniSizeUpHotkey: 'F11', miniSizeDownHotkey: 'F12',
  };
  if (field.kind === 'bool') return !(initial ?? field.fallback);
  if (field.kind === 'int' || field.kind === 'num') {
    if (field.path === 'quests.opacity') return 0.18;
    return field.min === initial ? field.max : field.min;
  }
  return strings[field.path];
}

function freshDir(t) {
  const dir = fs.mkdtempSync(path.join(__dirname, 'settings-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'quests-dump.json'), '{"tasks":[]}');
  return dir;
}

test('设置无法解析或顶层类型错误，启动迁移与退出都不覆盖原件', async t => {
  const dir = freshDir(t);
  const file = path.join(dir, 'settings.json');
  for (const original of ['{"quests":', 'null', '[]', '"text"']) {
    fs.writeFileSync(file, original);
    const logs = [];
    const app = boot(dir, msg => logs.push(msg));
    assert.equal(app.settings.autoDeleteScreenshots, false);
    app.saveSettings();
    await app.writer.pump();
    app.flushSettingsSync();
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.ok(logs.some(msg => msg.includes('读取失败')));
    assert.ok(!fs.existsSync(path.join(dir, 'custom-quest-progress.json')));
  }
});

test('退出覆盖在途写入，旧异步快照稍后完成也不能回盖', async t => {
  const dir = freshDir(t);
  for (const changeAgain of [false, true]) {
    const app = boot(dir);
    app.settings.miniVisible = true;
    app.saveSettings();
    const pending = app.writer.pump();
    if (changeAgain) {
      app.settings.miniVisible = false;
      app.saveSettings();
    }
    app.flushSettingsSync();
    assert.equal(boot(dir).settings.miniVisible, !changeAgain);
    await pending;
    assert.equal(boot(dir).settings.miniVisible, !changeAgain);
    assert.ok(!fs.readdirSync(dir).some(name => name.includes('.tmp-')));
  }
});

test('设置写失败保留原件，不循环重试，退出时补写最新设置', async t => {
  const dir = freshDir(t);
  const file = path.join(dir, 'settings.json');
  const original = '\uFEFF{"miniVisible":false,"legacy":7}';
  fs.writeFileSync(file, original);
  const logs = [];
  const app = boot(dir, msg => logs.push(msg));
  app.settings.miniVisible = true;
  const rename = fs.renameSync;
  const blocked = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === file) throw Object.assign(new Error(), { code: 'EBUSY' });
    return rename(from, to);
  });
  app.saveSettings();
  await app.writer.pump();
  blocked.mock.restore();
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.ok(!fs.readdirSync(dir).some(name => name.includes('.tmp-')));
  assert.ok(logs.some(msg => msg.includes('EBUSY')));
  app.flushSettingsSync();
  const saved = boot(dir).settings;
  assert.equal(saved.miniVisible, true);
  assert.equal(saved.legacy, 7);
});

test('进度变更立即发送，任务筛选仍合并，剧情勾选不依赖关闭前的计时器', () => {
  const sent = [];
  const context = vm.createContext({
    api: { setConfig: async patch => sent.push(patch) }, prestigeEpochs: {},
    quest: { ui: {}, byMode: { pve: { checked: [] } } }, questLine: { expanded: [] },
    setQuestChecked(id) { context.quest.byMode.pve.checked.push(id); return true; },
    refreshQuests() {}, qlScheduleSync() {},
    story: { byMode: {}, checked: new Set(['s']), choices: {} },
    serializeByMode: x => x, serializeStoryByMode: x => x, clearTimeout() {}, setTimeout() { return 1; },
  });
  vm.runInContext(part(map, 'function qlSetTaskChecked(', '\n}\n') + '\n}\n' +
    part(map, 'function saveQuestCfg(', 'let questItemSubmission') +
    part(map, 'function saveStoryCfg(', '\n}\n') + '\n}', context);
  context.saveQuestCfg();
  assert.equal(sent.length, 0);
  context.qlSetTaskChecked('q', true);
  context.saveStoryCfg();
  assert.deepEqual(sent[0].quests.byMode.pve.checked, ['q']);
  assert.deepEqual([...sent[1].story.checked], ['s']);
});

test('所有注册设置逐项写非默认值，异步落盘后重启回显，再反向写入并退出', async t => {
  const dir = freshDir(t);
  let app = boot(dir);
  const expected = new Map();
  assert.equal(app.settings.showPveCoopExtracts, false);
  assert.equal(app.settings.stashJumpZoom, false);
  assert.equal(app.settings.routeDisplayMode, 'terrain');
  assert.deepEqual({ ...app.settings.extractPreferences }, { greenFlare: false, redRebel: false, noBackpack: false, factoryKey: false });
  for (const field of LIVE_FIELDS) {
    const initial = get(app.settings, field.path);
    const value = sample(field, initial, dir);
    assert.notEqual(value, undefined, field.path);
    assert.notEqual(value, initial, field.path);
    app.apply(patchFor(field, { checked: value, value: String(value) }));
    expected.set(field, value);
  }
  await app.writer.pump();
  app = boot(dir);
  const controls = paint(app.settings);
  for (const [field, value] of expected) {
    assert.equal(get(app.settings, field.path), value, field.path);
    const control = controls(field.sel);
    assert.notEqual(control[field.kind === 'bool' ? 'checked' : 'value'], undefined, field.sel);
    assert.equal(readLiveValue(field, control), value, field.sel);
  }
  assert.equal(controls('#set-route-mode').value,'direction');
  app.apply({ raidStallAlerts: true, facilityOrder: 'game', routeDisplayMode:'terrain' });
  app.flushSettingsSync();
  const restored = paint(boot(dir).settings);
  assert.equal(restored('#set-raid-stall-alerts').checked, true);
  assert.equal(restored('#set-facility-order').value, 'game');
  assert.equal(restored('#set-route-mode').value,'terrain');
});

test('任务面板和快捷筛选经过任务配置序列化，窄窗口尊重手选开合', async t => {
  const dir = freshDir(t);
  const app = boot(dir);
  const { loadProgressByMode, serializeByMode } = require('../renderer/common/quest-progress');
  const ui = { panelOpen: true, open: false, hideCarryMet: true, carryOnly: true, hideDonePrereqs: true, searchAll: true };
  for (const [, key] of map.matchAll(/chip\('#qc-[^']+', '([^']+)'\)/g)) ui[key] = !app.settings.quests[key];
  const ctx = vm.createContext({
    quest: { ui, byMode: loadProgressByMode(app.settings.quests) }, questLine: { expanded: [] },
    clearTimeout, serializeByMode, prestigeEpochs: {}, api: { setConfig: patch => app.apply(patch) },
  });
  vm.runInContext(part(map, 'function saveQuestCfg(', 'let questItemSubmission'), ctx);
  await ctx.saveQuestCfg(true);
  app.flushSettingsSync();
  const restored = boot(dir).settings.quests;
  for (const [key, value] of Object.entries(ui)) assert.equal(restored[key], value, key);
  const init = map.match(/setQuestPanelOpen\(quest\.ui\.panelOpen.*;/)[0];
  assert.equal(vm.runInNewContext(init, { quest: { ui: restored }, window: { innerWidth: 900 },
    setQuestPanelOpen: open => open }), true);
});

test('独立控件与主图快捷开关经增量合并和退出写回，保留档案、方案及嵌套开关', t => {
  const dir = freshDir(t);
  const app = boot(dir);
  const patch = {
    legendOpen: false, routeFaction: 'scav', uiScale: 1.2, mapRenderMode: 'tiles',
    markerToggles: { ...app.settings.markerToggles, extract_pmc: false },
    labelToggles: { ...app.settings.labelToggles, extract_pmc: false }, markerGroupScales: { player: 1.2 },
    markerPins: { extract_pmc: true }, showTrader: false, carryReminder: false, privateQuests: true,
    gameEdition: '蓝边', pveFaction: 'BEAR', pvpFaction: 'BEAR', nearQuestLimit: 0, trackNonFir: false,
    libraryFontSize: 20, libraryTheme: 'wiki', questEdition: 'eod', questFaction: 'BEAR',
    raidMinutes: { woods: 34 }, f3Display: { primary: 'bag', easyFir: false, fir: false, plain: false, key: false },
    miniGuideSizeB: 855, miniGuideXB: -2334, nearbyGuidePositionB: 'top-left', nearbyGuideSizeB: 3200,
    backpackFoodExceptions: ['5448fee04bdc2dbc018b4567'], backpackKeepFood: false, backpackProtectTasks: false,
    backpackRecentOnly: true, backpackIgnored: ['item'], backpackFilters: { insured: false },
    activePriceId: 'b', activePriceName: '备用', backpackPrices: { pve: { item: 10 } },
    otherPricePlans: [{ id: 'a', name: '常用', prices: {} }],
    hotkeyEnabled: { routeToggleHotkey: false, routeCompleteHotkey: false, miniSizeUpHotkey: true, miniSizeDownHotkey: false },
  };
  for (const [key, value] of Object.entries(patch)) app.apply({ [key]: value });
  app.flushSettingsSync();
  const restored = boot(dir).settings;
  const controls = paint(restored);
  for (const [key, value] of Object.entries(patch)) {
    assert.deepEqual(JSON.parse(JSON.stringify(restored[key])), value, key);
  }
  assert.equal(controls('#f3-primary').value, 'bag');
  const ritual = controls('#f3-fields').children.find(label => label.children[1].includes('仪式圈基准价'));
  assert.equal(ritual.children[0].checked, false, '旧配置没有这一项时保持关闭');
  const easyFir = controls('#f3-fields').children.find(label => label.children[1].includes('低难度任意带√'));
  assert.equal(easyFir.children[0].checked, false);
  assert.equal(controls('#demand-side').value, 'BEAR');
  assert.equal(controls('#gameEdition').value, '蓝边');
  assert.equal(controls('#nearQuestLimit').value, 0);
  assert.equal(controls('#trackNonFir').checked, false);
  assert.equal(controls('#price-filter').checked, true);
});

test('地图交互阈值的出厂值、异常旧档、边界和独立补丁往返一致', async t => {
  const dir = freshDir(t);
  const fields = ['miniGuideSize', 'miniGuideX', 'miniGuideY', 'miniGuideOpacity', 'nearbyGuideSize', 'nearbyGuideX', 'nearbyGuideY', 'miniSpawnRadius', 'keyHighlightSec', 'raidShotWindowSec']
    .map(key => LIVE_FIELDS.find(f => f.path === key));
  const initial = boot(dir).settings;
  const raw = {};
  for (const field of fields) {
    assert.equal(initial[field.path], field.fallback);
    raw[field.path] = 'invalid';
  }
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(raw));
  let app = boot(dir);
  for (const field of fields) assert.equal(app.settings[field.path], field.fallback);
  for (const edge of ['max', 'min']) {
    for (const field of fields) app.apply({ [field.path]: field[edge] + (edge === 'max' ? 1 : -1) });
    await app.writer.pump();
    app = boot(dir);
    const controls = paint(app.settings);
    for (const field of fields) {
      assert.equal(app.settings[field.path], field[edge], field.path);
      assert.equal(controls(field.sel).value, field[edge], field.sel);
    }
  }
});

test('雷达参考图旧默认宽度只升级一次，自选宽度保留，前台限制和页签记忆可持久切换', async t => {
  const dir = freshDir(t);
  const file = path.join(dir, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ miniOpacity: .45 }));
  assert.equal(boot(dir).settings.miniGuideOpacity, 45);
  fs.writeFileSync(file, JSON.stringify({ miniOpacity: .45, miniGuideOpacity: 92 }));
  assert.equal(boot(dir).settings.miniGuideOpacity, 92);
  fs.writeFileSync(file, JSON.stringify({ miniGuideSize: 65 }));
  assert.equal(boot(dir).settings.miniGuideSize, 65);
  fs.writeFileSync(file, JSON.stringify({ miniGuideSize: 78, miniGuidePosition: 'left' }));
  assert.equal(boot(dir).settings.miniGuideSize, 78);
  fs.writeFileSync(file, JSON.stringify({ miniGuideSize: 78, miniGuidePosition: 'top', miniGuideSizeMigrated: true }));
  assert.equal(boot(dir).settings.miniGuideSize, 180);
  fs.writeFileSync(file, JSON.stringify({ miniGuideSize: 54 }));
  const app = boot(dir);
  assert.equal(app.settings.miniGuideSize, 180);
  assert.equal(app.settings.miniGuidePosition, 'center');
  assert.equal(app.settings.gameOnlyHotkeys, true);
  assert.equal(app.settings.gameImeGuard, false);
  assert.equal(app.settings.gameImeRaidOnly, true);
  assert.equal(app.settings.raidImmersive, false);
  assert.equal(app.settings.carryPosition, 'top');
  assert.equal(app.settings.priceReasons, true);
  assert.equal(app.settings.f3Display.compact, true);
  assert.equal(app.settings.rememberRecognitionTab, false);
  app.apply({ miniGuideSize: 54, gameOnlyHotkeys: false, rememberRecognitionTab: true });
  await app.writer.pump();
  const saved = boot(dir).settings;
  assert.equal(saved.miniGuideSize, 54);
  assert.equal(saved.gameOnlyHotkeys, false);
  assert.equal(saved.rememberRecognitionTab, true);
});

test('旧雷达默认键只迁移一次，重新指定主键盘后仍与引导设置一起保留', async t => {
  const dir = freshDir(t);
  const keys = { miniSizeUpHotkey: '=', miniSizeDownHotkey: '-' };
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(keys));
  const app = boot(dir);
  assert.equal(app.settings.miniSizeUpHotkey, 'numadd');
  assert.equal(app.settings.miniSizeDownHotkey, 'numsub');
  app.apply({ ...keys, gameInputSetupDone: true, gameScreenshotKey: 'F8',
    screenshotsPath: dir, positionedShotDir: dir, room: { sharePos: false } });
  await app.writer.pump();
  const saved = boot(dir).settings;
  for (const [key, value] of Object.entries({ ...keys, gameInputSetupDone: true,
    gameScreenshotKey: 'F8', positionedShotDir: dir, screenshotsPath: dir })) assert.equal(saved[key], value, key);
  assert.equal(saved.room.sharePos, false);
});

test('分节教程从本地存储重开恢复', () => {
  const tutorial = fs.readFileSync(path.join(__dirname, '../renderer/common/tutorials.js'), 'utf8');
  const values = new Map();
  const localStorage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) };
  function open() {
    const ctx = { localStorage, document: { getElementById: id => id === 'tutorial-entry' ? ctx.entry : {
      replaceChildren() {}, append() {} }, createElement: () => ({ append() {} }) }, entry: {} };
    vm.runInNewContext(tutorial.replaceAll('export ', '') + 'this.finish = mountTutorials({});', ctx);
    return ctx;
  }
  const first = open();
  first.finish('scan');
  const again = open();
  assert.equal(again.entry.textContent, first.entry.textContent);
  again.finish('skip-all');
  assert.equal(open().entry.hidden, true);
});

test('资料库和仓库增量写回独立模式，重开恢复可购材料、远期任务和藏身处筛选', t => {
  const dir = freshDir(t);
  let app = boot(dir);
  app.apply({ libraryFilters: { pve: { hideoutStatus: 'hide-max', q: '不应入盘' }, unknown: {} } });
  app.apply({ libraryFilters: { pve: { stashFilter: 'sell' }, regular: { hideoutStatus: 'max' } } });
  for (const checked of [true, false]) {
    app.apply({ libraryFilters: { pve: { onlyFleaMaterials: checked, hideDistant: checked, hideoutStatus: 'invalid' } } });
    app.flushSettingsSync();
    app = boot(dir);
    assert.deepEqual(app.settings.libraryFilters, {
      pve: { hideoutStatus: 'hide-max', stashFilter: 'sell', onlyFleaMaterials: checked, hideDistant: checked },
      regular: { hideoutStatus: 'max' },
    });
  }
});

test('玩家档案、任务共享、雷达引导和主动勾选的 Scav 图例经过旧档迁移、保存与重启', async t => {
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');
  const panel = key => html.split('data-settings-panel="' + key + '"')[1].split('data-settings-panel=')[0];
  for (const id of ['settings-player-inline', 'gameEdition', 'pveFaction', 'pvpFaction', 'nearQuestLimit', 'trackNonFir', 'set-log-prestige']) {
    assert.ok(panel('levels').includes('id="' + id + '"'), id);
    assert.equal(html.split('id="' + id + '"').length, 2);
  }
  assert.match(panel('room'), /data-carry-pref="privateQuests"/);
  assert.doesNotMatch(panel('map'), /privateQuests|carryReminder/);
  assert.match(panel('general'), /settings-profile-link/);
  const dir = freshDir(t);
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ markerToggles: { extract_scav: true }, privateQuests: true }));
  const app = boot(dir);
  assert.equal(app.settings.markerToggles.extract_scav, undefined);
  assert.equal(app.settings.miniNearestExtract, true);
  assert.equal(app.settings.miniRouteTerrain, true);
  assert.equal(app.settings.privateQuests, true);
  const changes = { gameEdition: '黑边', pveFaction: 'BEAR', pvpFaction: 'USEC', nearQuestLimit: 8,
    trackNonFir: false, privateQuests: false, carryReminder: false, miniNearestExtract: false, miniRouteTerrain: false };
  app.apply({ ...changes, markerToggles: { extract_scav: true } });
  await app.writer.pump();
  const saved = boot(dir).settings;
  for (const [key, value] of Object.entries(changes)) assert.equal(saved[key], value, key);
  assert.equal(saved.markerToggles.extract_scav, true);
});
