'use strict';

const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');
const defaults = require('../renderer/common/field-contract');

async function run() {
  const profile = makeProfile('settings-discovery-', {
    gameInputSetupDone: true, autoUpdateCheck: false, autoShowMap: false, miniVisible: false,
    goonAlert: false, minimizeToTray: false, gameImeGuard: false, ...defaults,
  });
  let app;
  try {
    const requested = Number(process.argv.find(s => s.startsWith('--port='))?.split('=')[1]) || 9491;
    const result = await launchReady({ port: await nextFreePort(requested), userData: profile.userData,
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    const ready = expr => waitFor(async () => (await ev(expr)) === true, 12000);
    // __settings 在模块求值时即存在。等待 init 读完配置并绑定工具栏，避免冷启动漏掉首次点击。
    assert.ok(await ready("!!window.__settings && !!document.querySelector('#map-select option')"));
    await ev(`window.el = s => document.querySelector(s);
      window.findSetting = text => {
        const box = el('#settings-search');
        box.focus();
        box.value = text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
      };
      window.searchKey = key => el('#settings-search').dispatchEvent(new KeyboardEvent('keydown',
        { bubbles: true, cancelable: true, key }));
      el('#btn-settings').click();`);
    assert.ok(await ready("el('#settings-dialog').open"));
    assert.equal(await ev(`(() => {
      el('[data-settings-link=field]').click();
      const page = el('[data-settings-panel=field]');
      const active = Object.entries(${JSON.stringify(defaults)}).every(([k, enabled]) =>
        el('#set-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()))?.checked === enabled);
      return !page.hidden && active &&
        page.scrollWidth <= page.clientWidth + 1;
    })()`), true);
    assert.equal(await ev(`(() => {
      const h = el('#set-flea-ledger').closest('section').querySelector('h3');
      if (!h.closest('section').classList.contains('collapsed')) h.click();
      el('[data-settings-page=general]').click();
      findSetting('账本');
      searchKey('Enter');
      return document.activeElement === el('#set-flea-ledger') && el('#set-flea-ledger').checked &&
        !el('[data-settings-panel=field]').hidden && el('#settings-hits').hidden;
    })()`), true);
    assert.equal(await ev(`(() => {
      findSetting('截图');
      const first = el('#settings-search').getAttribute('aria-activedescendant');
      searchKey('ArrowDown');
      const next = el('#settings-search').getAttribute('aria-activedescendant');
      searchKey('Escape');
      return !!first && next !== first && el('#settings-dialog').open && el('#settings-hits').hidden;
    })()`), true);
    await ev("findSetting('价格原因'); searchKey('Enter'); el('#set-price-reasons').click()");
    assert.ok(await ready("api.getConfig().then(c=>c.priceReasons === false)"));
    await ev("el('#set-price-reasons').click(); el('#f3-compact').click()");
    assert.ok(await ready("api.getConfig().then(c=>c.priceReasons && c.f3Display.compact === false)"));
    await ev("el('#f3-compact').click(); findSetting('S1'); searchKey('Enter'); el('#set-legacy-pass-points').click()");
    assert.ok(await ready('api.getConfig().then(c=>c.legacyPassPoints === false)'));
    assert.equal(await ev(`(() => {
      el('#settings-dialog').close(); el('#btn-settings').click();
      findSetting('日志路径'); searchKey('Enter');
      return document.activeElement === el('#set-logs') && !el('#set-legacy-pass-points').checked;
    })()`), true);
    const issues = await ev(`(() => {
      const errors = [];
      const size = () => [el('#settings-dialog').offsetWidth,el('#settings-dialog').offsetHeight].join('x');
      const original = size();
      const all = el('#settings-fold-all');
      for (const tab of document.querySelectorAll('[data-settings-page]')) {
        tab.click();
        const page = el('[data-settings-panel]:not([hidden])');
        const cards = [...page.querySelectorAll('.settings-card')];
        if (!page.offsetWidth || page.querySelector('[data-settings-panel]')) errors.push(tab.textContent + ' 页签嵌套');
        if (!cards.length || cards.some(c => !c.querySelector(':scope > h3.sec-toggle'))) errors.push(tab.textContent + ' 不能折叠');
        if (all.textContent === '收起本页') all.click();
        if (!cards.every(c => c.classList.contains('collapsed') && !c.querySelector('.settings-card-reset')?.offsetHeight)) errors.push(tab.textContent + ' 恢复默认');
        if (size()!==original) errors.push(tab.textContent+' 折叠时改变窗口尺寸');
        all.click();
        if (size()!==original) errors.push(tab.textContent+' 展开时改变窗口尺寸');
        if (cards.some(c => c.classList.contains('collapsed')) || page.scrollWidth > page.clientWidth + 2) errors.push(tab.textContent + ' 展开或溢出 ' + page.scrollWidth + '/' + page.clientWidth);
        all.click();
      }
      return errors;
    })()`);
    assert.deepEqual(issues, [], '各页固定尺寸、按页开合且无水平溢出');
    await ev("el('[data-settings-page=general]').click();el('[data-handbook=game]').click()");
    assert.ok(await ready("el('#about-dialog').open && el('#settings-handbook').open && el('#manual-game').open"),'问号直达截图设置手册');
    await ev("el('#about-ok').click()");
    assert.equal(await ev("el('#settings-dialog').open && !el('#about-dialog').open"),true,'查看手册后回到原设置');
    for (const [phrase, id] of [['雷达攻略图透明度','set-mini-guide-opacity'], ['匹配时打开','set-auto-show-map'],
      ['手动截图后','set-shot-reset'], ['队友任务数','set-hide-peer-map-counts'], ['定位后自动居中','set-mini-auto-center']]) {
      assert.equal(await ev(`(() => {
        findSetting('${phrase}'); searchKey('Enter');
        const target = el('#${id}');
        return document.activeElement===target && !!target.getClientRects().length && !target.closest('.collapsed, details:not([open])');
      })()`), true, phrase);
    }
    console.log('PASS 设置跨页搜索、各分区批量开合、键盘导航、开关回读');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
