'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLiveShotQueue } = require('../src/live-shot-queue');

function singleCapture(mode, hooks = {}) {
  const source = require('node:fs').readFileSync('main.js', 'utf8');
  const api = ['liveShotAnalysis', 'setLiveShots', 'finishSingleShots', 'questShotRecognize'].map(name => {
    const start = source.indexOf((name === 'liveShotAnalysis' ? '' : 'async ') + 'function ' + name + '(');
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
  const sender = { isDestroyed: () => false };
  const calls = [], reports = [];
  const shot = { id: 'one', mode, gameMode: 'pve', files: [{ path: 'first' }] };
  const ctx = {
    questShot: shot, settings: {}, stashShotOwner: sender, paddleReady: true, paddleProc: true,
    createLiveShotQueue, verifyStashShotSender() {}, appLog() {}, currentGameMode: () => 'pve',
    questShotStop() { ctx.questShot = null; },
    scanProgressReporter: (owner, entry, id) => data => reports.push({ entry, id, ...data }),
    createTextReader() {}, stashScanTable: () => ({ table: {}, sellHints: true }),
    ensureQuestTasks() {}, buildQuestIndex() {}, questShotSnapshot: () => ({ id: shot.id }),
    scanStashFile(path, roi) { calls.push(['stash', path, roi]); return { matched: [] }; },
    scanTraderStatus(_event, _token, file) { calls.push(['traders', file.path, null]); return { screenshots: [] }; },
    scanQuestFile(type, file) { calls.push([type, file.path, null]); return { matched: [] }; },
    ...hooks,
  };
  require('node:vm').runInNewContext(api, ctx);
  const event = { sender };
  return { ctx, shot, calls, reports, event,
    start: roi => ctx.setLiveShots(event, shot.id, true, roi),
    finish: () => ctx.finishSingleShots(event, shot.id),
  };
}

test('单项入口跳过自动分类，导入与监听统一预读，末张写完再按文件复用', async () => {
  for (const mode of ['character', 'trader', 'story', 'hideout', 'stash', 'traders']) {
    const { shot, calls, reports, start, finish } = singleCapture(mode);
    await start();
    const gate = Promise.withResolvers();
    const last = { path: 'last' };
    shot.writes = new Set([gate.promise.then(() => {
      shot.files.push(last);
      shot.live.add(last);
    })]);
    const done = finish();
    assert.equal(shot.finishing, true);
    await assert.rejects(finish(), /已切换/);
    gate.resolve();
    await done;
    const roi = mode === 'stash' ? 'auto' : null;
    assert.deepEqual(calls, [[mode, 'first', roi], [mode, 'last', roi]]);
    assert.deepEqual(shot.files.map(file => file.prepared.type), [mode, mode]);
    assert.equal(shot.live, null);
    assert.deepEqual(reports.at(-1), { entry: mode, id: 'one', phase: 'live', total: 2, done: 2, failed: 0 });
  }
});

test('关闭预读后提交任务或藏身处，也要等末张截图写完再移交识别', async () => {
  for (const mode of ['character', 'hideout']) {
    const { ctx, shot, event } = singleCapture(mode);
    Object.assign(ctx, {
      ocrScanEntries: new Set(),
      detachQuestShot() { ctx.questShot = null; return { shot }; },
      recognizeShotGroup: async (_event, _req, { shot }) => shot.files.map(file => file.path),
      disposeScanCapture() {},
    });
    const last = Promise.withResolvers();
    shot.writes = new Set([last.promise.then(() => shot.files.push({ path: 'last' }))]);
    const reading = ctx.questShotRecognize(event, { entry: mode === 'character' ? 'task' : mode });
    last.resolve();
    assert.deepEqual(await reading, ['first', 'last']);
  }
});

test('仓库切范围丢弃旧结果，关闭预读后不再收图，切回时重新分析当前列表', async () => {
  const { ctx, event, shot, calls, start, finish } = singleCapture('stash');
  await assert.rejects(ctx.setLiveShots({ sender: {} }, shot.id, true), /已切换/);
  await assert.rejects(start('bogus'), /无效仓库/);
  await start('stash');
  await start('container');
  await ctx.setLiveShots(event, shot.id, false);
  assert.equal(shot.live, null);
  shot.files.push({ path: 'late' });
  await start('auto');
  await finish();
  assert.deepEqual(calls.map(call => call[2]), ['stash', 'container', 'auto', 'auto']);
  assert.deepEqual(shot.files.map(file => file.prepared.roiMode), ['auto', 'auto']);
});

test('旧批次完成和提交不能覆盖新收集，游戏模式不匹配时拒绝核对', async () => {
  const gate = Promise.withResolvers();
  const { ctx, event, shot, start, finish } = singleCapture('character', { scanQuestFile: () => gate.promise });
  await start();
  const old = finish();
  ctx.questShot = { ...shot, id: 'two', files: [{ path: 'first' }], finishing: false, live: null };
  gate.resolve('已识别');
  await assert.rejects(old, /已切换/);
  assert.equal(ctx.questShot.files[0].prepared, undefined);
  assert.equal((await ctx.questShotRecognize(event, { entry: 'task', captureId: 'one' })).ok, false);
  ctx.currentGameMode = () => 'regular';
  await assert.rejects(ctx.finishSingleShots(event, 'two'), /游戏模式已切换/);
  assert.equal(ctx.questShot, null);
});

test('到图立即串行分析，提前结束只等在途图片，重复事件不会多识别', async () => {
  const gate = Promise.withResolvers(), calls = [], progress = [];
  const queue = createLiveShotQueue(async f => {
    calls.push(f);
    if (f === 1) await gate.promise;
    return { type: 'story', data: f };
  }, p => progress.push(p));
  queue.add(1);
  queue.add(1);
  queue.add(2);
  assert.deepEqual(calls, [1]);
  const done = queue.finish();
  queue.add(3);
  gate.resolve();
  const prepared = await done;
  assert.deepEqual(calls, [1, 2]);
  assert.deepEqual([...prepared.keys()], [1, 2]);
  assert.equal(prepared.get(2).data, 2);
  assert.deepEqual(progress.at(-1), { done: 2, total: 2, failed: 0 });
});

test('删除排队、识别中及已分析的图不会带入核对，重名图按文件对象区分', async () => {
  const gate = Promise.withResolvers(), seen = [], next = Promise.withResolvers();
  const files = Array.from({ length: 4 }, () => ({ name: 'same.png' }));
  const queue = createLiveShotQueue(async (file, check) => {
    seen.push(file);
    if (file === files[0]) await gate.promise;
    check();
    return { type: 'stash' };
  }, p => { if (p.done === 1) next.resolve(); });
  files.forEach(f => queue.add(f));
  queue.remove(files[0]);
  queue.remove(files[1]);
  gate.resolve();
  await next.promise;
  queue.remove(files[2]);
  const results = await queue.finish();
  assert.equal(results.size, 1);
  assert(results.has(files[3]));
  assert(!seen.includes(files[1]));
});

test('同一张图移除再加入时旧识别不能交付或消耗新任务', async () => {
  const gate = Promise.withResolvers();
  let calls = 0, oldCheck;
  const queue = createLiveShotQueue(async (file, check) => {
    if (++calls === 1) {
      oldCheck = check;
      await gate.promise;
      return 'stale';
    }
    check();
    return 'fresh';
  }, () => {});
  const file = { name: 'same.png' };
  queue.add(file);
  queue.remove(file);
  queue.add(file);
  gate.resolve();
  const result = await queue.finish();
  assert.equal(calls, 2);
  assert.equal(result.get(file), 'fresh');
  assert.throws(oldCheck, /移除/);
  assert.deepEqual(queue.status(), { done: 1, total: 1, failed: 0 });
});

test('单张失败可在提交时重试，未知类型只标记跳过，下一张能继续', async () => {
  const queue = createLiveShotQueue(async f => {
    if (f === 'bad') throw Error('lost engine');
    return { type: f === 'unknown' ? null : 'trader' };
  }, () => {});
  for (const f of ['bad', 'unknown', 'good']) queue.add(f);
  const result = await queue.finish();
  assert.deepEqual(queue.status(), { done: 3, total: 3, failed: 1 });
  assert.equal(result.get('bad'), undefined);
  assert.equal(result.get('unknown').type, null);
  assert.equal(result.get('good').type, 'trader');
});

test('切页或关闭中断预读，等待当前请求后不再发通知或处理后续图', async () => {
  const gate = Promise.withResolvers(), seen = [], progress = [];
  const queue = createLiveShotQueue(async f => {
    seen.push(f);
    await gate.promise;
    return { type: 'traders' };
  }, p => progress.push(p));
  queue.add('a');
  queue.add('b');
  const end = queue.cancel();
  gate.resolve();
  await end;
  assert.deepEqual(seen, ['a']);
  assert.deepEqual(progress, []);
  await assert.rejects(queue.finish(), /取消/);
});

test('剧情转后台后立刻收集另一批，前批等齐末张与预读，不读取或清理新会话', async () => {
  const gate = Promise.withResolvers();
  const { ctx, shot, event, start } = singleCapture('story', { scanQuestFile: () => gate.promise });
  let released;
  Object.assign(ctx, {
    ocrScanEntries: new Set(),
    detachQuestShot() { const shot = ctx.questShot; ctx.questShot = null; return { shot }; },
    recognizeShotGroup: (_, __, capture) => capture.shot.files.map(f => f.prepared.data),
    disposeScanCapture(capture) { released = capture.shot; },
  });
  await start();
  const copying = Promise.withResolvers();
  shot.writes = new Set([copying.promise.then(() => {
    const last = {path:'last'};
    shot.files.push(last);
    shot.live.add(last);
  })]);
  const result = ctx.questShotRecognize(event, { entry:'task', captureId:shot.id });
  assert.equal(ctx.questShot, null);
  const next = ctx.questShot = { id:'next', mode:'auto', files:[] };
  copying.resolve();
  gate.resolve('本批证据');
  assert.deepEqual(await result, ['本批证据', '本批证据']);
  assert.equal(released, shot);
  assert.equal(ctx.questShot, next);
  assert.deepEqual(next.files, []);
});

test('自动分类等待后台队列时先停收，提交仍收齐复制中的最后一张，不重复提交', async () => {
  const source = require('node:fs').readFileSync('main.js', 'utf8');
  const fn = name => {
    const start = source.indexOf('async function ' + name + '(');
    return source.slice(start, source.indexOf('\n}', start) + 2);
  };
  const gate = Promise.withResolvers();
  const shot = { mode: 'auto', files: ['first'] };
  const context = {
    questShot: shot,
    verifyStashShotSender() {},
    async copyQuestShot(capture, name) {
      await gate.promise;
      capture.files.push(name);
      return true;
    },
    detachQuestShot() { context.questShot = null; return { shot }; },
    recognizeMixedShots: (_, capture) => capture.shot.files,
  };
  const api = require('node:vm').runInNewContext([fn('questShotTakeFile'), fn('finishSingleShots'), fn('questShotRecognize')].join('\n') +
    '\n({ take: questShotTakeFile, freeze: () => finishSingleShots({}, questShot.id), submit: () => questShotRecognize({}, {entry:"auto"}) })', context);
  const last = api.take('last');
  await api.freeze();
  assert.equal(await api.take('while waiting'), false);
  const result = api.submit();
  assert.equal((await api.submit()).ok, false);
  assert.equal(await api.take('next'), false);
  gate.resolve();
  assert.equal(await last, true);
  assert.deepEqual(await result, ['first', 'last']);
  assert.equal(shot.writes.size, 0);
});
