'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createRaidExtractCapture } = require('../src/raid-extracts-capture');
const { ScreenshotWatcher } = require('../src/screenshot-watcher');

const row = (text, left) => ({ text, confidence: 0.99, box: [[left, 20], [left + 120, 20], [left + 120, 40], [left, 40]] });
const shotPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/uZkAAAAASUVORK5CYII=', 'base64');

async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sunmap-extract-test-'));
  const directory = path.join(root, 'shots');
  await fs.mkdir(directory);
  const tempRoot = path.join(root, 'ocr');
  const commands = [], published = [], logged = [];
  let context = { mapId: 'customs', session: 'one', startedAt: 1, directory };
  let clock = 1_000;
  let timer;
  let empty = false;
  const controller = createRaidExtractCapture({
    getContext: () => context,
    getExtracts: id => id === 'customs' ? [{ id: 'gate', name: '3号门' }] : [],
    isForeground: async () => true,
    ensureReady: async () => true,
    now: () => clock,
    schedule: fn => (timer = fn), cancel: fn => { if (timer === fn) timer = null; },
    async request(wire, _timeout, valid) {
      if (!valid()) return null;
      const cmd = JSON.parse(wire);
      commands.push(cmd);
      if (cmd.file) assert.deepEqual(await fs.readFile(cmd.file), shotPng);
      await fs.writeFile(cmd.captureFile, 'normalized-crop');
      return JSON.stringify({ lines: empty ? [] : [row('撤离点01 3号门 已开放', 10)] });
    },
    decodeImage: () => ({ width: 615, height: 720 }),
    tempRoot, publish: value => published.push(value), log: line => logged.push(line),
    ...options,
  });
  // Drive the same dispatch callback as main: onAny precedes onPosition.
  const watcher = new ScreenshotWatcher(directory, () => {}, () => {}, controller.queueScreenshot);
  watcher.start();
  t.after(async () => {
    watcher.stop();
    controller.invalidate();
    const children = await fs.readdir(tempRoot).catch(() => []);
    for (const name of children) {
      const dir = path.join(tempRoot, name);
      for (const file of await fs.readdir(dir).catch(() => [])) await fs.unlink(path.join(dir, file)).catch(() => {});
      await fs.rmdir(dir).catch(() => {});
    }
    for (const file of await fs.readdir(directory)) await fs.unlink(path.join(directory, file));
    await fs.rmdir(directory);
    await fs.rmdir(tempRoot).catch(() => {});
    await fs.rmdir(root);
  });
  return { commands, published, logged, tempRoot, directory, controller,
    setAuto: value => { context.auto = value; },
    setShotWindow: seconds => { context.shotWindowSec = seconds; },
    advance: ms => { clock += ms; }, rescan: () => watcher.rescan(false), live: () => timer?.(),
    empty: () => { empty = true; }, changeRaid: () => { context = { ...context, session: 'two' }; },
    press: () => { controller.hotkey.keydown(); controller.hotkey.keyup(); clock += 100; controller.hotkey.keydown(); controller.hotkey.keyup(); },
  };
}

test('OO 接受时限内的截图，下一次按键采用新时限', async t => {
  const f = await fixture(t, { read: async () => shotPng });
  const info = { path: path.join(f.directory, 'hud.png'), dir: f.directory, at: 99999 };
  f.press();
  f.advance(5001);
  assert.equal(f.controller.consume(info), undefined);
  f.setShotWindow(7);
  f.press();
  f.advance(7000);
  await f.controller.consume(info);
  assert.equal(f.published.length, 1);
  f.press();
  f.advance(7001);
  assert.equal(f.controller.consume(info), undefined);
});

test('O 截图只校时，OO 截图同时识别撤离点，等待消费结束', async t => {
  const times = [];
  const f = await fixture(t, {
    calibrate: (at, seconds) => times.push([at, seconds]),
    read: async () => shotPng,
    request: async wire => {
      const cmd = JSON.parse(wire);
      await fs.writeFile(cmd.captureFile, 'crop');
      return JSON.stringify({ lines: [row('03:40', 420), row('撤离点01 3号门 已开放', 10)] });
    },
  });
  const shot = () => f.controller.consume({ path: path.join(f.directory, 'hud.png'), dir: f.directory,
    fileCreatedAt: 100, at: 99999 });
  f.controller.hotkey.keydown();
  f.controller.hotkey.keyup();
  await shot();
  assert.equal(f.published.length, 0);
  f.advance(800);
  f.press();
  await shot();
  assert.deepEqual(times, [[100,220],[100,220]]);
  assert.match(f.logged.at(-1), /3号门=available/);
  assert.doesNotMatch(f.logged.at(-1), /撤离点01|03:40/);
  assert.equal(f.published.length, 1);
});

