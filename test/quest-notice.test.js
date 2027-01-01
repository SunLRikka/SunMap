const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseQuestNotice, questNoticeBoxes, recognizeQuestNotice } = require('../src/quest-notice');

// 用 BGRA 色块复现图标大小、位置和亮度，不保存用户截图或场景。
function frame(width = 2560, height = 1440) {
  const pixels = Buffer.alloc(width * height * 4);
  const scale = height / 1440;
  function icon(bottom = 27, bgra = [36, 216, 237, 255]) {
    const cx = width - Math.round(644 * scale), cy = height - Math.round(bottom * scale);
    const radius = Math.round(8 * scale);
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
      const d = Math.hypot(x, y);
      if (d <= radius && d >= radius * 0.45) pixels.set(bgra, ((cy + y) * width + cx + x) * 4);
    }
  }
  return { width, height, pixels, icon };
}

test('只接受两种完整任务通知，保留任务名和模式，不猜完成的子目标', () => {
  const title = '生存者之路-省吃俭用';
  assert.deepEqual(parseQuestNotice('次要任务已完成: 生存者之路 - 省吃俭用'), { kind: 'objective', title });
  assert.deepEqual(parseQuestNotice('次要任务已完成：生存者之路-省吃俭用'), { kind: 'objective', title });
  assert.deepEqual(parseQuestNotice('任务 生存者之路-省吃俭用已达成要求'), { kind: 'requirements', title });
  assert.deepEqual(parseQuestNotice('任务赚点快钱-1（PVE）\n已达成要求'), { kind: 'requirements', title: '赚点快钱-1(PVE)' });
  for (const text of [null, '', '任务已达成要求', '次要任务已完成：', '任务 武力说服', '任务失败', '搜索经验 - 物品 (13)',
    '次要任务已完成: 武力说服\n次要任务已完成: 快枪手', '任务武力说服已达成要求\n任务快枪手已达成要求']) {
    assert.equal(parseQuestNotice(text), null, text);
  }
});

test('右下金色图标按高度缩放和靠右定位，只识别图标右侧对应行', async () => {
  for (const [width, height] of [[2560, 1440], [1920, 1080], [3440, 1440], [3840, 2160]]) {
    const shot = frame(width, height);
    shot.icon();
    let calls = 0;
    const result = await recognizeQuestNotice({ ...shot, read: async box => {
      calls++;
      if (height === 1440) assert.deepEqual(box, { x: width - 626, y: 1397, w: 626, h: 34 });
      assert.equal(box.x + box.w, width);
      assert.ok(box.y + box.h <= height);
      return '任务 快枪手 已达成要求';
    } });
    assert.equal(calls, 1);
    assert.deepEqual(result, { kind: 'requirements', title: '快枪手' });
  }
});

test('坏帧、空图、绿色经验提示、同帧多条任务提示均不启动 OCR', async () => {
  const shot = frame();
  const skip = async image => assert.equal(await recognizeQuestNotice({ ...image, read: () => assert.fail('不应调用 OCR') }), null);
  await skip({ ...shot, pixels: null });
  await skip({ ...shot, pixels: shot.pixels.subarray(4) });
  await skip(shot);
  shot.icon(27, [48, 255, 188, 255]);
  await skip(shot);
  shot.icon(66);
  assert.deepEqual(questNoticeBoxes(shot.pixels, shot.width, shot.height), [{ x: 1934, y: 1358, w: 626, h: 34 }]);
  assert.equal(await recognizeQuestNotice({ ...shot, read: async () => '' }), null);
  shot.icon(105);
  await skip(shot);
});

const main = fs.readFileSync(require.resolve('../main.js'), 'utf8');
function part(start, end) {
  const i = main.indexOf(start), j = main.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i);
  return main.slice(i, j);
}
const watcher = new vm.Script(part('const raidShotImages =', 'const raidScreenshotJob =') +
  part('function backpackContext(', 'async function initializeGameInputHealth()') +
  part('function applyPosition(pos)', '\n// -----'));

