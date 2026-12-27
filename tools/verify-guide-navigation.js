'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');

async function run() {
  const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1] || 9476);
  const taskId = '64f3176921045e77405d63b5';
  const profile = makeProfile('guide-navigation-', {
    gameMode: 'pve', miniVisible: true, miniRadar: true, autoDeleteScreenshots: false,
    autoShowMap: false, experimentalScreenshot: false, carryReminder: false, goonAlert: false,
    gameInputSetupDone: true, markerToggles: { extract_scav: true },
    quests: { byMode: { pve: { checked: [taskId] } } },
  });
  let app;
  try {
    // 截图定位只在已进场时生效。只写隔离日志和 1×1 测试文件。
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const logs = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(logs);
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0, 23).replace('T', ' ');
    fs.writeFileSync(path.join(logs, session + ' application_000.log'), [
      'scene preset path:maps/city_preset.bundle rcid:city.scenespreset.asset',
      "TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-123, Side: Usec'",
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94',
      'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg => stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n').join(''));
    const result = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
      match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    const ready = async (expr, label) => assert.ok(await waitFor(() => ev(expr), 18000), label);
    await ready('window.__quest?.dump && window.__quest?.guides && !!window.__view', '任务库未就绪');
    await ev(`window.task = __quest.dump.tasks.find(t => t.id === '${taskId}'); window.spots = task.objectives[0].spots;
      window.el = selector => document.querySelector(selector); window.all = selector => [...document.querySelectorAll(selector)];
      api.selectMap({id: spots[0].map})`);
    await ready('__view.detail?.id === spots[0].map', '街区未就绪');
    await ready('all(".quest-mark-layer .quest-spot").length === 8', '地图应绘制八个点');
    await ev('all(".quest-mark-layer .quest-spot")[1].dispatchEvent(new MouseEvent("click",{bubbles:true}))');
    await ready('all(".quest-point-strip button").length === 8', '导航栏应有八个点');
    assert.equal(await ev('all(".quest-point-section").length'), 8);
    assert.equal(await ev('all("#qc-focus .quest-obj-point:not([hidden])").length'), 3);
    assert.equal(await ev('el(".quest-point-strip [aria-pressed=true]").textContent'), '点位 2');
    await ev('el("#qc-focus .quest-point-toggle").click()');
    assert.equal(await ev('all("#qc-focus .quest-obj-point:not([hidden])").length'), 8);
    await ev('all("#qc-focus .quest-obj-point")[6].click()');
    const aligned = n => `(() => {
      const section = el('.quest-point-section[data-point-index="${n}"]');
      return section.open && Math.abs(section.getBoundingClientRect().top - el('.quest-card-body').getBoundingClientRect().top) < 3 &&
        __view.questFocus?.x === spots[${n-1}].x && el('.quest-point-strip [aria-pressed=true]')?.textContent === '点位 ${n}';
    })()`;
    await ready(aligned(7), '第七段定位偏移');
    assert.ok(await ev('!!el(".quest-point-section.quest-guide-target")'));
    await sleep(400);
    assert.ok(await ev(aligned(7)), '图片加载后定位偏移');
    await ev('el(".quest-point-nav > button").click()');
    assert.equal(await ev('all(".quest-point-section[open]").length'), 0);
    await ev('el(".quest-point-nav > button").click()');
    assert.equal(await ev('all(".quest-point-section[open]").length'), 8);
    await ev('all(".quest-point-strip button")[3].click()');
    await ready(aligned(4), '导航栏切换失败');
    await ev('el(".quest-point-nav > button:last-child").click()');
    assert.equal(await ev('el(".quest-card-body").scrollTop'), 0);
    await ev(`el('#info-close').click();
      if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click();
      window.row = () => el('#quest-list .quest-row[data-task-id="${taskId}"]')`);
    await ready('!!row()', '侧栏未找到任务');
    await ev('row().querySelector(".quest-row-main").click()');
    await ready('!!row().querySelector(".quest-obj-list .quest-point-toggle")', '任务侧栏缺少展开按钮');
    await ev(`row().querySelector('.quest-obj-list .quest-point-toggle').click();
      row().querySelectorAll('.quest-obj-list .quest-obj-point')[7].click()`);
    await sleep(450);
    assert.ok(await ev(aligned(8)), '从任务侧栏打开第八段未贴顶');
    await ev('el("#info-close").click(); el("#btn-settings").click(); el("#settings-profile-link").click()');
    assert.ok(await ev('el("#set-log-prestige").checkVisibility() && el("#nearQuestLimit").checkVisibility()'));
    await ev(`el('#nearQuestLimit').value = '8'; el('#nearQuestLimit').dispatchEvent(new Event('change'));
      el('[data-settings-page=room]').click(); el('[data-settings-panel=room] [data-carry-pref=privateQuests]').click();
      el('[data-settings-page=map]').click(); el('#set-mini-nearest-extract').click(); el('#settings-close').click()`);
    await ready('api.getConfig().then(c => c.privateQuests && c.nearQuestLimit === 8 && c.miniNearestExtract === false)', '设置写入失败');
    const mini = await waitForTarget(port, t => t.url === 'app://renderer/minimap.html');
    assert.ok(mini, '雷达未启动');
    const radar = expr => evaluate(mini.webSocketDebuggerUrl, expr);
    await ready("api.getState().then(s => s.raidRole === 'pmc')", '未识别 PMC 战局');
    assert.equal(await radar("document.querySelectorAll('[data-group=extract_scav]').length"), 0);
    writeShot(profile.shots, { x: 86, z: -11, y: 3 });
    assert.ok(await waitFor(() => radar('!!window.__view?.player && !document.querySelector("#mini-nav-caption").hidden'), 15000), '定位未到达雷达');
    assert.equal(await radar('document.querySelector("#mini-nav").hidden'), true);
    await ev('api.setConfig({miniNearestExtract:true})');
    assert.ok(await waitFor(() => radar('!document.querySelector("#mini-nav").hidden')), '缺少撤离引导');
    await ev('el("#btn-route").click(); el("#route-exit-only").click()');
    await ready('api.getState().then(s => s.localRoute?.points.length === 2)', '仅撤离应直达终点');
    const spot = await ev('(({x,y,z}) => ({x,y,z}))(spots[0])');
    writeShot(profile.shots, spot);
    await ready('api.getState().then(s => !!s.miniGuide?.src)', '近点没有对应攻略图');
    const showing = 'document.querySelector("#mini-guide").hidden === false && document.querySelector("#mini-guide-image").naturalWidth > 0';
    assert.ok(await waitFor(() => radar(showing)), '攻略图片加载失败');
    assert.ok(await radar('!document.querySelector("#mini-guide-marker").hidden'), '未绘制刷点位置');
    for (const [miniSize, miniGuideSize, miniGuidePosition] of [[180,40,'left'], [180,88,'bottom'], [320,54,'top'], [320,78,'top']]) {
      await ev('api.setConfig(' + JSON.stringify({miniSize,miniGuideSize,miniGuidePosition}) + ')');
      assert.ok(await waitFor(() => radar(`(() => {
        const panel = document.querySelector('#mini-guide');
        const rect = panel.getBoundingClientRect();
        return Math.abs(innerWidth - ${miniSize}) <= 1 && Math.abs(rect.width / innerWidth - ${miniGuideSize}/100) < .01 &&
          (${miniGuideSize} !== 78 || (rect.bottom <= innerHeight / 2 - 8 && panel.querySelector('img').clientWidth > 235)) &&
          panel.dataset.position === '${miniGuidePosition}' && rect.top >= 0 && rect.bottom <= innerHeight &&
          rect.left >= 0 && rect.right <= innerWidth && panel.scrollWidth <= panel.clientWidth &&
          [...panel.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight);
      })()`)), '雷达边界尺寸裁剪了刷点提示 ' + [miniSize,miniGuideSize,miniGuidePosition].join('/'));
    }
    await ev("api.setConfig({miniGuidePosition:'right',miniGuideSize:65,miniGuidePrev:false,miniSpawnRadius:150})");
    assert.ok(await waitFor(() => radar(`(() => {
      const card = document.querySelector('#mini-guide'), rect = card.getBoundingClientRect();
      return card.dataset.position === 'right' && Math.abs(rect.width / innerWidth - .65) < .01 &&
        card.querySelector('[data-command=guide-prev]').hidden &&
        !card.querySelector('[data-command=guide-point]').disabled && card.scrollWidth <= card.clientWidth;
    })()`)), '攻略图位置、宽度、按钮未联动');
    await ev("api.setConfig({miniGuidePrev:true})");
    assert.ok(await waitFor(() => radar("!!document.querySelector('[data-command=guide-prev]:enabled:not([hidden])')")),
      '上一图按钮没有恢复');
    const current = () => ev('api.getState().then(s => s.miniGuide?.spawnKey)');
    const first = await current();
    const index = () => ev('api.getState().then(s => s.miniGuide?.index)');
    const initial = await index();
    await radar("document.querySelector('[data-command=guide-next]').click()");
    assert.ok(await waitFor(async () => (await index()) !== initial), '下一图未切换');
    await radar("document.querySelector('[data-command=guide-prev]').click()");
    assert.ok(await waitFor(async () => (await index()) === initial), '上一图未恢复');
    await radar("document.querySelector('[data-command=guide-point]').click()");
    assert.ok(await waitFor(async () => { const key = await current(); return key && key !== first; }), '换点失败');
    const second = await current();
    await radar("document.querySelector('[data-command=guide-inspect]').click()");
    assert.ok(await waitFor(async () => (await current()) !== second), '本局已搜未更新');
    assert.ok(await ev("task.objectives.every(o => !__quest.completedObjectives.has(o.id))"), '已搜不应完成任务');
    await ev("el('#raid-role').value = 'scav'; el('#raid-role').dispatchEvent(new Event('change'))");
    await ready("api.getState().then(s => s.raidRole === 'scav' && !s.miniGuide)", '手动 Scav 未生效');
    assert.ok(await waitFor(() => radar('document.querySelector("#mini-guide").hidden')), 'Scav 仍显示 PMC 攻略图');
    await ev("el('#raid-role').value = ''; el('#raid-role').dispatchEvent(new Event('change'))");
    await ready("api.getState().then(s => s.raidRole === 'pmc' && !s.raidRoleOverride)", '恢复自动身份失败');
    console.log('PASS 雷达刷点位置与图片、调整位置和宽度、隐藏按钮、换点、已搜和本局身份');
    console.log('PASS 街区八点、攻略导航和滚动、设置分区和写入、雷达引导开关及仅撤离路线');
  } catch (error) {
    if (app) console.error(profile.read('app.log').split('\n').filter(l => /raid|场景|map switch|shots|watcher|LogEvent|地图|进图/.test(l)).slice(-9).join('\n'));
    throw error;
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
