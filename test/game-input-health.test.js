'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { directoryHealth, createInputActivity, normalizeGameInputSettings } = require('../src/game-input-health');

test('自动截图引导等到局外、完成设置且输入正常才显示，只解释当前已保存的键和间隔', async () => {
  const { screenshotGuideText } = await import('../renderer/common/game-input-ui.js');
  const ready = { logs:{status:'ok'}, shots:{status:'ok'}, key:'KeyM', setupDone:true };
  const config = normalizeGameInputSettings({ gameScreenshotKey:'KeyM', experimentalScreenshotMin:8, experimentalScreenshotMax:13 });
  assert.match(screenshotGuideText(ready, config, false), /8～13 秒按一次 M 键/);
  assert.match(screenshotGuideText({...ready,key:null}, {...config,gameScreenshotKey:null}, false), /确认游戏截图键/);
  assert.equal(screenshotGuideText(ready, config, true), '');
  for (const extra of [{setupDone:false}, {key:'F1'}, {logs:{status:'missing'}}, {shots:{status:'unset'}}, {activity:{issue:'no-raid'}}]) {
    assert.equal(screenshotGuideText({...ready,...extra}, config, false), '');
  }
  for (const extra of [{experimentalScreenshot:true}, {experimentalScreenshotGuideSeen:true}]) {
    assert.equal(screenshotGuideText(ready, {...config,...extra}, false), '');
  }
  const upgraded = normalizeGameInputSettings({...config,experimentalScreenshot:true,experimentalScreenshotConsent:true});
  assert.equal(upgraded.experimentalScreenshotGuideSeen,true);
  assert.equal(screenshotGuideText(ready, {...upgraded,experimentalScreenshot:false}, false), '');
  const manual = normalizeGameInputSettings({...config,experimentalScreenshotGuideSeen:true});
  assert.equal(manual.experimentalScreenshot,false);
  assert.equal(manual.experimentalScreenshotConsent,false);
});
const { createScreenshotTrigger, screenshotInterval, virtualKey } = require('../src/game-screenshot-trigger');

test('自动截图在最终按键前确认光标隐藏，Tab 按下、可见或读取失败均不发送',()=>{
  const worker=fs.readFileSync(require.resolve('../src/game-screenshot-trigger'),'utf8');
  const body=worker.slice(worker.indexOf('public static void TryPress'),worker.indexOf('Console.WriteLine("sent'));
  assert.match(body,/Held\(0x09\) \|\| Held\(0x46\) \|\| Held\(0x1b\) \|\| !GetCursorInfo\(ref cursor\) \|\| cursor.flags != 0\) return;[\s\S]*GetForegroundWindow\(\) != hwnd[\s\S]*SendInput\(/);
});

test('开包、搜刮和退出菜单时提前暂停，松键后留两秒，跳过的自动截图不补按', () => {
  const keys = {Tab:15, F:33, Escape:1};
  let clock = 1000, timer;
  const sent = [];
  const trigger = createScreenshotTrigger({
    getContext:()=>({key:'KeyM',min:6,max:10}), now:()=>clock, random:()=>0.5,
    makeWorker:()=>({press:key=>sent.push(key),stop(){}}),
    schedule:(fn,ms)=>(timer={fn,ms}), cancel:()=>{timer=null;},
  });
  trigger.sync();
  for (const code of Object.values(keys)) {
    clock += timer.ms - 300;
    trigger.noteMenuKey(code,keys);
    clock += 300;
    trigger.noteMenuKey(code,keys);
    timer.fn();
    assert.equal(trigger.pausedAt(clock+1999),true);
    assert.equal(trigger.pausedAt(clock+2000),false);
    assert.equal(timer.ms,8000);
    assert.deepEqual(sent,[]);
  }
  clock += timer.ms;
  trigger.noteMenuKey(17,keys);
  timer.fn();
  assert.deepEqual(sent,[77]);
});

