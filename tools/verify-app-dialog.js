'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, sleep, waitFor } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');

async function run() {
  const port = Number(process.argv.find(a => a.startsWith('--port='))?.slice(7) || 9548);
  // 端口已占用时不能连接到另一个用户窗口。
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
  const profile = makeProfile('app-dialog-', { autoUpdateCheck: false, experimentalScreenshot: false });
  let app;
  try {
    const result = await launchReady({
      port, userData: profile.userData, logFile: profile.path('electron.log'),
      env: { ...process.env, TAKOV_VERIFY_NO_SCREENSHOTS: '1' },
      match: target => target.url === 'app://renderer/map.html',
    });
    app = result.app;
    const ws = result.target.webSocketDebuggerUrl;
    const ev = expression => evaluate(ws, expression);
    assert.ok(await waitFor(() => ev("!!document.querySelector('#map-select option')"), 30000));
    await ev("document.querySelector('#btn-settings').click()");
    assert.ok(await waitFor(() => ev("document.querySelector('#settings-dialog').open")));
    const check = await ev(`(async () => {
      const el = selector => document.querySelector(selector);
      el('#settings-profile-link').click();
      const reset = el('#settings-hideout-reset');
      reset.focus();
      reset.click();
      const modal = el('#app-dialog:modal');
      const duplicate = await appDialog.confirm('重复请求');
      const box = modal.getBoundingClientRect();
      return {
        only: document.querySelectorAll('#app-dialog').length === 1 && !duplicate,
        correct: modal.textContent.includes('藏身处设施等级全部归零'),
        safe: document.activeElement === modal.querySelector('[data-action=cancel]'),
        themed: getComputedStyle(modal).backgroundColor === getComputedStyle(el('#settings-dialog')).backgroundColor,
        fits: box.width > 0 && box.width <= 440 && box.top >= 0 && box.bottom <= innerHeight,
      };
    })()`);
    assert.deepEqual(check, { only: true, correct: true, safe: true, themed: true, fits: true });
    await cdp(ws, ['keyDown', 'keyDown', 'keyUp'].map((type, index) => ['Input.dispatchKeyEvent',
      { type, autoRepeat: index === 1, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }]));
    assert.ok(await waitFor(() => ev("!document.querySelector('#app-dialog')")), 'Esc 未关闭确认');
    assert.ok(await ev("document.querySelector('#settings-dialog').open"), 'Esc 关闭了下层设置');
    const simulated = await ev(`(async () => {
      const el = selector => document.querySelector(selector);
      const agreed = appDialog.confirm('测试确认');
      appDialog.alert('<i>测试提示</i>');
      el('#app-dialog [data-action=accept]').click();
      const accepted = await agreed;
      const safeText = el('#app-dialog-message').textContent === '<i>测试提示</i>' && !el('#app-dialog i');
      const singleButton = el('#app-dialog').querySelectorAll('button').length === 1;
      el('#app-dialog button').click();
      const declined = appDialog.confirm('测试取消');
      el('#app-dialog [data-action=cancel]').click();
      if (await declined) return false;
      el('#settings-hideout-reset').focus();
      const stale = appDialog.confirm('上层确认期间关闭设置');
      el('#settings-dialog').close();
      el('#app-dialog [data-action=accept]').click();
      return accepted && safeText && singleButton && !(await stale) && !el('#app-dialog');
    })()`);
    assert.ok(simulated);
    console.log('PASS 设置确认、默认取消、Esc 保留下层、重复保护、提示排队与纯文本、样式和尺寸');
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
