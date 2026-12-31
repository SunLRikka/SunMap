'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { fixture, png } = require('../test/handover-fixture');

async function run() {
  const port = Number(process.argv.find(x => x.startsWith('--port='))?.split('=')[1] || 9528);
  const samples = process.argv.filter(x => x.startsWith('--sample=')).map(x => fs.readFileSync(x.slice(9)));
  if (!samples.length) samples.push(png(fixture()));
  const profile = makeProfile('handover-', { gameMode: 'pve', gameInputSetupDone: true, autoUpdateCheck: false,
    carryReminder: false, autoDeleteScreenshots: true, ocrEnabled: true, backpackValueEnabled: false });
  let app;
  const shot = (index, bytes) => {
    const dest = path.join(profile.shots, '2026-12-31[20-10]_' + index + '.00, 2.62, 7.05_0.13296, -0.78049, 0.17755, 0.58450 (0).png');
    fs.writeFileSync(dest, bytes);
    return dest;
  };
  try {
    const started = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
      env: { ...process.env, TAKOV_VERIFY_QUIET: '1', TAKOV_USER_DATA: profile.userData },
      match: t => t.url === 'app://renderer/map.html' });
    app = started.app;
    if (started.degraded) console.log('验收使用兼容启动参数', started.degraded);
    const ev = expr => evaluate(started.target.webSocketDebuggerUrl, expr);
    const click = sel => ev('document.querySelector(' + JSON.stringify(sel) + ').click()');
    assert.ok(await waitFor(() => ev('!!window.__quest?.dump'), 15000));
    const first = shot(1, samples[0]);
    const hud = await waitForTarget(port, t => t.url.endsWith('/backpack-value-overlay.html'), 16000);
    assert.ok(hud, '局外带坐标截图未显示估价');
    const overlay = expr => evaluate(hud.webSocketDebuggerUrl, expr);
    assert.ok(await waitFor(() => overlay('!!document.querySelector("#handover-list [data-advice]")'), 5000));
    const text = await overlay('document.querySelector("#handover-list").textContent');
    console.log('PASS 快捷截图', text);
    assert.match(text, /PVE/);
    assert.ok(fs.existsSync(first));
    await overlay('document.querySelector("#dismiss").click()').catch(() => {});
    await click('#quest-shot-add');
    assert.ok(await waitFor(() => ev('!!document.querySelector("#qs-tab-handover:not(:disabled)")'), 6000));
    await click('#qs-tab-handover');
    assert.ok(await waitFor(() => ev('api.questShotState().then(s=>s.mode==="handover" && !!s.live)'), 5000));
    const originals = samples.map((bytes, i) => shot(i + 2, bytes));
    assert.ok(await waitFor(() => ev('api.questShotState().then(s=>s.files.length===' + samples.length + ')'), 7000));
    await click('.qs-actions [data-action=scan]');
    assert.ok(await waitFor(() => ev('!!document.querySelector(".qs-actions [data-action=apply]:not(:disabled)")'), 18000));
    const results = await ev('[...document.querySelectorAll("#qs-status .handover-result")].map(e=>e.textContent)');
    assert.equal(results.length, samples.length);
    for (const text of results) {
      console.log('PASS 独立核对', text);
      assert.match(text, /本页 \d+ 件/);
      assert.doesNotMatch(text, /未认出物品/);
    }
    assert.equal(await ev('document.querySelector("#qs-tab-task").disabled'), true);
    await click('.qs-actions [data-action=apply]');
    assert.ok(await waitFor(() => ev('!!document.querySelector(".qs-actions [data-action=clear]")'), 2000));
    await click('.qs-actions [data-action=close]');
    assert.ok(await waitFor(() => ev('api.questShotState().then(s=>!s.active)'), 3000));
    for (const [index, file] of originals.entries()) assert.ok(fs.readFileSync(file).equals(samples[index]));
    console.log('PASS 核对锁定、已核对、关闭和原件保留');
  } catch (error) {
    console.error(profile.read('app.log').split('\n').filter(line => /handover|quest-shot|\[shots\]/.test(line)).slice(-10));
    throw error;
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