test('健康提示只在前台且唯一匹配屏幕时回退，定位不明不记作识图失败', async () => {
  const main = fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  const code = main.slice(main.indexOf('async function locateBackpackGrid('),main.indexOf('async function runBackpackAnalysis('));
  const size = { width:2560,height:1440 };
  const display = { bounds:{ x:0,y:0,width:2048,height:1152 },scaleFactor:1.25 };
  let displays = [display], foreground = true, current = true, reply = null;
  const ctx = vm.createContext({
    settings:{backpackGridEnabled:true}, paddleReady:true, canAnalyzeBackpack:()=>current,
    paddleRequest:async()=>reply, gameForegroundNow:async()=>foreground, miniAlive:()=>false,
    backpackDisplaySettings:()=>({ mascotHealth:true }), healthAnchor:require('../src/shot-pipeline').healthAnchor,
    ...require('../src/backpack-hud'),
    screen:{getAllDisplays:()=>displays, dipToScreenPoint:()=>({x:0,y:0}),
      getDisplayMatching:()=>display,screenToDipRect:(_,client)=>client}
  });
  vm.runInContext(code,ctx);
  const health = () => ctx.healthShotResult({getSize:()=>size},size,{},[{art:'burden'}],false);
  const skipped = async () => {
    const result = await health();
    assert.match(result.reason,/已识别状态/);
    assert.ok(!result.failed && !result.payload);
  };
  assert.equal((await health()).payload.gridLayout.client.width,2560);
  assert.equal(await ctx.locateBackpackGrid(size,{}),null);
  foreground = false;
  await skipped();
  foreground = true;
  current = false;
  await skipped();
  current = true;
  reply = JSON.stringify({ x:0,y:0,width:1280,height:720 });
  await skipped();
  reply = 'invalid';
  displays = [display,display];
  await skipped();
  reply = JSON.stringify({ x:0,y:0,...size });
  assert.equal((await health()).payload.gridLayout.client.height,1440);
});

test('背包首图等候闲置索引重建，收起或换图后丢弃，失败仍报告',async()=>{
  const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  const start=main.indexOf('async function runBackpackAnalysis(');
  const code=main.slice(main.indexOf('async function waitForEconIndex('),main.indexOf('function ensureEconIndex('))+
    main.slice(start,main.indexOf('  const io = fs.promises;',start))+'return econByText; }';
  for (const outcome of ['ok','cancel','abort','error']) {
    const signal={aborted:false};
    let current=true, uses=0, waits=0;
    const frame={isEmpty:()=>false,getSize:()=>({width:960,height:540}),toBitmap:()=>Buffer.alloc(1)};
    const ctx=vm.createContext({path, Buffer,performance, __dirname, app:{}, unpackedPath:v=>v,
      settings:{},mascotEnabled:()=>false,canValue:()=>true,canAnalyzeBackpack:()=>current,
      raidShotImage:()=>frame,centerOcrFrame:v=>v,locateBackpackGrid:async()=>null,
      scanInWorker:async()=>({pixels:frame.toBitmap(),detection:{status:'inventory'}}),
      econById:null,econByText:null,econLoading:false,econLoaded:false, appLog(){},
      ensureEconIndex(){ctx.econLoading=true;return false;},noteEconUsed(){uses++;},
      setTimeout(resolve) {
        waits++;
        ctx.econLoading=false;
        if (outcome!=='error') {ctx.econLoaded=true;ctx.econByText='ready';ctx.econById=new Map();}
        signal.aborted=outcome==='abort';
        current=outcome!=='cancel';
        resolve();
      }});
    vm.runInContext(code,ctx);
    const result=await ctx.runBackpackAnalysis(null,{isAutoScreenshot:false},signal);
    assert.equal(uses,1);
    assert.equal(waits,1);
    if (outcome==='ok') assert.equal(result,'ready');
    else if (outcome==='error') assert.equal(result.failed,true);
    else assert.equal(result.reason,'背包估值已取消');
  }
});

