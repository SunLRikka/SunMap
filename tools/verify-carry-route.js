'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function run() {
  const base = Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1] || 9478);
  const tasks = require('../data/quests-dump.json').tasks;
  const ids = ['兽医也是医', '芭蕾舞者'].map(name => tasks.find(t => t.name === name).id);
  const profile = makeProfile('carry-route-', {
    autoUpdateCheck: false, gameInputSetupDone: true, gameMode: 'pve', carryReminder: false, autoShowMap: false,
    experimentalScreenshot: false, goonAlert: false, minimizeToTray: false, miniVisible: true, miniRadar: true,
    prestigeByMode: { pve: { prestigeLevel: 2 } },
    quests: { checkedOnly: true, taskColors: true, byMode: { pve: { checked: ids } } },
  });
  let app;
  try {
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const dir = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(dir);
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0,23).replace('T',' ');
    fs.writeFileSync(path.join(dir, session + ' application_000.log'), [
      'scene preset path:maps/city_preset.bundle rcid:city.scenespreset.asset',
      "TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-carry, Side: Usec'",
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94', 'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg => stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n').join(''));
    for (const restart of [false, true]) {
      const port = await nextFreePort(base);
      const result = await launchReady({ port, userData: profile.userData,
        args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
      app = result.app;
      const ev = expr => evaluate(result.target.webSocketDebuggerUrl,expr);
      const ready = async (expr,label) => assert.ok(await waitFor(() => ev(expr),12000),label);
      await ready("window.__view?.detail?.key === 'streets-of-tarkov' && window.__quest?.dump && __quest.checked.size === 2", '街区或已接任务未就绪');
      await ev(`window.el = s => document.querySelector(s);
        window.all = s => [...document.querySelectorAll(s)];
        window.row = () => el('.quest-row[data-task-id="${ids[0]}"]');
        window.tile = () => all('#qcarry-body .qcarry-chip').find(t => t.dataset.tasks.includes('兽医也是医'));
        window.openCarry = () => tile().dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true,clientX:100,clientY:220}));
        window.detailOpen = () => { if (!row().querySelector('.quest-detail')) row().querySelector('.quest-row-name').click(); };
        if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()`);
      await ready('!!row()?.querySelector(".quest-task-skip")', '任务参与选择未出现');
      if (!restart) {
        await ready('!!tile()', 'X 光检查室钥匙未出现');
        assert.ok(await ev(`(() => {
          const owner = tile().parentElement;
          owner.dispatchEvent(new PointerEvent('pointerenter',{clientX:100,clientY:150}));
          owner.dispatchEvent(new PointerEvent('pointermove',{clientX:120,clientY:180}));
          const p = el('.carry-pop').getBoundingClientRect();
          openCarry();
          const badge = el('.carry-pop.interactive .carry-task .quest-row-color.show');
          const strip = row().querySelector('.quest-row-color.show');
          return p.x === 132 && p.y === 192 && !!badge?.dataset.number && badge.dataset.number === strip?.textContent &&
            badge.style.backgroundColor === strip.style.backgroundColor;
        })()`), '简述未跟随鼠标或来源任务编号颜色不一致');
        await ev("el('.carry-pop .carry-skip').click()");
        await ready('!tile() && __quest.hiddenObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate', '物品跳过应仅作用于本人对应子目标');
        await ev("el('#qc-inactive').click()");
        await ready('all(".quest-row").length === 1 && row()?.querySelector(".quest-pause").textContent === "恢复本局"', '临时跳过未进入恢复列表');
        await ev("row().querySelector('.quest-pause').click()");
        await ready('!row() && !!tile()', '恢复后清单或筛选未更新');
        await ev("el('#qc-inactive').click(); openCarry(); all('.carry-pop label').find(l => l.textContent.includes('局里搜')).querySelector('input').click()");
        await ready('!!el(".qcarry-packed [data-search=true]") && __quest.carried.size === 0', '局里搜未移出待带或被当作真持钥');
        writeShot(profile.shots, { x: 86, z: -11, y: 3 });
        await ready('!!__view.player', '测试定位未生效');
        await ev("if (!el('#btn-route').classList.contains('active')) el('#btn-route').click()");
        await ready('el("#route-status").textContent.includes("搜钥匙")', '顺路未先导航到钥匙刷点');
        const mini = await waitForTarget(port, t => t.url === 'app://renderer/minimap.html');
        assert.ok(mini, '雷达未启动');
        const radar = expr => evaluate(mini.webSocketDebuggerUrl, expr);
        const label = 'document.querySelector("#mini-nav-info").textContent';
        assert.ok(await waitFor(() => radar(label + '.includes("下一站 搜钥匙")')), '雷达未显示找钥匙站名');
        const first = await ev('api.getState().then(s => s.localRoute.points[1])');
        await ev("el('#route-inspect').click()");
        await ready(`api.getState().then(s => {const p = s.localRoute.points[1]; return p.label.includes('搜钥匙') && (p.x !== ${first.x} || p.z !== ${first.z})})`, '排查后未切到另一刷点');
        await ev("el('#route-complete').click()");
        await ready(`api.getState().then(s => {
          const p = s.localRoute.points[1];
          return __quest.carried.size === 1 && p.label.includes('去开门') && __view.markersOfGroup('lock',true)
            .some(m => Math.hypot(m.x - p.x, m.z - p.z) < 0.01 && __quest.keyRoutes[0].ids.includes(m.keyId));
        })`, '确认持钥后未导航到对应门锁');
        assert.ok(await waitFor(() => radar(label + '.includes("下一站 去开门")')), '雷达仍显示上个目标');
        // 取当前真实路线，加一个雷达视野内的本机入口。只验屏幕上的线段，不写入口到本机存储。
        await ev(`api.getState().then(s => {
          const [start, door] = s.localRoute.points;
          const entrancePoint = {x:start.x-15, y:start.y, z:start.z+12};
          __view.setRoute({points:[start, {...door, entrancePoint}]}, {mode:'terrain'});
        })`);
        const bends = 'document.querySelector("#mini-nav-line").points.numberOfItems';
        assert.ok(await waitFor(() => radar(bends + ' >= 3')), '雷达没有复用本机入口折线');
        await ev("el('#btn-settings').click(); el('[data-settings-page=map]').click(); el('#set-mini-route-terrain').click()");
        assert.ok(await waitFor(() => radar(bends + ' === 2')), '关闭雷达折线没有切回直线');
        await ev("el('#set-mini-route-terrain').click(); el('#settings-close').click()");
        assert.ok(await waitFor(() => radar(bends + ' >= 3')), '重新开启雷达折线未生效');
        await ev("el('#route-inspect').click()");
        await ready('!el("#route-status").textContent.includes("去开门")', '到门口未恢复任务顺路');
        await ev("el('#route-clear').click(); detailOpen()");
        await ready('!!row().querySelector(".quest-obj-actions .quest-pause")', '子目标无暂停入口');
        await ev("row().querySelector('.quest-obj-actions .quest-pause').click()");
        await ready('__quest.pausedObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate', '子目标暂停未显示部分参与');
        await ev("el('#quest-skip-all').click(); el('#quest-restore').click()");
        await ready('__quest.pausedObjectives.size === 1 && !__quest.hiddenObjectives.size', '恢复本局误清多局暂停');
        assert.ok(await waitFor(() => JSON.parse(profile.read('settings.json')).quests.byMode.pve.pausedObjectives?.length === 1), '暂停未写入当前模式');
      } else {
        assert.ok(await ev('__quest.pausedObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate'), '重启丢失子目标暂停');
        await ev("el('#qc-inactive').click(); detailOpen()");
        await ready('!!row()?.querySelector(".quest-obj-actions .quest-pause.paused")', '筛选中没有暂停的子目标');
        await ev("row().querySelector('.quest-obj-actions .quest-pause.paused').click()");
        await ready('!row() && __quest.pausedObjectives.size === 0', '无法单独恢复子目标');
        await ev("el('#qc-inactive').click(); row().querySelector('.quest-pause').click(); el('#qc-inactive').click()");
        await ready('__quest.pausedObjectives.size > 1 && row().querySelector(".quest-pause").textContent === "恢复参与"', '整项暂停未生效');
        await ev("row().querySelector('.quest-pause').click()");
        await ready('!row() && __quest.pausedObjectives.size === 0 && __quest.checked.size === 2', '整项恢复失败');
        await ev("el('#qc-inactive').click(); detailOpen(); row().querySelector('.quest-ignore-btn').click()");
        await ready(`api.getConfig().then(c=>c.quests.byMode.pve.ignored.includes('${ids[0]}') && !c.quests.byMode.pve.checked.includes('${ids[0]}'))`, '不想做未同步到查价进度');
        await ev(`if (!el('#quest-search-all').checked) el('#quest-search-all').click();
          el('#quest-q').value = '新起点'; el('#quest-q').dispatchEvent(new Event('input'));
          window.stage3 = () => all('.quest-row').find(r => __quest.tasksById.get(r.dataset.taskId)?.prestigeStage === 3)`);
        await ready('!!stage3()', '未找到 PVE 三转新起点');
        const stageId = await ev("stage3().dataset.taskId");
        await ev("stage3().querySelector('.quest-row-name').click()");
        await ready("!!stage3()?.querySelector('.quest-ignore-btn')", '未接任务缺少不想做入口');
        await ev("stage3().querySelector('.quest-ignore-btn').click()");
        await ready(`api.getConfig().then(c=>c.quests.byMode.pve.ignored.includes('${stageId}') && !c.quests.byMode.pve.done.includes('${stageId}'))`, '三转任务未按 ID 保存不想做');
      }
      await ev('setTimeout(() => window.close(),100)');
      assert.ok(await waitFor(() => !app.alive,10000), '隔离客户端未退出');
    }
    console.log('PASS 街区清单、局里搜、门锁顺路、雷达目标、筛选及重启后整项和子目标恢复');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
