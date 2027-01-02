'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function run() {
  const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1]) || 9477;
  const names = ['医疗隐私 - 1', '麻醉', '你渴望电力吗'];
  const tasks = names.map(name => require('../data/quests-dump.json').tasks.find(t => t.name === name));
  const ids = tasks.map(t => t.id);
  const profile = makeProfile('raid-resume-', {
    autoUpdateCheck: false, gameInputSetupDone: true, gameMode: 'pve', carryReminder: false, autoShowMap: false,
    experimentalScreenshot: false, goonAlert: false, minimizeToTray: false,
    quests: { checkedOnly: true, byMode: { pve: { checked: ids } } },
  });
  let app;
  try {
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const dir = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(dir);
    const file = path.join(dir, session + ' application_000.log');
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0,23).replace('T',' ');
    const log = msg => fs.appendFileSync(file, stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n');
    log('scene preset path:maps/shoreline_preset.bundle rcid:shoreline');
    const connect = (sid, side = "Usec") => log("TRACE-NetworkGameCreate profileStatus: 'Location: Shoreline, Sid: " + sid + ", Side: " + side + "'");
    log('MatchingCompleted:10');
    for (const restart of [false,true]) {
      const result = await launchReady({ port: await nextFreePort(port), userData: profile.userData,
        args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
      app = result.app;
      const ev = expr => evaluate(result.target.webSocketDebuggerUrl,expr);
      const ready = async (expr,label) => assert.ok(await waitFor(() => ev(expr),15000),label);
      await ready("window.__view?.detail?.key === 'shoreline' && window.__quest?.dump && window.__quest?.checked.size === 3", '海岸线或已接任务未就绪');
      await ev(`window.el = selector => document.querySelector(selector);
        window.rowsById = ${JSON.stringify(ids)}.map(id => () => el('.quest-row[data-task-id="' + id + '"]'));
        if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click();`);
      await ready('rowsById.every(get => !!get()?.querySelector(".quest-task-skip"))', '参与选择未出现');
      if (!restart) {
        // 两把备选钥匙合并为一格，两项任务的同种指示器汇总成另一格。
        await ready('document.querySelectorAll("#qcarry-body .carry-choice").length === 2', '本图清单缺失');
        await ev("el('#quest-skip-all').click()");
        await ready("__quest.checked.size===3 && __quest.hiddenObjectives.size>4 && !el('#quest-restore').hidden && el('#quest-skip-all').hidden && !el('#qcarry-body .carry-choice')", '本局全不参与未清空携带提示或错误改动已接任务');
        await ev("el('#quest-restore').click()");
        await ready("__quest.hiddenObjectives.size===0 && document.querySelectorAll('#qcarry-body .carry-choice').length===2", '恢复本局参与失败');
        await ready('document.querySelectorAll("#qcarry-body .carry-flea:not(:empty)").length === 2','跳蚤信息未显示');
        assert.ok(await ev(`(() => {
          const open = tile => {
            tile.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
            return el('.carry-pop.interactive');
          };
          const tiles = [...document.querySelectorAll('#qcarry-body .qcarry-chip')];
          const keys = open(tiles.find(t => t.getAttribute('aria-label').includes('219')));
          if (!keys.textContent.includes('220')) return false;
          const details = open(tiles.find(t => t.dataset.tasks.includes('麻醉')));
          return details.textContent.includes('医疗隐私 - 1 ×4') && details.textContent.includes('麻醉 ×3');
        })()`), '备选钥匙或任务用量有误');
        await ev(`[...el('.carry-pop').querySelectorAll('button')].find(b => b.textContent === '麻醉 ×3').click()`);
        await ready('!!rowsById[1]().querySelector(".quest-detail .qb-row .carry-flea:not(:empty)")', '跳转任务后未显示物品购买等级');
        assert.ok(await ev(`(async () => {
          const row = rowsById[1]();
          const entry = row.querySelector('.qb-row');
          if (entry.textContent.includes('全任务') || entry.scrollWidth > entry.clientWidth ||
              row.querySelector('.qr-fold summary')?.getClientRects().length) return false;
          let copied;
          // 只测试传给剪贴板的纯物品名，不修改操作系统剪贴板。
          Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async name => { copied = name; }}});
          try {
            const copy=entry.querySelector('.carry-copy');
            copy.click();
            await Promise.resolve();
            if(!copied || !copy.title.includes('· '+copied+'（')) return false;
            copy.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));
            await Promise.resolve();
          }
          finally { delete navigator.clipboard; }
          return copied && copied === entry.querySelector('[data-item-copy]').dataset.itemCopy;
        })()`),'已接前置、物品数量、排版或复制异常');
        // 自动角色会在收到日志时让出临时手选，锁定后才应跨重连保存。
        await ev("el('#st-role-auto').click()");
        await ready("el('#st-role-auto').ariaPressed==='false'", '未关闭本局自动角色');
        await ev(`rowsById[0]().querySelector('.quest-task-skip').click();
          el('#qcarry-body .qcarry-chip').dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));
          el('#raid-role').value = 'pmc'; el('#raid-role').dispatchEvent(new Event('change'))`);
        await ready('__quest.hiddenObjectives.size === 4 && __quest.carried.size === 1', '进场前参与和携带未记录');
        log('Reconnecting aborted. ErrorCode: 0');
        for (let i = 0; i < 2; i++) log('CompleteSelectedProfile ProfileId: ' + '1'.repeat(24));
        log('scene preset path:maps/shoreline_preset.bundle rcid:shoreline');
        connect('server-raid-alpha');
        assert.ok(await waitFor(() => {
          const r = JSON.parse(profile.read('settings.json')).raidResume;
          return r?.plan?.hidden?.length === 4 && r.plan.carried.length === 1 && r.role === 'pmc' && r.autoRole === false;
        }), '本局状态未写盘');
      } else {
        await ready(`__quest.hiddenObjectives.size === 4 && __quest.carried.size === 1 && el('#raid-role').value === 'pmc' &&
          !rowsById[0]().querySelector('.quest-task-skip').checked`, '重启同局未恢复本局状态');
        connect('server-raid-beta', 'Savage');
        await ready(`__quest.hiddenObjectives.size === 0 && __quest.carried.size === 0 && el('#raid-role').value === 'scav' && el('#st-role-auto').ariaPressed === 'true' &&
          rowsById[0]().querySelector('.quest-task-skip').checked && __quest.checked.size === 3`, '同图新战局串用旧方案');
      }
      await ev('setTimeout(() => window.close(),100)');
      assert.ok(await waitFor(() => !app.alive,10000), '隔离客户端未退出');
    }
    console.log('PASS 海岸线清单、跳蚤等级、按任务用量、复制、同局重启恢复与换局清空');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
