'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'renderer/library.js'), 'utf8');
const getTime = new Function('state', src.slice(src.indexOf('function upstreamDataTime()'),
  src.indexOf('function paintDataTime()')) + ';return upstreamDataTime()');

test('顶栏读取真实经济快照，忽略单件挂单、其他快照和本机时钟', () => {
  const economy = require('../data/economy-dump.json');
  assert.ok(Date.parse(economy.fetchedAt));
  assert.equal(getTime({ data: { economy } }), economy.fetchedAt);
  const state = { data: { market: { fetchedAt: economy.fetchedAt }, economy: {
    items: [{ p: { regular: { updated: economy.fetchedAt } } }],
  } } };
  for (const value of [undefined, '', null, 123, 'invalid', '2026-02-30T00:00:00Z']) {
    state.data.economy.fetchedAt = value;
    assert.equal(getTime(state), null);
  }
  state.data.economy.fetchedAt = '2026-01-02T03:04:05Z';
  assert.equal(getTime(state), state.data.economy.fetchedAt);
  assert.equal(getTime({ data: {} }), null);
});

test('实际拉取脚本仅在成功写入后发布响应时间，重用缓存不前移，失败保留旧快照', async () => {
  const script = fs.readFileSync(path.join(ROOT, 'tools/fetch-economy.js'), 'utf8');
  const files = new Map();
  const output = path.join(ROOT, 'data', 'economy-dump.json');
  const date = 'Sun, 01 Nov 2026 12:34:56 GMT';
  let responseDate = date, online = true, writeFails = false, repairs = 0;
  const fakeFs = {
    existsSync: f => files.has(f), readFileSync: f => files.get(f),
    statSync: f => ({ size: Buffer.byteLength(files.get(f)) }),
    mkdirSync() {}, writeFileSync: (f, data) => files.set(f, data),
    renameSync: (a, b) => {
      if (writeFails && b === output) throw Error('write failed');
      files.set(b, files.get(a));
      files.delete(a);
    },
    unlinkSync: f => files.delete(f),
  };
  const run = (refresh = true) => vm.runInNewContext(script, {
    __dirname: path.join(ROOT, 'tools'), console: { log() {}, warn() {} },
    process: { env: {}, argv: refresh ? ['--refresh'] : [], pid: 1 },
    require: id => id === 'fs' ? fakeFs : id === './fetch-item-icons' ? {
      syncItemIcons: () => { repairs++; assert.ok(files.has(output)); },
    } : require(id),
    fetch: async url => {
      if (!online) throw Error('offline');
      return { ok: true, headers: { get: () => responseDate },
        text: async () => JSON.stringify({ padding: ' '.repeat(1100), data: url.endsWith('/items')
          ? { items: [{ id: 'item', name: '物品' }] } : { traders: [] } }) };
    },
  });
  const stamp = () => JSON.parse(files.get(output)).fetchedAt;
  await run();
  assert.equal(stamp(), new Date(date).toISOString());
  online = false;
  await run(false);
  await assert.rejects(run(), /offline/);
  online = true;
  responseDate = null;
  writeFails = true;
  await assert.rejects(run(), /write failed/);
  assert.equal(stamp(), new Date(date).toISOString());
  assert.equal(repairs, 2);
  writeFails = false;
  await run();
  assert.equal(stamp(), null);
});