test('缺少局内日志时，OO 用当前地图实时识别 Scav 出口', async t => {
  const captured = [];
  const f = await fixture(t, {
    getContext: () => ({ mapId: 'streets', startedAt: 0, fallback: true }),
    getExtracts: () => [
      { id: 'vent', faction: 'scav', name: '通风管道' },
      { id: 'catacomb', faction: 'scav', name: '墓穴入口' },
      { id: 'pmc', faction: 'pmc', name: '院子' },
    ],
    async request(wire) {
      const cmd = JSON.parse(wire);
      assert.ok(cmd.raidHud);
      assert.equal(cmd.file, undefined);
      await fs.writeFile(cmd.captureFile, 'normalized-crop');
      return JSON.stringify({ lines: [row('撤离点01 通风管道 已开放', 10), row('撤离点02 墓穴入口 已开放', 10)] });
    },
    publish: (result, source) => captured.push({ result, source }),
  });
  f.press();
  f.live();
  await until(() => captured.length === 1);
  assert.equal(captured[0].source.fallback, true);
  assert.deepEqual(captured[0].result.entries.map(entry => entry.id), ['vent', 'catacomb']);
});

async function until(condition) {
  for (let n = 0; n < 200; n++) {
    if (await condition()) return;
    await delay(5);
  }
  assert.fail('timed out waiting for capture result');
}

const gate = { mapId: 'customs', entries: [{ id: 'gate', status: 'available' }] };

test('OO hotkey and watcher accept a late complete screenshot while the live fallback is awaiting readiness', async t => {
  let resumeLive;
  let readinessCalls = 0;
  const f = await fixture(t, { ensureReady: () => ++readinessCalls === 1 ? new Promise(resolve => { resumeLive = resolve; }) : true });
  f.press();
  f.advance(350);
  f.live();
  await until(() => !!resumeLive);
  const file = path.join(f.directory, 'new.png');
  await fs.writeFile(file, shotPng.subarray(0, 40));
  await f.rescan();
  await fs.appendFile(file, shotPng.subarray(40));
  await f.controller.waitForRead(file);
  await until(() => f.published.length === 1);
  resumeLive(true);
  assert.deepEqual(f.published, [gate]);
  assert.equal(f.commands.length, 1);
  assert.ok(f.commands[0].file);
  assert.deepEqual(f.commands[0].raidHud, [615, 720, 1080]);
  await until(async () => (await fs.readdir(f.tempRoot)).length === 0);
});

test('OO falls back to cropped coordinates and zero results preserve the last valid list', async t => {
  const f = await fixture(t);
  f.press();
  f.live();
  await until(() => f.published.length === 1);
  f.empty();
  f.press();
  f.live();
  await until(() => f.logged.some(line => line.startsWith('0 个点')));
  assert.deepEqual(f.published, [gate]);
  assert.deepEqual(f.commands.map(cmd => cmd.raidHud), Array(3).fill([615, 720, 1080]));
  await until(async () => (await fs.readdir(f.tempRoot)).length === 0);
});

test('raid session changes during readiness cancel dispatch and publication', async t => {
  let ready;
  const f = await fixture(t, { ensureReady: () => new Promise(resolve => { ready = resolve; }) });
  f.press();
  f.live();
  await until(() => !!ready);
  f.changeRaid();
  ready(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.commands, []);
  assert.deepEqual(f.published, []);
});

test('a timely live capture can complete after the dispatch deadline', async t => {
  let captured, sendReply;
  const f = await fixture(t, { async request(wire, _timeout, valid) {
    assert.equal(valid(), true);
    const cmd = JSON.parse(wire);
    await fs.writeFile(cmd.captureFile, 'live-crop');
    return new Promise(resolve => {
      captured = true;
      sendReply = () => resolve(JSON.stringify({ lines: [row('撤离点01 3号门 已开放', 10)] }));
    });
  } });
  f.press();
  f.advance(350);
  f.live();
  await until(() => captured);
  f.advance(2_000);
  sendReply();
  await until(() => f.published.length === 1);
  assert.deepEqual(f.published, [gate]);
  await until(async () => (await fs.readdir(f.tempRoot)).length === 0);
});

