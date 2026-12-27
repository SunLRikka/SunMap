'use strict';

// 两次启动使用同一隔离档，覆盖 settings.json 和资料库 localStorage 两条路径。
const fs = require('node:fs');
const { createReport, makeProfile } = require('./lib/suite');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { nextFreePort } = require('./verify-all');
const report = createReport('设置重启回读');
const fields = [
  ['operations', 'showOperations', false, true],
  ['mini-spawn-radius', 'miniSpawnRadius', 50, 87],
  ['key-highlight', 'keyHighlightSec', 12, 23],
  ['raid-shot-window', 'raidShotWindowSec', 5, 8],
  ['mini-spawn-guide', 'miniSpawnGuide', false, true],
  ['always-show-import', 'alwaysShowImport', false, true],
  ['prefer-flare', 'extractPreferences.greenFlare', false, true],
  ['prefer-red-rebel', 'extractPreferences.redRebel', false, true],
  ['prefer-no-backpack', 'extractPreferences.noBackpack', false, true],
  ['prefer-factory-key', 'extractPreferences.factoryKey', false, true],
];

async function run(profile, restart) {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 9468);
  const { app, target } = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
    match: t => t.url.endsWith('/map.html') });
  const exec = expr => evaluate(target.webSocketDebuggerUrl, expr);
  try {
    if (!await waitFor(() => exec('!!(window.__settings && window.__quest && window.api)'), 30000)) throw Error('主图未就绪');
    if (await exec('window.api.getConfig().then(c => c.logsPath)') !== profile.logs) throw Error('配置目录不符');
    await exec("document.querySelector('#btn-settings').click()");
    if (!await waitFor(() => exec("document.querySelector('#settings-dialog').open"))) throw Error('设置未打开');
    await exec("document.querySelector('[data-settings-page=hotkeys]').click()");
    const hotkey = async (code, key) => exec(`(() => {
      document.querySelector('#set-ocr-capture').click();
      document.querySelector('#set-ocr-hotkey').dispatchEvent(new KeyboardEvent('keydown', {
        code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true, cancelable: true
      }));
    })()`);
    if (!restart) {
      await hotkey('F6', 'F6');
      report.check('冲突提示具体用途并保留 F3', await waitFor(() => exec(`document.querySelector('#hotkey-conflict').textContent.includes('小地图') &&
        document.querySelector('#set-ocr-hotkey').value === 'F3'`)));
      await hotkey('NumpadMultiply', '*');
    }
    report.check('小键盘乘号与用途' + (restart ? '重启回读' : '改绑'), await waitFor(() => exec(`
      document.querySelector('#hotkey-board [data-key="nummult"]')?.title.includes('查价') &&
      document.querySelector('#set-ocr-hotkey').value === 'nummult'`)));
    const result = await exec(`(() => {
      const $ = sel => document.querySelector(sel);
      const values = {};
      for (const [id, key, , changed] of ${JSON.stringify(fields)}) {
        const el = $('#set-' + id);
        const page = el.closest('[data-settings-panel]').dataset.settingsPanel;
        $('[data-settings-page="' + page + '"]').click();
        const fold = el.closest('details');
        if (fold && !fold.open) fold.querySelector('summary').click();
        if (el.disabled || !el.getClientRects().length) throw Error(id + ' 不可用');
        values[key] = el.type === 'checkbox' ? el.checked : el.valueAsNumber;
        if (${restart}) continue;
        if (el.type === 'checkbox') el.click();
        else { el.value = changed; el.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      const fir = [...$('#f3-fields').children].find(el => el.textContent.includes('低难度任意带√')).querySelector('input');
      const peers = [...$('#f3-fields').children].find(el => el.textContent.includes('队友已接')).querySelector('input');
      values.peers = peers.checked;
      if (!${restart}) peers.click();
      values.easyFir = fir.checked;
      if (!${restart}) fir.click();
      $('#settings-close').click();
      values.searchAll = $('#quest-search-all').checked;
      if (!${restart}) $('#quest-search-all').click();
      return values;
    })()`);
    const label = restart ? '重启' : '初始';
    for (const [, key, initial, changed] of fields) {
      report.check(label + ' ' + key, result[key] === (restart ? changed : initial), result[key]);
    }
    report.check(label + ' F3 队友需求', result.peers === restart);
    report.check(label + ' F3 与任务搜索', result.easyFir === !restart && result.searchAll === restart);
    await exec("window.api.openLibrary({tab: 'craft'})");
    const lib = await waitForTarget(port, t => t.url.endsWith('/library.html'));
    const selector = 'document.querySelector(\'[data-act="only-flea-materials"]\')';
    if (!lib || !await waitFor(() => evaluate(lib.webSocketDebuggerUrl, '!!' + selector), 15000)) throw Error('材料筛选未就绪');
    report.check(label + ' 资料库材料筛选', await evaluate(lib.webSocketDebuggerUrl, selector + '.checked') === restart);
    if (!restart) await evaluate(lib.webSocketDebuggerUrl, selector + '.click()');
    report.check('配置写盘', await waitFor(() => {
      const c = JSON.parse(profile.read('settings.json'));
      return fields.every(([, key, , changed]) => key.split('.').reduce((v, k) => v?.[k], c) === changed) && c.f3Display.easyFir === false && c.quests.searchAll;
    }));
    await exec('setTimeout(() => window.close(), 100)');
    if (!await waitFor(() => !app.alive, 10000)) throw Error('隔离实例未正常退出');
  } finally {
    if (app.alive) app.kill();
    await sleep(500);
  }
}

async function main() {
  const profile = makeProfile('sunmap-settings-roundtrip-', { gameInputSetupDone: true, autoUpdateCheck: false });
  try {
    await run(profile, false);
    await run(profile, true);
  } finally {
    profile.cleanup();
    report.check('隔离目录已清理', !fs.existsSync(profile.userData));
  }
}
main().catch(error => report.check('验收执行', false, error.stack)).finally(() => report.finish());
