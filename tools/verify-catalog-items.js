'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');
const { items } = require('../data/economy-dump.json');
const tasks = require('../data/task-items.json').items;
const descriptions = require('../data/item-labels/description.json');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19563);
  const report = createReport('离线物品资料');
  const profile = makeProfile('sunmap-catalog-', { gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    autoShowMap:false, goonAlert:false, minimizeToTray:false, carryReminder:false });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url==='app://renderer/map.html' });
    app = started.app;
    const map = code=>evaluate(started.target.webSocketDebuggerUrl,code);
    const taskId = Object.keys(tasks).find(id=>tasks[id].name==='装有可疑物质的容器');
    const knife = items.find(it=>it.name==='杀手锋刃');
    await map('api.openLibrary(' + JSON.stringify({ tab:'items', id:taskId }) + ')');
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',20000);
    const lib = code=>evaluate(target.webSocketDebuggerUrl,code);
    const ready = async (code, title) => {
      if (!report.check(title, await waitFor(()=>lib(code),15000))) throw Error(title);
    };
    await ready("!!document.querySelector('#list-host tr[data-idx]')", '资料库就绪');
    await lib('window.el=s=>document.querySelector(s)');
    await ready("el('#detail .detail-name')?.textContent==='装有可疑物质的容器' && !el('#item-supply')", '任务道具按 ID 直达，不展示市场渠道');
    for (const item of [knife, { id:taskId, ...tasks[taskId] }]) {
      await lib("el('#q').value=" + JSON.stringify(item.name) + ";el('#q').dispatchEvent(new Event('input',{bubbles:true}))");
      await ready("document.querySelectorAll('table tbody tr[data-idx]').length===1 && el('tr[data-idx] .cell-name')?.textContent===" + JSON.stringify(item.name), item.name+' 可按名称唯一检索');
      await lib("el('tr[data-idx]').click()");
      await ready("el('#detail [data-inspect-item]')?.dataset.inspectItem==='" + item.id + "' && el('#detail img')?.naturalWidth>0", item.name+' 详情载入图片');
      await lib("el('#detail [data-inspect-item]').click()");
      await ready("el('.game-inspect[open] p')?.textContent===" + JSON.stringify(descriptions[item.id]) +
        " && el('.game-inspect img')?.naturalWidth>0 && el('.game-inspect img').src.startsWith('app://data/item-icons/" + item.id + "')",
        item.name+' 检视显示真实本地图和中文说明');
      await lib("el('.game-inspect').close()");
    }
  } catch (e) {
    report.check('隔离验收',false,e.message);
    console.error(profile.read('electron.log').slice(-1200));
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