test('手动检查同时回报目录、监听与截图键，路径或键位已变化时不沿用旧结果', async () => {
  const { describeInputCheck } = await import('../renderer/common/game-input-ui.js');
  const form = { logs: 'D:/Tarkov/Logs', shots: 'E:/Screenshots', key: 'KeyM' };
  const health = { logs: { path: form.logs, status: 'ok' }, shots: { path: form.shots, status: 'ok' }, key: form.key };
  assert.match(describeInputCheck(health, form, true), /日志目录 ✓ 可读取.*截图目录 ✓ 可读取.*截图键 M.*截图监听中.*游戏内/);
  assert.match(describeInputCheck(health, form, false), /等待截图监听/);
  assert.match(describeInputCheck(health, { ...form, logs: 'D:/Tarkov' }, true), /请选择 Logs/);
  assert.match(describeInputCheck(health, { ...form, shots: 'F:/Screenshots' }, true), /目录已变更/);
  assert.match(describeInputCheck(null, form, true), /重新检查/);
  assert.match(describeInputCheck(health, { ...form, key: 'KeyP' }, true), /尚未保存/);
  health.shots.status = 'missing';
  assert.match(describeInputCheck(health, form, true), /截图目录 目录不存在/);
  assert.doesNotMatch(describeInputCheck(health, form, true), /截图监听中/);
  assert.match(describeInputCheck({ ...health, key: null }, { ...form, key: '' }, true), /捕获并确认/);
});

test('health distinguishes an unconfigured path, missing directory and denied access', async () => {
  const deny = code => async () => { throw Object.assign(new Error(code), { code }); };
  assert.deepEqual(await directoryHealth(''), { path: '', status: 'unset' });
  assert.equal((await directoryHealth('logs', deny('ENOENT'))).status, 'missing');
  assert.equal((await directoryHealth('logs', deny('ENOTDIR'))).status, 'missing');
  assert.equal((await directoryHealth('logs', deny('EACCES'))).status, 'unreadable');
  let closed = false;
  const accessible = await directoryHealth('shots', async () => ({ close() { closed = true; } }));
  assert.equal(accessible.status, 'ok');
  assert.equal(closed, true);
});

test('activity diagnostics require sustained mismatches and cool down across raids', () => {
  const tracker = createInputActivity();
  const observe = (now, raidId, rest = {}) => tracker.observe({ now, raidId, healthy: true, sourceId: 'a', ...rest });
  assert.equal(observe(1000, 'one'), null);
  assert.equal(observe(120_999, 'one'), null);
  assert.equal(observe(121_000, 'one'), 'no-shots');
  assert.equal(observe(125_000, 'two'), null);
  assert.equal(observe(245_000, 'two'), null);
  assert.equal(observe(800_000, 'three'), null);
  assert.equal(observe(805_000, 'three', { shotAt: 805_000 }), null);
  assert.equal(observe(925_001, 'three'), null);
  for (const time of [930_000, 990_000]) {
    assert.equal(observe(time, null, { shotAt: time, coordinate: true }), null);
  }
  assert.equal(observe(1_050_000, null, { shotAt: 1_050_000, coordinate: true }), 'no-raid');
});

test('recognition and unrelated screenshots cannot build a missing raid streak', () => {
  const tracker = createInputActivity();
  const shot = (now, coordinate, recognizing = false) => tracker.observe({
    now, raidId: null, sourceId: 'paths', healthy: true, shotAt: now, coordinate, recognizing,
  });
  assert.equal(shot(1000, true), null);
  assert.equal(shot(61_000, true), null);
  assert.equal(shot(121_000, true, true), null);
  assert.equal(shot(181_000, false), null);
  assert.equal(shot(241_000, true), null);
  assert.equal(shot(301_000, true), null);
  assert.equal(shot(361_000, true), 'no-raid');
});

test('only a confirmed automatic keypress claims a newly written shot from its own directory', () => {
  let now = 100_000;
  let sent, tick;
  const context = { key: 'PrintScreen', directory: 'shots' };
  const trigger = createScreenshotTrigger({
    getContext: () => context, now: () => now,
    makeWorker: callback => { sent = callback; return { press() {}, stop() {} }; },
    schedule: callback => (tick = callback), cancel() {},
  });
  const take = (fileCreatedAt, dir = 'shots') => trigger.takeAutomaticShot({ fileCreatedAt, dir });
  trigger.sync();
  tick();
  assert.equal(take(now + 100), false);
  sent(now);
  assert.equal(take(now - 1), false);
  assert.equal(take(now + 10, 'another-directory'), false);
  assert.equal(take(now + 8000), false);
  assert.equal(take(now + 120), true);
  assert.equal(take(now + 200), false);
});

