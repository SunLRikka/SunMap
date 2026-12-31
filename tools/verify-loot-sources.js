'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(x=>x.startsWith('--port='))?.split('=')[1]) || 19533);
  const report = createReport('获取渠道与物资刷点');
  const profile = makeProfile('sunmap-loot-', {
    gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    routeDisplayMode:'direction', markerToggles:{ 'loot:duffle-bag':false, loose:false },
  });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url==='app://renderer/map.html' });
    app = started.app;
    const map = code => evaluate(started.target.webSocketDebuggerUrl,code);
    const ready = async (run, code, title) => {
      if (!report.check(title, await waitFor(()=>run(code),12000))) throw Error(title);
    };
    const maps = require('../data/maps-dump.json').maps;
    const id = require('../data/economy-dump.json').items.find(i=>i.name==='咸狗牛肉肠').id;
    const factory = maps.find(m=>m.detail.name==='工厂').id;
    const customs = maps.find(m=>m.detail.name==='海关').id;
    await ready(map, '!!window.__view && !!window.__quest?.dump', '地图初始化');
    await map("window.el=s=>document.querySelector(s); api.gotoMap({id:'" + factory + "'})");
    await ready(map,"__view.detail?.id==='" + factory + "'", '切换到工厂');
    await map("api.openLibrary(" + JSON.stringify({tab:'items',mode:'pve',id}) + ")");
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',12000);
    const lib = code => evaluate(target.webSocketDebuggerUrl,code);
    await lib("window.el=s=>document.querySelector(s)");
    await ready(lib, "el('#detail .detail-name')?.textContent.includes('咸狗牛肉肠') && !!el('#item-supply')", '打开物品详情');
    await lib("el('#item-supply').open=true");
    await ready(lib, "el('.loot-sources select')?.value==='" + factory + "' && !!el('[data-loot-group=loose]')", '离线解压，默认本图，列出散落区域');
    await lib("el('.loot-sources input').click(); el('[data-loot-group=\"loot:duffle-bag\"]').click()");
    await ready(map, "!!el('.loot-highlight input[data-group=\"loot:duffle-bag\"]')?.checked && el('.legend-loot-clear').textContent.includes('咸狗牛肉肠')", '同图定位旅行包并高亮图例');
    await map("el('.legend-loot-clear').click()");
    await ready(map, "!__view.lootFocus && !__view.groupVisible('loot:duffle-bag')", '清除定位后恢复原开关');
    await lib("el('.loot-sources select').value='" + customs + "';el('.loot-sources select').onchange();el('[data-loot-group=loose]').click()");
    await ready(map, "__view.detail?.id==='" + customs + "' && __view.lootFocus?.group==='loose' && el('.loot-highlight input[data-group=loose]')?.checked", '跨图跳转后仅高亮所选区域');
    await ready(map, "!el('#route-loot').hidden", '跨窗口同步追踪');
    await map("__view.setPlayer({x:1,y:3,z:10}); el('#btn-route').click()");
    await ready(map, "!el('#route-summary').hidden && el('#route-status').title.includes('咸狗牛肉肠')", '顺路纳入刷点');
    await map("el('#route-loot').value='only'; el('#route-loot').dispatchEvent(new Event('change'))");
    await ready(map, "el('#route-summary').classList.contains('loot-only') && el('#route-end').offsetWidth===0 && !el('#route-inspect').hidden && el('#route-complete').hidden", '只走刷点，隐藏任务与撤离操作');
    await map("el('#route-inspect').click()");
    await ready(map, "!el('#route-reset-stops').hidden", '已排查后继续规划');
    await map("el('#route-exit-only').click()");
    await ready(map, "!el('#route-summary').classList.contains('loot-only') && !el('#route-status').title.includes('咸狗牛肉肠')", '仅撤离优先于搜刮');
    await map("el('#route-exit-only').click();el('#route-clear').click()");
    await map("location.reload()");
    await ready(map, "!!window.__view?.detail && document.querySelector('#route-loot')?.value==='only' && !document.querySelector('#route-loot').hidden", '地图重载后记住追踪及只走刷点');
    await lib("el('.loot-sources input').click()");
    await ready(map, "document.querySelector('#route-loot').hidden", '取消追踪后清除路线选项');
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
