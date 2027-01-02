'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const main = read('main.js');
const map = read('renderer/map.js');

test('主图和资料库共用应用内提示，保留系统文件选择及仓库窗口控制', () => {
  for (const page of ['map', 'library']) {
    const html = read('renderer/' + page + '.html');
    assert.match(html, /common\/app-dialog\.css/);
    assert.ok(html.indexOf('common/app-dialog.js') > 0 && html.indexOf('common/app-dialog.js') < html.indexOf('src="' + page + '.js"'));
  }
  for (const file of ['map', 'library', 'common/atlas-manager', 'common/prestige-panel', 'common/library-appearance', 'common/stash-shot-ui']) {
    const script = read('renderer/' + file + '.js');
    assert.doesNotMatch(script, /(?<!appDialog\.)\b(?:confirm|alert|prompt)\s*\(/, file);
    assert.doesNotMatch(script, /(?<!await )(?<!await root\.)\bappDialog\.confirm\(/, file);
  }
  assert.doesNotMatch(main, /dialog\.showMessageBox/);
  assert.match(main, /dialog\.showOpenDialog/);
  assert.match(main, /dialog\.showSaveDialog/);
  assert.match(main, /stashWin = new BrowserWindow\(\{[^\n]*\n.*titleBarOverlay: libraryTitleBarOverlay\('dark'\)/);
  assert.match(read('renderer/stash.html'), /class="stash-title-strip"/);
});

test('实验性截图只接受本次主窗口明确确认，取消、换键、关闭和异常均不授权', async () => {
  let change, reply;
  const frame = {
    url: 'app://renderer/map.html',
    executeJavaScript(script) {
      assert.match(script, /反作弊警告/);
      return new Promise(resolve => { reply = resolve; });
    },
  };
  const sender = { mainFrame: frame };
  const event = { sender, senderFrame: frame };
  const settings = { gameScreenshotKey: 'F12' };
  vm.runInNewContext(main.slice(main.indexOf('let screenshotRequest ='), main.indexOf("ipcMain.handle('config:defaults'")), {
    ipcMain: { handle(name, fn) { change = fn; } }, process: { platform: 'win32' }, settings,
    mainWin: { webContents: sender }, screenshotKey: Boolean, saveSettings() {}, broadcast() {},
  });
  assert.equal(await change({ sender: {}, senderFrame: frame }, true), false);
  assert.equal(await change(event, true, 'F11'), false);
  assert.equal(reply, undefined);
  let pending = change(event, true);
  reply(false);
  assert.equal(await pending, false);
  pending = change(event, true);
  settings.gameScreenshotKey = 'F11';
  reply(true);
  assert.equal(await pending, false);
  pending = change(event, true);
  await change(event, false);
  reply(true);
  assert.equal(await pending, false);
  assert.equal(settings.experimentalScreenshotConsent, undefined);
  frame.executeJavaScript = async () => { throw new Error('窗口已关闭'); };
  assert.equal(await change(event, true), false);
  frame.executeJavaScript = async () => true;
  assert.equal(await change(event, true), true);
  assert.equal(settings.experimentalScreenshotConsent, true);
  assert.equal(settings.experimentalScreenshotGuideSeen, true);
});

test('离开确认期间新增截图、切换捕获或进入忙态时保留批次', async () => {
  const questShot = { tab: 'task', stage: 'collecting', files: [{}], captureGeneration: 1 };
  let resolve;
  const mayLeave = vm.runInNewContext(map.slice(map.indexOf('function qsOptions('), map.indexOf('function qsUpdateActions(')) + '\nqsMayLeave', {
    ...require('../renderer/common/recognition-shell'), questShot, state: { cfg: {} },
    appDialog: { confirm: () => new Promise(done => { resolve = done; }) },
  });
  for (const change of [() => questShot.files.push({}), () => questShot.captureGeneration++, () => { questShot.busy = true; }]) {
    const pending = mayLeave('close');
    change();
    resolve(true);
    assert.equal(await pending, false);
  }
  questShot.busy = false;
  const pending = mayLeave('close');
  resolve(true);
  assert.equal(await pending, true);
});

test('等待安装确认时更新目标变化不得继续安装', async () => {
  const state = { update: { ready: true, latest: '1.0.1' } };
  let applied = false;
  const install = vm.runInNewContext(map.slice(map.indexOf('async function onUpdateDownloadClick('), map.indexOf('async function applyMainState(')) + '\nonUpdateDownloadClick', {
    state,
    api: { applyUpdate() { applied = true; } },
    appDialog: { confirm: async () => { state.update = { ready: true, latest: '1.0.2' }; return true; } },
  });
  await install();
  assert.equal(applied, false);
});

function resetFixture() {
  const { loadProgressByMode, serializeByMode } = require('../renderer/common/quest-progress');
  const byMode = loadProgressByMode({});
  const p = byMode.pve;
  p.checked.add('first');
  const quest = { ...p, byMode, progressMode: 'pve', carried: new Set(), hiddenObjectives: new Set() };
  const story = { checked: new Set(['step']), choices: { route: 'a' }, progressMode: 'pve' };
  story.byMode = { pve: { checked: story.checked, choices: story.choices } };
  const status = {}, inventory = {}, cfg = {}, overrides = {};
  const calls = [];
  let answer;
  const api = {
    clearAllQuests: async mode => { calls.push(mode); return { ok: true }; },
    getHideoutLevels: async () => ({ pve: { medstation: inventory.level || 1 } }),
  };
  const ctx = {
    quest, story, questLine: { done: p.done, skip: p.doneSkip, ignored: p.ignored, failed: p.failed },
    serializeByMode, STORY_MODES: ['regular', 'pve', 'pvps'], prestigeEpochs: {}, api,
    state: { cfg }, localStorage: { getItem: () => JSON.stringify(overrides) },
    modeLabel: String, $: () => status, appDialog: { confirm: () => new Promise(resolve => { answer = resolve; }) },
    saveStoryCfg: async () => calls.push('story'), saveQuestCfg: async () => {}, qlRepaintSoon() {}, refreshQuests() {},
  };
  const f = vm.runInNewContext(
    map.slice(map.indexOf('const inventoryChanges ='), map.indexOf('let imeDownloading =')) +
    map.slice(map.indexOf('function serializeStoryByMode('), map.indexOf('function buildStoryIndex(')) +
    '({ clearSettingsQuests, clearSettingsStory, guardReset, inventoryChanges })', ctx);
  return { ...f, status, calls, quest, story, cfg, inventory, overrides, api, respond: ok => answer(ok) };
}

test('清空任务确认期间日志新增、等量替换或目标提交变化均保留，其他模式独立', async () => {
  for (const change of [
    q => q.checked.add('new'),
    q => { q.checked.delete('first'); q.checked.add('new'); },
    q => q.objectiveSubmittedCounts.set('objective', 1),
    q => q.carried.add('key'),
  ]) {
    const f = resetFixture();
    const waiting = f.clearSettingsQuests();
    change(f.quest);
    f.respond(true);
    await waiting;
    assert.deepEqual(f.calls, []);
    assert.match(f.status.textContent, /已保留/);
  }
  const f = resetFixture();
  const waiting = f.clearSettingsQuests();
  f.quest.byMode.regular.checked.add('other');
  f.respond(true);
  await waiting;
  assert.deepEqual(f.calls, ['pve']);
  assert.deepEqual([...f.quest.byMode.regular.checked], ['other']);
});

test('清空剧情时新步骤和同名路线的新选择都令旧确认失效', async () => {
  for (const change of [s => s.checked.add('new'), s => { s.choices.route = 'b'; }]) {
    const f = resetFixture();
    const waiting = f.clearSettingsStory();
    change(f.story);
    f.respond(true);
    await waiting;
    assert.deepEqual(f.calls, []);
    assert.ok(f.story.checked.has('step'));
    assert.match(f.status.textContent, /已保留/);
  }
});

test('转生与设置重置仅核对选中范围，库存、资料库、设施或角色变化均取消', async () => {
  const f = resetFixture();
  for (const [key, change] of [
    ['inventory', () => { f.inventoryChanges.pve = 1; }],
    ['collection', () => { f.overrides.pve = { item: true }; }],
    ['hideout', () => { f.inventory.level = 2; }],
    ['player', () => { f.cfg.playerStatusByMode = { pve: { pmcLevel: 15 } }; }],
  ]) {
    const watch = f.guardReset('pve', { [key]: true }, f.status);
    const ignore = f.guardReset('pve', { story: true }, f.status);
    change();
    assert.equal(await watch(), false, key);
    assert.equal(await ignore(), true);
  }
  f.api.getHideoutLevels = async () => { throw new Error('读取失败'); };
  assert.equal(await f.guardReset('pve', { hideout: true }, f.status)(), false);
});
