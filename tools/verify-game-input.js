'use strict';
const fs = require('node:fs');
const path = require('node:path');

// 只替换操作系统给出的候选目录与热键占用情况，保留真实的目录判断、键位解析、IPC 和监听切换。
function fixture() {
  const dir = process.env.TAKOV_USER_DATA;
  if (!dir || !path.basename(dir).startsWith('sunmap-game-input-') ||
      process.env.TAKOV_VERIFY_QUIET !== '1' || process.env.TAKOV_VERIFY_NO_SCREENSHOTS !== '1')
    throw Error('仅允许隔离的静默验收实例');
  const { app } = require('electron');
  app.setAppPath(path.resolve(__dirname, '..'));
  app.setPath('appData',path.join(dir,'AppData'));
  app.setPath('documents',path.join(dir,'Documents'));
  app.setPath('sessionData',dir);
  const children = require('node:child_process');
  const exec = children.execFile;
  children.execFile = (file,...args) => {
    if (file !== 'reg.exe') return exec(file,...args);
    const stdout = args[0].includes('UninstallString')
      ? 'UninstallString REG_SZ '+path.join(dir,'EFT','Uninstall.exe') : '';
    queueMicrotask(()=>args.at(-1)(null,{stdout,stderr:''}));
  };
  // 初筛和完整扫描都包含固定盘符，须在两处访问文件系统之前排除所有非测试路径。
  const health = require('../src/game-input-health');
  const read = health.directoryHealth;
  health.directoryHealth = file => file && !path.resolve(file).startsWith(dir+path.sep)
    ? Promise.resolve({path:file,status:'missing'}) : read(file);
  const detect = require('../src/game-input-detect');
  const scan = detect.scanGameInputs;
  detect.scanGameInputs = options => scan({...options,steam:[]});
  const conflicts = require('../src/screenshot-conflict');
  const check = conflicts.checkScreenshotConflict;
  conflicts.checkScreenshotConflict = (...args)=>check(...args,async key=>key.code==='KeyP'?'busy':'free');
  require('../main');
}