test('OO retries a blank live frame and accepts a known HUD on the same crop-local coordinates', async t => {
  let captures = 0;
  const f = await fixture(t, { async request(wire, _timeout, valid) {
    assert.equal(valid(), true);
    const cmd = JSON.parse(wire);
    assert.deepEqual(cmd.raidHud, [615, 720, 1080]);
    await fs.writeFile(cmd.captureFile, 'live-crop');
    return JSON.stringify({ lines: ++captures === 1 ? [] : [row('撤离点01 3号门 已开放', 10)] });
  }, decodeImage: () => ({ width: 615, height: 720 }) });
  f.press();
  f.advance(350);
  f.live();
  await until(() => f.published.length === 1);
  assert.equal(captures, 2);
  assert.deepEqual(f.published, [gate]);
});

test('OO associates a late game PNG after two blank live frames', async t => {
  const f = await fixture(t, { async request(wire) {
    const cmd = JSON.parse(wire);
    assert.deepEqual(cmd.raidHud, [615, 720, 1080]);
    await fs.writeFile(cmd.captureFile, 'normalized-crop');
    if (!cmd.file) return JSON.stringify({ lines: [] });
    assert.deepEqual(await fs.readFile(cmd.file), shotPng);
    return JSON.stringify({ lines: [row('撤离点01 3号门 已开放', 95)] });
  } });
  f.press();
  f.advance(350);
  f.live();
  await until(() => f.logged.some(line => line.includes('2 次采集')));
  f.advance(2090);
  const file = path.join(f.directory, 'late.png');
  await fs.writeFile(file, shotPng);
  await f.rescan();
  await until(() => f.published.length === 1);
  assert.deepEqual(f.published, [gate]);
});

test('OO 等列表淡入再取实时帧，校时扣除 OCR 等待，超过时限不再取帧', async t => {
  let timer, times = [], count = 0;
  const f = await fixture(t, {
    schedule(fn, ms) { timer = { fn, ms }; return fn; },
    calibrate(at, seconds) { times.push([at, seconds]); },
    async request(wire, timeout, valid) {
      f.advance(100);
      assert.ok(valid());
      count++;
      const cmd = JSON.parse(wire);
      await fs.writeFile(cmd.captureFile, 'crop');
      f.advance(2400);
      return JSON.stringify({ lines: [row('03:40', 420), row('撤离点01 3号门 已开放', 10)] });
    },
  });
  f.press();
  assert.ok(timer.ms > 600 && timer.ms < 1500);
  f.advance(timer.ms);
  timer.fn();
  await until(() => f.published.length === 1);
  assert.deepEqual(times, [[1100 + timer.ms + 100, 220]]);
  f.press();
  f.advance(1501);
  timer.fn();
  await delay(15);
  assert.equal(count, 1);
});

test('OO 首张只有倒计时允许补一张，单按 O 不调用实时采集也不消费第二张', async t => {
  const calls = [];
  const f = await fixture(t, {
    calibrate() {}, read: async () => shotPng,
    async request(wire) {
      const cmd = JSON.parse(wire);
      calls.push(cmd.file ? 'file' : 'live');
      await fs.writeFile(cmd.captureFile, 'crop');
      return JSON.stringify({ lines: [row(calls.length === 3 ? '撤离点01 3号门 已开放' : '03:40', 420)] });
    },
  });
  const shot = n => f.controller.consume({ path: path.join(f.directory, n + '.png'), dir: f.directory, at: 99999 });
  f.controller.hotkey.keydown();
  f.controller.hotkey.keyup();
  await shot(1);
  assert.equal(shot(2), undefined);
  f.advance(800);
  f.press();
  await shot(3);
  assert.deepEqual(f.published, []);
  await shot(4);
  assert.deepEqual(f.published, [gate]);
  assert.equal(shot(5), undefined);
  f.live();
  await delay(15);
  assert.deepEqual(calls, ['file', 'file', 'file']);
});