function pipeline() {
  const calls = [], messages = [], pending = [];
  const location = { x: 21.25, y: -1.5, z: 90 };
  const info = { file: 'game.png', dir: __dirname, path: path.join(__dirname, 'game.png'), at: 10000, fileCreatedAt: 9900 };
  const frameData = frame(1280, 720);
  frameData.icon();
  const state = { mapId: 'woods', raidMapId: 'woods', raidRole: 'pmc', prestigeEpochs: {}, trail: [] };
  const settings = { screenshotsPath: __dirname, experimentalScreenshot:true, quests: { noticeCompletion: true } };
  const ctx = vm.createContext({
    ...require('../src/shot-pipeline'), ...require('../src/quest-notice'), ...require('../src/backpack-value-crops'),
    path, fs, performance, Date: { now: () => 10000 }, QUEST_SHOT_TMP_ROOT: __dirname, settings, state,
    raidSeenAt: 100, raidSession: 'raid', reallyQuit: false, questShot: null, backpackShotRevision: 0, ritualReceipts:null,
    importedScreenshotOriginals: new Set(),
    currentGameMode: () => 'pve', inRaidNow: () => true, mascotEnabled: () => true, paddleReady: true,
    mainWin: { isDestroyed: () => false, webContents: { send: (name, msg) => messages.push([name, { ...msg }]) } },
    screenshotTrigger: { takeAutomaticShot: () => false, resetTimer() {}, pausedAt:()=>false }, readWindowState: () => true,
    observeGameInput() {}, appLog() {}, saveSettings() {}, pushPosition() {},
    broadcast: patch => Object.assign(state, patch), setImmediate: fn => pending.push(fn),
    backpackHud: { revision: () => 1, gridRevision: () => 1 }, canAnalyzeBackpack: () => true,
    raidExtractCapture: { consume: (_info, _automatic, read) => read?.() },
    raidScreenshotJob: { consume: (_dir, _name, _ctx, read) => read?.() },
    deleteRaidScreenshot: () => calls.push('cleanup'),
    readCompleteRaidPng: async () => { calls.push('read'); return Buffer.alloc(1); },
    nativeImage: { createFromBuffer: () => ({
      isEmpty: () => false, getSize: () => ({ width: frameData.width, height: frameData.height }),
      toBitmap: () => frameData.pixels,
    }) },
  });
  watcher.runInContext(ctx);
  async function take(position = location) {
    if (ctx.handleWatchedScreenshot(info, position) && position) ctx.applyPosition({ ...position, ...info });
    await new Promise(setImmediate);
  }
  return { ctx, info, calls, messages, pending, take, location, frameData };
}

test('同一张 PNG 只读一次，定位和清理无需等待 OCR，手动和自动定位均只发送本人任务提示', async () => {
  for (const automatic of [false, true]) {
    const { ctx, info, take, calls, messages, pending, location } = pipeline();
    ctx.screenshotTrigger.takeAutomaticShot = () => automatic;
    await take();
    assert.equal(ctx.state.positionAt, info.at);
    assert.deepEqual(calls, ['read', 'cleanup']);
    assert.equal(pending.length, 1);
    const received = Promise.withResolvers();
    const notify = ctx.mainWin.webContents.send;
    ctx.mainWin.webContents.send = (...args) => { notify(...args); received.resolve(); };
    ctx.appLog = reason => received.reject(new Error(reason));
    let crop;
    ctx.paddleRequest = (cmd, _timeout, valid) => {
      assert.equal(valid(), true);
      crop = cmd.match(/^f "(.+\.bmp)"$/)[1];
      assert.equal(fs.readFileSync(crop).toString('ascii', 0, 2), 'BM');
      return '次要任务已完成: 生存者之路-省吃俭用';
    };
    pending.shift()();
    await received.promise;
    assert.equal(fs.existsSync(path.dirname(crop)), false);
    assert.deepEqual(messages, [['quest:notice', { ...location, at: info.at, mode: 'pve', mapId: 'woods',
      kind: 'objective', title: '生存者之路-省吃俭用' }]]);
  }
});

test('自动帧落盘时打开背包、搜刮、失焦、换局或被手动截图抢先，不进定位和识别', async () => {
  for (const change of [
    ctx=>{ctx.readWindowState=key=>key==='foreground';},ctx=>{ctx.readWindowState=()=>null;},
    ctx=>{ctx.readWindowState=key=>key==='mouse';},ctx=>{ctx.screenshotTrigger.pausedAt=()=>true;},
    ctx=>{ctx.raidSession='new';},ctx=>{ctx.backpackShotRevision++;},ctx=>{ctx.settings.experimentalScreenshot=false;},
  ]) {
    const {ctx,take,calls,pending} = pipeline();
    ctx.screenshotTrigger.takeAutomaticShot=()=>true;
    const before = ctx.readWindowState;
    const pendingProbe = key=>Promise.resolve().then(()=>(ctx.readWindowState===pendingProbe ? before : ctx.readWindowState)(key));
    ctx.readWindowState=pendingProbe;
    const capture=take();
    change(ctx);
    await capture;
    assert.equal(ctx.state.positionAt,undefined,String(change));
    assert.deepEqual(calls,['cleanup'],String(change));
    assert.deepEqual(pending,[]);
  }
});