async function run() {
  const { makeProfile,createReport } = require('./lib/suite');
  const { evaluate,waitFor,sleep } = require('./lib/cdp');
  const { launchReady } = require('./lib/spawn-electron');
  const { nextFreePort } = require('./verify-all');
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 21786);
  const report = createReport('一键检测');
  const profile = makeProfile('sunmap-game-input-',{
    gameInputSetupDone:false, gameImeGuard:false, autoUpdateCheck:false, goonAlert:false,
    autoShowMap:false, miniRadar:false, experimentalScreenshot:false, experimentalScreenshotConsent:false,
    routeCompleteHotkey:'F8', hotkeyEnabled:{routeCompleteHotkey:true}, quests:{logSync:false},
  });
  let app;
  try {
    const logs = profile.path('EFT','Logs'), shots = profile.path('EFT','Screenshots');
    const session = path.join(logs,'log_2027.1.2_8-10-34_build');
    const control = profile.path('AppData','Battlestate Games','Escape from Tarkov','Settings','Control.ini');
    for (const dir of [path.dirname(control),profile.path('Documents'),session,shots]) fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(session,'2027.01.02 application_000.log'),'fixture');
    // 测试发现依据只需非空文件和坐标文件名，在启动监听前生成占位符。
    const sample = path.join(shots,'2026-09-07[23-05]_58.02, 1.75, 49.47_0.01518, 0.90924, -0.03197, 0.41476_15.47 (0).png');
    fs.writeFileSync(sample,'fixture');
    const bind = (...keys) => {
      const variants = keys.map(code=>({keyCode:[code]}));
      const contents = '\uFEFF'+JSON.stringify({keyBindings:[{keyName:'MakeScreenshot',pressType:'Press',variants}]});
      fs.writeFileSync(control,contents);
      return contents;
    };
    bind('F8');
    const env = {...process.env,TAKOV_VERIFY_NO_SCREENSHOTS:'1',TAKOV_VERIFY_QUIET:'1'};
    for (const key of ['ELECTRON_RUN_AS_NODE','NODE_OPTIONS','SUNMAP_VERIFY_SHOTS']) delete env[key];
    const started = await launchReady({port,env,appPath:__filename,userData:profile.userData,logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app = started.app;
    const dom = expr=>evaluate(started.target.webSocketDebuggerUrl,'(async ($)=>('+expr+'))(id=>document.getElementById(id))');
    const ready = async (expr,label)=>{
      if (!await waitFor(()=>dom(expr),10000)) throw Error(label);
      report.check(label,true);
    };
    const click = id=>dom("$('"+id+"').click()");
    const detect = async (prefix,expected)=>{
      const id = prefix==='setup'?'setup-rescan':'set-detect-input';
      await click(id);
      await ready("!$('"+id+"').disabled && !$('"+prefix+"-detection').hidden && $('"+prefix+"-detection').textContent.includes('"+expected+"')",
        (prefix==='setup'?'首次设置':'设置页')+'检测反馈含「'+expected+'」');
    };
    const saved = async (key,done,label)=>{
      const c = await dom('(({gameScreenshotKey,gameInputSetupDone,experimentalScreenshot,experimentalScreenshotConsent,autoDeleteScreenshots})=>'+
        '({gameScreenshotKey,gameInputSetupDone,experimentalScreenshot,experimentalScreenshotConsent,autoDeleteScreenshots}))(await api.getConfig())');
      report.check(label+'，实验授权及自动清理不变',c.gameScreenshotKey===key && c.gameInputSetupDone===done &&
        c.experimentalScreenshot===false && c.experimentalScreenshotConsent===false && c.autoDeleteScreenshots===false);
    };

    await ready("$('game-input-setup')?.open && !$('setup-rescan').disabled",'首次自动打开设置');
    report.check('未完成首次设置时不打扰玩家',await dom("!$('auto-shot-guide').getClientRects().length"));
    await detect('setup','已读取游戏保存的键位');
    await ready("$('setup-shot-key').dataset.code==='F8' && $('setup-conflict-result').textContent.includes('快捷键冲突')",'首次设置预填并提示地图快捷键冲突');
    await ready("$('setup-logs').value==="+JSON.stringify(logs)+" && $('setup-shots').value==="+JSON.stringify(shots)+
      " && $('setup-watching').classList.contains('ready') && $('setup-readable').classList.contains('ready')",'切换至唯一活跃的日志和截图目录并确认监听');
    await ready("(({logWatcherStatus:l,shotWatcherStatus:s})=>l?.state==='watching' && l.root==="+JSON.stringify(logs)+
      " && s?.state==='watching' && s.dir==="+JSON.stringify(shots)+")(await api.getState())",'两个监听器均已实际切换到新目录');
    await saved(null,false,'首次确认前没有写入截图键');
    await click('setup-confirm');
    await ready("$('game-input-setup').open && $('setup-error').textContent.includes('快捷键冲突')",'首次设置阻止保存冲突键');
    await saved(null,false,'冲突后保留未设置状态');
    bind('M');
    await detect('setup','已读取游戏保存的键位');
    await ready("$('setup-shot-key').dataset.code==='KeyM' && $('setup-conflict-result').textContent.includes('未发现全局热键冲突')",'重新检测后显示可用的新键位');
    await saved(null,false,'可用截图键仍需确认');
    await click('setup-confirm');
    await ready("!$('game-input-setup').open",'首次确认完成');
    await saved('KeyM',true,'确认后写入截图键 M');
    await ready("$('auto-shot-guide').getClientRects().length && $('auto-shot-description').textContent.includes('6～10 秒按一次 M 键')",'引导显示已保存的键位和间隔');
    await click('auto-shot-enable');
    await ready("$('app-dialog')?.open && $('app-dialog-title').textContent.includes('自动截图')",'开启仍需明确授权');
    await dom("$('app-dialog').querySelector('[data-action=cancel]').click()");
    await ready("!$('auto-shot-guide').getClientRects().length && (await api.getConfig()).experimentalScreenshotGuideSeen",'取消后不再提醒');
    await saved('KeyM',true,'取消授权保持手动');
    await dom("api.setConfig({experimentalScreenshotGuideSeen:false})");
    await ready("$('auto-shot-guide').getClientRects().length>0",'模拟未使用过引导的旧配置');
    await click('auto-shot-manual');
    await ready("!$('auto-shot-guide').getClientRects().length && (await api.getConfig()).experimentalScreenshotGuideSeen",'手动选择已保留');
    await saved('KeyM',true,'保持手动不改授权');
    await dom("api.checkGameInput()");
    report.check('输入状态复查后引导不重复出现',await dom("!$('auto-shot-guide').getClientRects().length && !$('app-dialog')"));

    await click('btn-settings');
    await ready("$('settings-dialog').open && $('set-game-shot-key').dataset.code==='KeyM'",'设置页读取已保存的截图键');
    await dom("$('set-detect-input').closest('.settings-card.collapsed')?.querySelector('h3.sec-toggle')?.click()");
    await ready("$('set-detect-input').getClientRects().length>0",'设置页一键检测按钮可见');
    await dom("$('set-logs-need').hidden=false, $('set-logs').dispatchEvent(new Event('change',{bubbles:true}))");
    await ready("$('set-logs-need').hidden && !$('set-logs-need').getClientRects().length",'保存日志目录后即时清除手动设置提示');
    bind('M','P');
    await detect('set','多个绑定');
    report.check('多个绑定不覆盖已选键位',await dom("$('set-game-shot-key').dataset.code==='KeyM'"));
    bind('P');
    await detect('set','确认截图键');
    await ready("$('set-game-shot-key').dataset.code==='KeyP' && $('shot-conflict-result').textContent.includes('已被系统或其他程序注册') && $('shot-conflict-result').classList.contains('bad')",'设置页提示模拟的系统热键占用');
    await saved('KeyM',true,'系统占用提示保留原键');
    bind('F8');
    await detect('set','确认截图键');
    await ready("$('shot-conflict-result').textContent.includes('快捷键冲突')",'设置页提示地图快捷键冲突');
    await click('set-confirm-shot-key');
    await ready("$('set-game-input-status').textContent.includes('快捷键冲突') && $('set-game-shot-key').dataset.code==='KeyM'",'冲突确认失败并恢复上次保存的键位');
    const original = bind('Alpha7');
    await detect('set','确认截图键');
    await ready("$('set-game-shot-key').dataset.code==='Digit7' && $('set-confirm-shot-key').getClientRects().length>0",'设置页预填数字键并展开确认操作');
    await saved('KeyM',true,'设置页确认前仍保留原键');
    await click('set-confirm-shot-key');
    await ready("(await api.getConfig()).gameScreenshotKey==='Digit7'",'确认后更新截图键');
    await saved('Digit7',true,'设置页保存完成');
    report.check('仅检测，没有改写游戏配置或删除测试文件',fs.readFileSync(control,'utf8')===original && fs.existsSync(sample));
  } catch (error) {
    report.check('隔离验收',false,error.stack);
    console.error(profile.read('electron.log').slice(-800));
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.check('临时配置目录已清理',!fs.existsSync(profile.userData));
    report.finish();
  }
}

if (process.versions.electron) fixture();
else run().catch(error=>{console.error(error);process.exitCode=1;});