test('OO 实时帧建立无日志战局后，同次游戏截图覆盖出口且不合并旧列表', async t => {
  const context = { mapId: 'customs', session: 's', startedAt: 0, fallback: true };
  let result;
  const f = await fixture(t, {
    getContext: () => context, read: async () => shotPng,
    getExtracts: () => [{ id: 'old', name: '3号门' }, { id: 'new', name: '通往储备站的铁路' }],
    request: async wire => {
      const cmd = JSON.parse(wire);
      await fs.writeFile(cmd.captureFile, 'crop');
      return JSON.stringify({ lines: [row('撤离点01 ' + (cmd.file ? '通往储备站的铁路' : '3号门') + ' 已开放', 10)] });
    },
    publish(raid, { at }) {
      result = raid;
      if (context.fallback) Object.assign(context, { fallback: false, startedAt: at });
    },
  });
  context.directory = f.directory;
  f.press();
  f.live();
  for (let i = 0; !result && i < 100; i++) await delay(5);
  assert.deepEqual(result.entries.map(e => e.id), ['old']);
  await f.controller.consume({ dir: f.directory, path: path.join(f.directory, 'hud.png'), at: 1300 });
  assert.deepEqual(result.entries.map(e => e.id), ['new']);
});

test('新局只触发一次，关闭自动截图、旧日志和切换会话不采集', async t => {
  const f = await fixture(t);
  f.controller.opening(1000);
  assert.equal(f.live(), undefined);
  f.setAuto(true);
  f.controller.opening(-3000);
  f.controller.opening(1000);
  f.live();
  await until(() => f.published.length);
  assert.deepEqual(f.published, [gate]);
  f.controller.opening(1000);
  f.live();
  f.changeRaid();
  f.controller.opening(1000);
  f.setAuto(false);
  f.live();
  await delay(25);
  assert.equal(f.commands.length, 1);
});

test('进场自动截图可补录撤离列表，手动 OO 优先且不接收迟到的自动图', async t => {
  const f = await fixture(t, { read: async () => shotPng });
  const info = { dir:f.directory, path:path.join(f.directory,'auto.png'), at:7000 };
  f.setAuto(true);
  f.controller.opening(1000);
  f.advance(6000);
  await f.controller.consume(info, true);
  assert.deepEqual(f.published, [gate]);
  f.press();
  assert.equal(f.controller.consume({ ...info, at:8000 }, true), undefined);
  await f.controller.consume({ ...info, at:8000 });
  assert.deepEqual(f.published, [gate, gate]);
});

test('主动截图进场与 OO 等游戏 PNG，读图期间到点也只执行一次文件 OCR', async t => {
  let timer, resume;
  const f = await fixture(t, {
    schedule(fn, ms) { timer = { fn, ms }; return fn; },
    read: () => new Promise(resolve => { resume = resolve; }),
  });
  f.setAuto(true);
  const info = { dir:f.directory, path:path.join(f.directory,'game.png'), at:99999 };
  for (const opening of [true, false]) {
    if (opening) f.controller.opening(1000);
    else f.press();
    assert.ok(timer.ms > 2700 && timer.ms <= 3200);
    f.advance(2700);
    resume = null;
    const done = f.controller.consume(info, opening);
    await until(() => resume);
    f.advance(timer.ms - 2700);
    timer.fn();
    resume(shotPng);
    await done;
    timer.fn();
  }
  assert.deepEqual(f.published, [gate, gate]);
  assert.deepEqual(f.commands.map(cmd => !!cmd.file), [true, true]);
});

test('主动截图缺失时按时兜底，超过调度时限或短窗口不延长采集', async t => {
  let timer;
  const f = await fixture(t, { schedule(fn, ms) { timer = { fn, ms }; return fn; } });
  f.setAuto(true);
  f.advance(500);
  f.controller.opening(1000);
  assert.equal(timer.ms, 2500);
  f.advance(timer.ms);
  timer.fn();
  await until(() => f.published.length);
  assert.equal(f.commands[0].file, undefined);
  f.press();
  f.advance(timer.ms + 401);
  timer.fn();
  await delay(15);
  assert.equal(f.commands.length, 1);
  f.setShotWindow(2);
  f.press();
  assert.ok(timer.ms + 400 <= 2000);
});