test('目录检查按最近一次接收结果指引定位，监听未就绪时不沿用旧提示', async () => {
  const { describeInputCheck } = await import('../renderer/common/game-input-ui.js');
  const form = { logs: 'D:/Tarkov/Logs', shots: 'E:/Screenshots', key: 'NumpadAdd' };
  const health = { logs: { path: form.logs, status: 'ok' }, shots: { path: form.shots, status: 'ok' }, key: form.key };
  assert.match(describeInputCheck(health, form, true), /小键盘 \+.*还没收到新 PNG/);
  for (const [status, expected] of Object.entries({
    collecting: /暂停定位/, 'no-coordinates': /文件名无坐标/, 'no-raid': /日志尚未确认进场/, position: /收到自动截图，已读到定位坐标/,
  })) {
    health.lastShot = { status, at: Date.now(), automatic: status === 'position' };
    assert.match(describeInputCheck(health, form, true), expected);
    assert.doesNotMatch(describeInputCheck(health, form, false), expected);
  }
});

test('watcher dispatch keeps automatic, manual and recognition screenshots on their own paths', async () => {
  const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const start = main.indexOf('function backpackContext(');
  const end = main.indexOf('async function initializeGameInputHealth()', start);
  let automatic = true;
  const calls = [];
  const context = vm.createContext({
    path, screenshotTrigger: { takeAutomaticShot: () => automatic, resetTimer() {}, pausedAt:()=>false },
    ...require('../src/shot-pipeline'), readWindowState: key => key === 'foreground',
    inRaidNow: () => true, deleteRaidScreenshot() {},
    observeGameInput: (_info, pos) => calls.push(['health', pos]),
    appLog() {}, questShot: null, questShotTakeFile: () => calls.push('recognition'),
    ritualReceipts: { enqueue: () => calls.push('receipt') },
    raidExtractCapture: { consume: () => calls.push('extract') },
    currentGameMode: () => 'pve', state: {}, settings: {}, raidSession: 'test', raidSeenAt: 10,
    backpackHud: { revision: () => 0, gridRevision: () => 0 }, backpackShotRevision: 0,
    applyPosition: () => calls.push('position'), mascotEnabled:()=>false,
    canAnalyzeBackpack: shot => shot.isInRaid && !shot.isAutoScreenshot,
    raidScreenshotJob: { consume: (dir, file, shot) => calls.push(['backpack', dir, file, shot.isInRaid, shot.healthOnly]) },
  });
  vm.runInContext(main.slice(start, end), context);
  const directory = path.resolve('shots');
  const shot = { dir: directory, file: 'screen.png', fileCreatedAt: 50, at: 55 };
  const receipt = () => ({ ...vm.runInContext('lastShotReceipt', context) });
  const position = { x: 2 };
  context.settings.screenshotsPath=directory;
  context.settings.experimentalScreenshot=true;
  assert.equal(context.handleWatchedScreenshot(shot, position), false);
  await new Promise(setImmediate);
  assert.equal(vm.runInContext('lastShotReceipt',context), null);
  assert.deepEqual(calls.splice(0), [['health', null]]);
  context.readWindowState = () => true;
  assert.equal(context.handleWatchedScreenshot(shot, position), false);
  await new Promise(setImmediate);
  assert.deepEqual(receipt(), { at: 55, automatic: true, status: 'position' });
  assert.deepEqual(calls.splice(0), [['health', null],'position','extract']);
  context.readWindowState = key => key === 'foreground';
  automatic = false;
  assert.notEqual(context.handleWatchedScreenshot(shot, position), false);
  await new Promise(setImmediate);
  assert.deepEqual(calls.splice(0), [['health', position], 'extract', ['backpack', directory, shot.file, true, false]]);
  context.questShot = { originalDir: directory };
  assert.equal(context.handleWatchedScreenshot(shot, position), false);
  assert.equal(receipt().status, 'collecting');
  assert.deepEqual(calls.splice(0), [['health', position], 'recognition']);
  context.questShot = null;
  context.inRaidNow = () => false;
  assert.equal(context.handleWatchedScreenshot(shot, position), false);
  assert.equal(receipt().status, 'no-raid');
  assert.equal(context.handleWatchedScreenshot(shot, null), false);
  assert.equal(receipt().status, 'no-coordinates');
  assert.deepEqual(calls.filter(x=>x==='receipt'), ['receipt','receipt']);
});

