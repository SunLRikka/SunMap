'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLiveShotQueue } = require('../src/live-shot-queue');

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

test('自动分类结束时收齐已经开始复制的最后一张，不接下一批，也不重复提交', async () => {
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
  const api = require('node:vm').runInNewContext(fn('questShotTakeFile') + '\n' + fn('questShotRecognize') +
    '\n({ take: questShotTakeFile, submit: () => questShotRecognize({}, {entry:"auto"}) })', context);
  const last = api.take('last'), result = api.submit();
  assert.equal((await api.submit()).ok, false);
  assert.equal(await api.take('next'), false);
  gate.resolve();
  assert.equal(await last, true);
  assert.deepEqual(await result, ['first', 'last']);
  assert.equal(shot.writes.size, 0);
});
