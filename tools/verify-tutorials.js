'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, sleep, screenshot, targets } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');

async function run() {
  const port = Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1] || 9465);
  const dir = process.env.SUNMAP_GUIDE_SHOTS;
  const profile = makeProfile('tutorial-', { gameInputSetupDone: false, gameScreenshotKey: 'PrintScreen',
    autoUpdateCheck: false, experimentalScreenshot: false, autoShowMap: false, carryReminder: false,
    gameMode: 'pve', goonAlert: false, miniRadar: true, markerToggles: {}, ocrEnabled: true });
  let app;
  try {
    // 截图定位只在已进场时生效。只写隔离日志和 1×1 测试文件。
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const logs = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(logs);
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0, 23).replace('T', ' ');
    fs.writeFileSync(path.join(logs, session + ' application_000.log'), [
      'Session mode: Pve',
      'scene preset path:maps/customs_preset.bundle rcid:bigmap.scenespreset.asset',
      "TRACE-NetworkGameCreate profileStatus: 'Location: bigmap, Sid: server-raid-123, Side: Usec'",
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94',
      'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg => stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n').join(''));
    const notices = path.join(logs, session + ' push-notifications_000.log');
    fs.writeFileSync(notices, '');
    const notifyTask = (id, type, suffix) => {
      const eventId = 'tutorial-' + type;
      fs.appendFileSync(notices, JSON.stringify({
        type: 'new_message', eventId, dialogId: '54cb50c76803fa8b248b4571',
        message: { type, dt: Math.floor(Date.now() / 1000), _id: eventId,
          templateId: id + ' ' + suffix, text: 'quest started', hasRewards: type === 12 },
      }, null, 2) + '\n');
    };
    const shots = profile.path('Screenshots');
    fs.renameSync(profile.shots, shots);
    const config = JSON.parse(profile.read('settings.json'));
    fs.writeFileSync(profile.path('settings.json'), JSON.stringify({ ...config, screenshotsPath: shots }));
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    const instance = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
      env, match: t => t.url === 'app://renderer/map.html' });
    app = instance.app;
    const ws = instance.target.webSocketDebuggerUrl;
    const ev = expr => evaluate(ws, expr);
    const ready = async exp => assert.ok(await waitFor(() => ev(exp), 18000, 140), exp);
    const click = async sel => { await ev('el(' + JSON.stringify(sel) + ').click()'); await sleep(280); };
    const size = (width, height, deviceScaleFactor = 1) => cdp(ws, [
      ['Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }]]);
    const snap = async (name, sel) => {
      if (!dir) return;
      await sleep(380);
      // 仅取隔离实例，禁止把目录、身份和网络信息带入公开素材。
      await ev(`for (const [id, example] of Object.entries({'setup-logs':'…\\\\build\\\\Logs','setup-shots':'…\\\\Screenshots',
        'set-logs':'…\\\\build\\\\Logs','set-shots':'…\\\\Screenshots'})) el('#'+id).value=example;`);
      const rect = sel && await ev(`(() => {const r=el('${sel}').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`);
      console.log(name, rect);
      if (rect) fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(rect));
      await screenshot(ws, path.join(dir, name + '.png'), 6500);
    };
    await size(1920,1080);
    await ev('window.el = s => document.querySelector(s); window.all = s => [...document.querySelectorAll(s)]');
    await ready('el("#game-input-setup").open && el("#setup-readable").classList.contains("ready") && window.__quest?.dump');
    await snap('setup','#game-input-setup');
    await size(820,650,1.25);
    assert.ok(await ev('el("#game-input-setup").scrollWidth <= el("#game-input-setup").clientWidth + 1'));
    await click('#setup-later');
    await ready('!el("#game-input-banner").classList.contains("hidden")');
    await click('#game-input-settings');
    await size(1920,1080);
    await click('#setup-confirm');
    await ready('!el("#game-input-setup").open');
    await ready('__view.detail?.key === "customs"');
    await snap('map');
    writeShot(shots, { x: 85.35, y: 3.2, z: -29.75 });
    await ready('api.getState().then(s=>s.position?.x === 85.35)');
    await snap('located','#st-shot');
    await click('#tutorial-entry');
    await snap('lessons','#tutorial-dialog');
    for (const id of ['setup','tasks','scan','carry','story','price']) {
      await click('#lesson-' + id);
      await ready('el(".learn-shot").naturalWidth > 0');
      assert.ok(await ev('el(".learn-shot").alt.length > 0'));
      if (id === 'tasks') await snap('lesson','#tutorial-dialog');
      await click('#tutorial-detail .learn-buttons button:first-child');
    }
    await click('#lesson-tasks');
    await click('#tutorial-detail .learn-primary');
    await ready('!!el(".learn-tip") && !el(".learn-ring").hidden');
    await snap('guide','#quest-q');
    await ev("el('#quest-q').value='油料快车'; for (const type of ['input','change']) el('#quest-q').dispatchEvent(new Event(type,{bubbles:true}))");
    await ready('el(".learn-tip")?.dataset.step === "1"');
    await click('.learn-tip button:first-child');
    assert.equal(await ev('el(".learn-tip").dataset.step'), '0');
    await click('.learn-tip .learn-primary');
    await click('.learn-tip button:nth-child(2)');
    assert.ok(await ev('!el(".learn-tip") && !el(".learn-ring")'));
    await click('#tutorial-entry');
    assert.match(await ev('el("#tutorial-detail h3").textContent'), /搜索全部/);
    await click('#tutorial-detail .learn-primary');
    if (!await ev('el("#quest-search-all").checked')) await click('#quest-search-all');
    await ready('!!el(".quest-check-hit input")');
    await ready('el(".learn-tip")?.dataset.step === "2"');
    await snap('search','#quest-list');
    // 用真实通知路径验收，避免教程把已自动接取的任务教成再次手动勾选。
    const taskId = await ev('window.__quest.dump.tasks.find(t => t.name === "油料快车").id');
    assert.match(taskId, /^[a-f0-9]{24}$/);
    const row = '.quest-row[data-task-id="' + taskId + '"]';
    const selected = 'el(' + JSON.stringify(row) + ')';
    await ready(selected + ' && !' + selected + '.classList.contains("checked")');
    notifyTask(taskId, 10, 'description');
    await ready(selected + '?.classList.contains("checked")');
    await ready('el(".learn-tip").textContent.includes("已接取，无需补勾")');
    await click('.learn-tip .learn-primary');
    await ready('el(".learn-tip")?.dataset.step === "3"');
    await click('.quest-row.checked .quest-row-name');
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
    await snap('tasks','.quest-row.checked');
    await snap('marked');
    await click('#qcarry-details-open');
    await ready('!!el("#qcarry-details-body .carry-name")');
    await snap('carry','#qcarry-details');
    await ev('el("#qcarry-details").close()');
    await click('#story-open');
    await ready('!!el(".story-card")');
    await snap('chapters','#story-dialog');
    await click('.story-card');
    await snap('story','#story-dialog');
    await click('#story-close');
    await click('#quest-shot-add');
    await ready('el("#quest-shot-dialog").open');
    await snap('single','#quest-shot-dialog');
    await click('#qs-tab-auto');
    await snap('scan','#quest-shot-dialog');
    await click('#qs-tab-stash');
    await snap('stash','#quest-shot-dialog');
    await click('#quest-shot-dialog [data-action="close"]');
    await ready('!el("#quest-shot-dialog").open');
    await click('#btn-settings');
    await click('[data-settings-page="general"]');
    await snap('price','#set-features');
    await click('[data-settings-page="room"]');
    await snap('room','[data-settings-panel="room"]');
    await click('#settings-close');
    await click('#btn-route');
    await snap('route');
    await click('#btn-mini');
    if (dir) {
      const mini = (await targets(port)).find(t => t.url.endsWith('/minimap.html'));
      if (mini) { await sleep(800); await screenshot(mini.webSocketDebuggerUrl, path.join(dir, 'mini.png'), 5500); }
    }
    const inGuide = async (id, selector) => {
      await click('#btn-about');
      await click('#about-tutorials');
      await click('#lesson-' + id);
      await click('#tutorial-detail .learn-primary');
      await ready('el(".learn-tip")?.dataset.lesson === "' + id + '" && !el(".learn-ring").hidden');
      if (id === 'carry') await ev('el("#map-select").dispatchEvent(new Event("change",{bubbles:true}))');
      else if (id === 'setup') {
        assert.ok(await ev('el("#setup-coordinate").classList.contains("ready")'));
        await click('.learn-tip .learn-primary');
      } else await click(selector);
      await ready('el(".learn-tip")?.dataset.step === "1"');
      await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
      assert.ok(await ev('!el(".learn-ring") && !el(".learn-tip")'));
    };
    await inGuide('setup');
    await click('#setup-later');
    await inGuide('carry');
    await size(1100,720,1.25);
    await inGuide('price','#btn-settings');
    await click('#settings-close');
    await size(1920,1080);
    await inGuide('story','#story-open');
    await click('#story-close');
    await inGuide('scan','#quest-shot-add');
    await click('#quest-shot-dialog [data-action="close"]');
    await ready('!el("#quest-shot-dialog").open');
    notifyTask(taskId, 12, 'successMessageText');
    await ready('window.__questLine.done.has("' + taskId + '") && !window.__quest.checked.has("' + taskId + '")');
    await click('#btn-about');
    await snap('about','#about-dialog');
    await click('#about-tutorials');
    await click('#tutorial-sources');
    assert.ok(await ev('el("#about-sources").open && el("#about-dialog").open'));
    await click('#about-tutorials');
    await click('#tutorial-skip');
    await click('#btn-about');
    await click('#about-tutorials');
    assert.equal(await ev('all("#tutorial-list .learn-card").length'), 6);
    await click('#tutorial-close');
    assert.ok(await ev('el("#tutorial-entry").hidden && !el("#tutorial-dialog").open'));
    console.log('PASS 新手设置、六节图解、跟做、回退、暂停续学、致谢与兼容');
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