test('实时帧排队时 PNG 抢先，坏图在有效期内仍可回退一次', async t => {
  let queued, release, calls = 0;
  const f = await fixture(t, {
    read: () => new Promise(resolve => { release = resolve; }),
    async request(wire, timeout, valid) {
      if (!queued) await new Promise(resolve => { queued = resolve; });
      if (!valid()) return null;
      calls++;
      const cmd = JSON.parse(wire);
      assert.equal(cmd.file, undefined);
      await fs.writeFile(cmd.captureFile, 'crop');
      return JSON.stringify({ lines: [row('撤离点01 3号门 已开放', 10)] });
    },
  });
  f.setAuto(true);
  f.press();
  f.advance(3000);
  f.live();
  await until(() => queued);
  const done = f.controller.consume({ dir:f.directory, path:path.join(f.directory,'bad.png'), at:4100 });
  await until(() => release);
  queued();
  await until(async () => (await fs.readdir(f.tempRoot)).length === 0);
  assert.equal(calls, 0);
  release(null);
  await done;
  await until(() => f.published.length);
  assert.equal(calls, 1);
  assert.deepEqual(f.published, [gate]);
});

test('开局实时帧只读到一行后仍可用自动截图补全，不丢转移点或回退状态', async t => {
  const f = await fixture(t, {
    getExtracts: () => [{id:'gate',name:'3号门'},{id:'exit',name:'郊区'}],
    getTransits: () => [{id:'factory',description:'前往工厂'}],
    read: async()=>shotPng,
    async request(wire) {
      const cmd = JSON.parse(wire);
      await fs.writeFile(cmd.captureFile,'crop');
      const transit = row('转移点01前往工厂',10);
      transit.box.forEach(p=>{p[1]+=60;});
      return JSON.stringify({lines:cmd.file ? [row('撤离点02 郊区 已开放',30)] :
        [row('撤离点01 3号门 已开放',10),transit]});
    },
  });
  f.setAuto(true);
  const pending = f.controller.opening(1000);
  assert.equal(pending(),true);
  f.live();
  await until(()=>f.published.length===1);
  f.advance(2200);
  await f.controller.consume({dir:f.directory,path:path.join(f.directory,'auto.png'),at:3200},true);
  assert.equal(pending(),false);
  assert.deepEqual(f.published[1],{mapId:'customs',entries:[...gate.entries,{id:'exit',status:'available'}],transitIds:['factory']});
  assert.equal(f.controller.opening(1000),undefined);
});

test('同局重连只读到一行时保留其余撤离点和转移点，手动 OO 可替换列表', async t => {
  const f = await fixture(t,{read:async()=>shotPng});
  f.setAuto(true);
  const other = {id:'exit',status:'conditional'};
  const previous = {mapId:'customs',entries:[{id:'gate',status:'unavailable'},other],transitIds:['factory']};
  f.controller.opening(1000,previous);
  f.live();
  await until(()=>f.published.length===1);
  f.advance(2200);
  await f.controller.consume({dir:f.directory,path:path.join(f.directory,'auto.png'),at:3200},true);
  const full = {...gate,entries:[...gate.entries,other],transitIds:['factory']};
  assert.deepEqual(f.published,[full,full]);
  assert.equal(previous.entries[0].status,'unavailable');
  f.press();
  f.live();
  await until(()=>f.published.length===3);
  assert.deepEqual(f.published[2],gate);
  f.advance(12000);
  f.controller.opening(15300,{...previous,mapId:'woods'});
  f.live();
  await until(()=>f.published.length===4);
  assert.deepEqual(f.published[3],gate);
});

test('同一战局重连再进场可接新图，过期 OO 不阻塞，拒绝旧图和重复进场日志', async t => {
  const f = await fixture(t,{read:async()=>shotPng});
  f.setAuto(true);
  const pending = f.controller.opening(1000);
  f.press();
  assert.equal(pending(),false);
  f.advance(11000);
  assert.equal(f.controller.opening(1000),undefined);
  const reentry = f.controller.opening(12100);
  assert.equal(reentry(),true);
  const info = {dir:f.directory,path:path.join(f.directory,'auto.png'),at:12200,fileCreatedAt:11000};
  assert.equal(f.controller.consume(info,true),undefined);
  await f.controller.consume({...info,fileCreatedAt:12200},true);
  assert.deepEqual(f.published,[gate]);
  assert.equal(f.controller.opening(12100),undefined);
});
