'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createWikiFetch } = require('../tools/lib/wiki-fetch');

const base = 'https://www.eftarkov.com/task/';
function setup(t, respond) {
  const dir = fs.mkdtempSync(path.join(__dirname, '../build/wiki-test-'));
  t.after(() => {
    const files = fs.readdirSync(dir);
    assert.ok(!files.includes('request.lock') && !files.some(file => file.endsWith('.part')));
    for (const file of files) fs.unlinkSync(path.join(dir, file));
    fs.rmdirSync(dir);
  });
  const calls = [];
  let time = Date.now();
  const advance = ms => { time += ms; };
  const start = () => createWikiFetch({ dir, now: () => time, wait: advance, request: async (url, opts) => {
    calls.push({ time, url, opts });
    return respond(url);
  } });
  return { start, advance, calls, dir };
}

test('中文站维护脚本共用请求间隔和半小时上限，缓存命中不计次数，切换脚本仍有效', async t => {
  const { start, advance, calls } = setup(t, url => new Response(url));
  const read = start();
  const [a, b, c] = await Promise.all(['a', 'b', 'a'].map(id => read(base + id)));
  assert.equal(await a.text(), await c.text());
  assert.equal(await b.text(), base + 'b');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].time - calls[0].time, 30000);
  assert.equal(calls[0].opts.redirect, 'manual');
  await assert.rejects(start()(base + 'c'), /半小时/);
  assert.equal(await (await start()(base + 'a')).text(), base + 'a');
  assert.equal(calls.length, 2);
  advance(1800000);
  await start()(base + 'c');
  assert.equal(calls.length, 3);
});

test('过载页、非成功响应和断线均停止，冷却写入磁盘且错误页不入缓存', async t => {
  for (const status of [200, 403, 429, 503, 579, 0]) {
    const { start, advance, calls } = setup(t, () => {
      if (!status) throw Error('断线');
      return new Response(status === 200 ? 'Overload limit' : '', { status });
    });
    await assert.rejects(start()(base + 'a'), /暂停抓取/);
    advance(status ? 5 * 3600000 : 60000);
    await assert.rejects(start()(base + 'a'), /冷却/);
    assert.equal(calls.length, 1);
  }
});

test('遵守长于六小时的 Retry-After，行情模式隔离，不接受站外链接', async t => {
  const { start, advance, calls } = setup(t, () => calls.length === 1 ? new Response('a')
    : new Response('wait', { headers: { 'Retry-After': '43200' } }));
  const read = start();
  await assert.rejects(read('https://example.org'), /地址无效/);
  await read(base + 'a', { variant: 'pve' });
  await assert.rejects(read(base + 'a', { variant: 'regular' }), /限流/);
  advance(10 * 3600000);
  await assert.rejects(start()(base + 'a'), /冷却/);
  assert.equal(calls.length, 2);
});

test('重叠的两个脚本只允许一个发出请求，结束后释放占用', async t => {
  const { promise, resolve } = Promise.withResolvers();
  const ready = Promise.withResolvers();
  const { start, calls } = setup(t, () => { ready.resolve(); return promise; });
  const pending = start()(base + 'a');
  await ready.promise;
  try {
    await assert.rejects(start()(base + 'b'), /已有维护脚本/);
  } finally {
    resolve(new Response('ok'));
    await pending;
  }
  await start()(base + 'a');
  assert.equal(calls.length, 1);
});