test('截图符号在捕获、配置回读、快捷键对照和自动截图之间保持物理按键与 Shift', async () => {
  const { screenshotKeys } = await import('../renderer/common/keyboard-input.js');
  const { eventShortcut, keyFromCode } = require('../src/game-hotkey-gate');
  const { normalizeAccelerator } = require('../src/hotkey');
  const pairs = [
    ['Equal', '=', '+', 0xbb], ['Minus', '-', '_', 0xbd], ['Backquote', '`', '~', 0xc0],
    ['BracketLeft', '[', '{', 0xdb], ['BracketRight', ']', '}', 0xdd], ['Backslash', '\\', '|', 0xdc],
    ['Semicolon', ';', ':', 0xba], ['Quote', "'", '"', 0xde], ['Comma', ',', '<', 0xbc],
    ['Period', '.', '>', 0xbe], ['Slash', '/', '?', 0xbf],
    ['NumpadAdd', 'numadd', null, 0x6b], ['NumpadSubtract', 'numsub', null, 0x6d],
    ['NumpadMultiply', 'nummult', null, 0x6a], ['NumpadDivide', 'numdiv', null, 0x6f],
    ['NumpadDecimal', 'numdec', null, 0x6e],
  ];
  for (let i = 0; i < 10; ++i) pairs.push(['Digit' + i, String(i), ')!@#$%^&*('[i], 0x30 + i]);
  const pressed = [];
  let key, callback;
  const trigger = createScreenshotTrigger({
    getContext: () => ({ key }), now: () => 100,
    schedule: run => (callback = run), cancel() {},
    makeWorker: () => ({ press: (...args) => pressed.push(args), stop() {} }),
  });
  for (const [code, base, upper, vk] of pairs) {
    for (const shiftKey of upper ? [false, true] : [false]) {
      const event = { code, shiftKey };
      const captured = screenshotKeys.fromEvent(event);
      key = normalizeGameInputSettings({ gameScreenshotKey: captured }).gameScreenshotKey;
      assert.equal(key, (shiftKey ? 'Shift+' : '') + code);
      assert.equal(keyFromCode(key), eventShortcut(base, event));
      assert.equal(normalizeAccelerator(shiftKey ? upper : base), keyFromCode(key));
      assert.equal(virtualKey(key), vk);
      trigger.sync();
      callback();
      assert.deepEqual(pressed.pop(), [vk, 450, shiftKey], key);
    }
  }
  trigger.stop();
  for (const modifier of ['altKey', 'metaKey', 'ctrlKey']) assert.equal(screenshotKeys.fromEvent({ code: 'Equal', [modifier]: true }), null);
  for (const code of ['Shift+KeyA', 'Shift+F8', 'Alt+Equal', 'Shift+NumpadAdd', 'NumpadUnknown', 'Escape', 'F13']) {
    assert.equal(virtualKey(code), null);
  }
});

test('experimental trigger cancels stale raid and key changes, with a strictly bounded interval', () => {
  assert.deepEqual(screenshotInterval(1, 1), [3, 4]);
  assert.deepEqual(screenshotInterval(undefined, undefined), [6, 10]);
  assert.equal(virtualKey('PrintScreen'), 0x2c);
  assert.equal(virtualKey('KeyP'), 0x50);
  assert.equal(virtualKey('Alt+P'), null);
  assert.equal(normalizeGameInputSettings({ experimentalScreenshot: true }).experimentalScreenshot, false);
  let context = null;
  let pending;
  const pressed = [];
  let stopped = 0;
  const trigger = createScreenshotTrigger({
    getContext: () => context,
    random: () => 0.5,
    now: () => 80_000,
    makeWorker: () => ({ press: (...args) => pressed.push(args), stop: () => stopped++ }),
    schedule: (callback, delay) => (pending = { callback, delay }),
    cancel: () => { pending = null; },
  });
  trigger.sync();
  assert.equal(pending, undefined);
  context = { raid: 'A', key: 'PrintScreen', min: 6, max: 10 };
  trigger.sync();
  assert.equal(pending.delay, 8000);
  pending.callback();
  assert.deepEqual(pressed, [[0x2c, 80_350, false]]);
  context = null;
  pending.callback();
  assert.equal(pressed.length, 1);
  assert.equal(stopped, 1);
});