test('未开启、无定位、离局、Scav、截图弹窗、指针未锁定、失焦和旧图均不排队', async () => {
  for (const edit of [
    c => { c.settings.quests.noticeCompletion = false; }, c => { c.settings.ocrEnabled = false; },
    c => { c.inRaidNow = () => false; }, c => { c.state.raidRole = 'scav'; }, c => { c.questShot = {}; },
    (c, info) => { c.importedScreenshotOriginals.add(info.path.toLowerCase()); },
    c => { c.readWindowState = key => key !== 'mouse'; }, c => { c.readWindowState = key => key !== 'foreground'; },
    c => { c.state.raidMapId = 'shoreline'; }, (c, info) => { info.fileCreatedAt = 50; },
    (c, info) => { info.fileCreatedAt = info.at - 6000; },
  ]) {
    const { ctx, take, pending, info } = pipeline();
    edit(ctx, info);
    await take();
    assert.equal(pending.length, 0, String(edit));
  }
  const { take, pending } = pipeline();
  await take(null);
  assert.equal(pending.length, 0);
});

test('任务 OCR 排队中切局、切档、关开关、转生、新定位、超时或报错，不回写过期结果', async () => {
  for (const change of [
    c => { c.raidSeenAt++; }, c => { c.raidSession = 'other'; }, c => { c.currentGameMode = () => 'regular'; },
    c => { c.settings.quests.noticeCompletion = false; }, c => { c.state.prestigeEpochs.pve = 1; },
    c => { c.state.positionAt++; }, c => { c.reallyQuit = true; }, c => { c.Date.now = () => 20000; },
    c => { c.state.raidRole = 'scav'; }, c => { c.state.position.x++; },
    c => { vm.runInContext('questNoticeEpoch++', c); }, () => { throw new Error('OCR failed'); },
  ]) {
    const { ctx, take, pending, messages } = pipeline();
    await take();
    let crop, canRun;
    ctx.paddleRequest = (cmd, _timeout, valid) => {
      crop = cmd.match(/^f "(.+\.bmp)"$/)[1];
      change(ctx);
      canRun = valid();
      return '任务 快枪手 已达成要求';
    };
    const done = Promise.withResolvers();
    const analyze = ctx.analyzeQuestNotice;
    ctx.analyzeQuestNotice = (...args) => analyze(...args).finally(done.resolve);
    pending.shift()();
    await done.promise;
    assert.ok(crop, String(change));
    assert.notEqual(canRun, true, String(change));
    assert.equal(fs.existsSync(path.dirname(crop)), false);
    assert.deepEqual(messages, []);
  }
});

test('延迟到达的旧定位和已清空的图片不解码或启动识别', async () => {
  const { ctx, take, info, pending } = pipeline();
  const input = Promise.withResolvers();
  ctx.readCompleteRaidPng = () => input.promise;
  await take();
  ctx.state.positionAt = info.at + 1;
  input.resolve(Buffer.alloc(1));
  await new Promise(setImmediate);
  assert.equal(pending.length, 0);
  ctx.readCompleteRaidPng = async () => null;
  await take();
  assert.equal(pending.length, 0);
});

test('任务通知只向预载订阅者传业务数据，取消订阅后不重复接收', () => {
  const source = fs.readFileSync(require.resolve('../preload.js'), 'utf8');
  const ipcRenderer = new (require('node:events').EventEmitter)();
  const api = vm.runInNewContext('({' + source.slice(source.indexOf('onQuestNotice:'), source.indexOf('  // 沙盒 preload', source.indexOf('onQuestNotice:'))) + '})', { ipcRenderer });
  const data = [], unsubscribe = api.onQuestNotice((...args) => data.push(args));
  ipcRenderer.emit('quest:notice', {}, 'message');
  unsubscribe();
  ipcRenderer.emit('quest:notice', {}, 'stale');
  assert.deepEqual(data, [['message']]);
});
