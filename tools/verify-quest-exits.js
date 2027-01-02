'use strict';
const fs = require('node:fs');
const path = require('node:path');

// 对隔离实例只替换 HUD 识别器的输入，仍走真实发布、主进程广播、两张地图与任务图层。
function fixture() {
  const dir = process.env.TAKOV_USER_DATA;
  if (!dir || !path.basename(dir).startsWith('sunmap-quest-exits-') || process.env.TAKOV_VERIFY_QUIET !== '1')
    throw Error('仅允许独立的静默验收实例');
  require('electron').app.setAppPath(path.resolve(__dirname, '..'));
  const capture = require('../src/raid-extracts-capture');
  capture.createRaidExtractCapture = ({ publish }) => {
    const file = path.join(dir, 'hud.json');
    fs.watchFile(file, { interval:100 }, async stat => {
      if (stat.size) publish(JSON.parse(await fs.promises.readFile(file, 'utf8')), { at:Date.now() });
    });
    return { invalidate() {}, hotkey:{ keyup() {}, keydown() {} } };
  };
  require('../main');
}

async function run() {
  const { makeProfile, createReport } = require('./lib/suite');
  const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
  const { launchReady } = require('./lib/spawn-electron');
  const { nextFreePort } = require('./verify-all');
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19784);
  const report = createReport('幸存撤离');
  const task = require('../data/quests-dump.json').tasks.find(t => t.name === '供给计划');
  const mapId = task.objectives.find(o => o.type === 'extract').maps[0];
  const profile = makeProfile('sunmap-quest-exits-', {
    // 这组验收跨楼层统计所有点位；仅看本层在 legend-text 和分层测试里独立验证。
    offFloorStyle:'all', gameMode:'regular', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    showOperations:true, miniEnabled:true, miniVisible:true, experimentalScreenshot:false,
    quests:{ byMode:{ regular:{ checked:[task.id] } }, logSync:false }
  });
  let app;
  try {
    const started = await launchReady({port, appPath:__filename, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app = started.app;
    const map = expr=>evaluate(started.target.webSocketDebuggerUrl,expr);
    const mini = await waitForTarget(port,t=>t.url==='app://renderer/minimap.html',15000);
    const radar = expr=>evaluate(mini.webSocketDebuggerUrl,expr);
    const ready = async (fn, label) => {
      if (!await waitFor(fn,12000)) throw Error(label);
      report.check(label,true);
    };
    await ready(()=>map('!!window.__quest?.dump && !!window.__quest.operations'),'隔离实例载入任务');
    await map('api.gotoMap({ id:' + JSON.stringify(mapId) + ' }).then(()=>true)');
    await ready(async()=>await map('window.__view.detail?.id')===mapId && await radar('window.__view.detail?.id')===mapId,
      '主图和雷达进入森林');
    const ids = await map(`(()=>{
      localStorage.setItem('sunmap.operations.v1.regular',JSON.stringify([{kind:'daily',title:'撤离地点',
        goal:'以幸存状态撤离 0/3',location:'森林',trader:'滑雪者',takenAt:Date.now(),expiresAt:Date.now()+600000}]));
      __quest.operations.sync(true);
      return __view.detail.extracts.filter(e=>e.faction==='pmc' && !e.name.includes('载具')).slice(0,3).map(e=>e.id);
    })()`);
    const count = `(()=> {
      const zones = id=>__view.questItems.filter(t=>t.id===id).flatMap(t=>t.zones).length;
      return [zones('escape:pmc'), zones(${JSON.stringify(task.id)})];
    })()`;
    const before = await map(count);
    report.check('识别前行动可预览，支线不添加静态出口',before[0]>2 && before[1]===0,JSON.stringify(before));
    const check = async (statuses,n,label) => {
      const entries = statuses.map((status,i)=>({id:ids[i],status}));
      fs.writeFileSync(profile.path('hud.json'),JSON.stringify({mapId,entries}));
      const expected = [n,n].join();
      await ready(async()=> (await map(count)).join()===expected && (await radar(count)).join()===expected,label);
      const dots = await map(`Array.from(document.querySelectorAll('.quest-mark-layer .quest-dot'))
        .filter(e=>e.aquaMarker?.label && __view.detail.extracts.some(x=>x.position.x===e.aquaMarker.x && x.position.z===e.aquaMarker.z)).length`);
      report.check('地图区域标志随识别同步 · '+n, n ? dots >= n : dots===0,String(dots));
    };
    await check(['available','conditional','unavailable'],1,'只画本局可用出口');
    await check(['unavailable','available','available'],2,'玩家、地图和阵营不变时即时替换出口');
    await check(['unavailable','conditional','unavailable'],0,'无可用出口时清除任务区域');
    await map('api.resetRaidExtracts()');
    await ready(async()=> (await map(count)).join()===before.join() && (await radar(count)).join()===before.join(),
      '清除本局识别后恢复原有预览');
    const scav = await map(`(()=>{
      const key='sunmap.operations.v1.regular', ops=JSON.parse(localStorage.getItem(key));
      ops.push({...ops[0],trader:'黑商',location:'任意地图'});
      localStorage.setItem(key,JSON.stringify(ops));
      __quest.operations.sync(true);
      return __view.detail.extracts.filter(e=>e.faction==='scav' &&
        !__view.detail.extracts.some(x=>x.faction!=='scav' && (x.id===e.id || x.name===e.name))).slice(0,3)
        .map(e=>({id:e.id,status:'available'}));
    })()`);
    fs.writeFileSync(profile.path('hud.json'),JSON.stringify({mapId,entries:scav}));
    const scavCount = `__view.raidContext?.raidRole==='scav' && __view.questItems.find(t=>t.id==='escape:scav')?.zones.length`;
    await ready(async()=> await map(scavCount)===scav.length && await radar(scavCount)===scav.length &&
      await map("document.querySelectorAll('.quest-mark-layer .quest-dot').length")===scav.length,
      'Scav 战局只显示黑商行动的本局撤离标志');
  } catch (error) {
    report.check('隔离验收',false,error.stack);
    console.error(profile.read('electron.log').slice(-800));
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}

if (process.versions.electron) fixture();
else run().catch(error=>{ console.error(error); process.exitCode=1; });