test('退局与主菜单在重连过滤前撤销定时器，旧日志不影响本局', () => {
  const { parseLogLine } = require('../src/parsers');
  const { leavesRaid } = require('../src/game-screenshot-trigger');
  const source = require('node:fs').readFileSync(require.resolve('../main.js'), 'utf8');
  for (const text of ['GameEnded', 'CompleteSelectedProfile', 'MainMenuShown', 'GameState: MainMenu', 'LeaveRaid']) {
    const ev = parseLogLine('2026-12-24 10:30:00.000|version|Info|application|' + text);
    let cancelled = 0, stopped = 0;
    const ctx = { leavesRaid, squadPreview: { boundary() {} }, raidSeen: false, questNoticeEpoch: 0,
      screenshotConfirmedRaid: ev.ts - 5000, raidContinuity: { feed: () => [] } };
    ctx.screenshotTrigger = createScreenshotTrigger({
      getContext: () => ctx.screenshotConfirmedRaid && { key: 'F8' },
      makeWorker: () => ({ stop: () => stopped++ }), schedule: () => 1, cancel: () => cancelled++ });
    require('node:vm').runInNewContext(source.slice(source.indexOf('function stopRaidScreenshots()'), source.indexOf('const { createRaidClock,')), ctx);
    ctx.screenshotTrigger.sync();
    ctx.applyLogEvent({ ...ev, ts: ev.ts - 6000 });
    assert.equal(stopped, 0);
    assert.equal(ctx.questNoticeEpoch, 0);
    ctx.applyLogEvent(ev);
    ctx.screenshotTrigger.sync();
    assert.equal(cancelled, 1);
    assert.equal(stopped, 1);
    assert.equal(ctx.screenshotConfirmedRaid, null);
    assert.equal(ctx.questNoticeEpoch, 1);
  }
});

test('已定位的有效截图目录才隐藏导入按钮，尊重常显和目录变更', async () => {
  const { hideScreenshotImport } = await import('../renderer/common/navigation-metrics.js');
  const shots = { path: 'shots', status: 'ok' };
  const config = { positionedShotDir: 'shots' };
  assert.equal(hideScreenshotImport({}, shots), false);
  assert.equal(hideScreenshotImport(config, shots), true);
  assert.equal(hideScreenshotImport(config, { ...shots, status: 'missing' }), false);
  assert.equal(hideScreenshotImport(config, { ...shots, path: 'new' }), false);
  assert.equal(hideScreenshotImport({ ...config, alwaysShowImport: true }, shots), false);
});

test('只提前首张，等待助手就绪后恢复普通间隔，手动 OO、迟到和切局时撤销', () => {
  let now = 1000, ready = false, pending = true, timer;
  let ctx = { raid:1, session:'a', key:'KeyM', min:6,max:10 };
  const attempts = [];
  const trigger = createScreenshotTrigger({
    getContext:()=>ctx, now:()=>now, random:()=>0.5,
    makeWorker:()=>({ press(vk){if(!ready)return false; attempts.push(vk);return true;}, stop(){} }),
    schedule:(fn,ms)=>(timer={fn,ms}), cancel:()=>{timer=null;},
  });
  trigger.prioritizeOpening(1000,()=>pending);
  assert.equal(timer.ms,2200);
  now+=timer.ms;timer.fn();
  assert.equal(timer.ms,150);
  ready=true;
  now+=timer.ms;timer.fn();
  assert.deepEqual(attempts,[77]);
  assert.equal(timer.ms,8000);
  trigger.prioritizeOpening(now,()=>pending);
  pending=false;
  now+=timer.ms;timer.fn();
  assert.equal(timer.ms,8000);
  trigger.prioritizeOpening(now-4000,()=>true);
  assert.equal(timer.ms,8000);
  trigger.prioritizeOpening(now,()=>true);
  ctx=null;now+=timer.ms;
  const fire=timer.fn;timer=null;fire();
  assert.equal(timer,null);
  assert.deepEqual(attempts,[77]);
});
