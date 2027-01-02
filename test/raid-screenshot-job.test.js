'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRaidScreenshotJob } = require('../src/raid-screenshot-job');
const { normalizeBackpackThreshold } = require('../src/backpack-value-contract');

const tick = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('截图清理必须等到读取、OCR 和发布都结束', async () => {
  const reading = deferred();
  const analyzing = deferred();
  const events = [];
  const job = createRaidScreenshotJob({
    read: () => reading.promise,
    eligible: () => true,
    analyze: bytes => { events.push(bytes.toString()); return analyzing.promise; },
    publish: result => events.push(result),
  });
  const deletion = job.consume('screens', 'backpack.png', {}).then(() => events.push('delete'));
  assert.equal(job.enqueue('screens', 'second.png', {}), false);
  await tick();
  assert.deepEqual(events, []);
  reading.resolve(Buffer.from('input'));
  await tick();
  assert.deepEqual(events, ['input']);
  analyzing.resolve('result');
  await deletion;
  assert.deepEqual(events, ['input', 'result', 'delete']);
});

test('识别失败时从已读取的字节保留截图', async () => {
  const analyzing = deferred();
  const outcomes = [];
  const job = createRaidScreenshotJob({
    read: () => Buffer.from('screenshot'), eligible: () => true,
    analyze: () => analyzing.promise, publish: () => assert.fail('unexpected publish'),
    retainFailure: (file, bytes, reason) => outcomes.push([path.basename(file), bytes.toString(), reason]),
    remove: () => {},
  });
  const pending = job.consume('screens', 'raid.png', {});
  analyzing.resolve({ reason: '图片解码失败', failed: true });
  await pending;
  assert.deepEqual(outcomes, [['raid.png', 'screenshot', '图片解码失败']]);
});

test('轮到截图时已经切图或收起提示，不把过期结果和取消异常保留为失败截图', async () => {
  for (const error of [false, true]) {
    let active = true;
    const events = [];
    const job = createRaidScreenshotJob({
      read: () => Buffer.from('input'), eligible: () => active,
      analyze: () => {
        active = false;
        if (error) throw new Error('cancelled');
        return { failed:true, reason:'无法确定状态提示位置' };
      },
      publish: () => events.push('shown'), retainFailure: () => events.push('retained'),
      log: message => events.push(message),
    });
    await job.consume('screens','status.png',{healthOnly:true});
    assert.equal(events.length,1);
    assert.match(events[0], /已过期/);
  }
});

test('late raid screenshot work cannot show a result after leaving the raid', async () => {
  const analyzing = deferred();
  let active = true;
  let published = false;
  const job = createRaidScreenshotJob({
    read: () => Buffer.from('input'), eligible: () => active,
    analyze: () => analyzing.promise, publish: () => { published = true; },
  });
  assert.equal(job.enqueue('screens', '../backpack.png', {}), false);
  assert.equal(job.enqueue('screens', 'backpack.png', {}), true);
  await tick();
  active = false;
  analyzing.resolve('stale');
  await tick();
  assert.equal(published, false);
  active = true;
  assert.equal(job.enqueue('screens', 'new.png', {}), true);
});

test('backpack threshold keeps a zero setting and bounds corrupt settings', () => {
  assert.equal(normalizeBackpackThreshold(0), 0);
  assert.equal(normalizeBackpackThreshold(2e7), 1e6);
  assert.equal(normalizeBackpackThreshold(-99), 0);
  assert.equal(normalizeBackpackThreshold(null), 10000);
});

test('scan job logs analyze reason, elapsed time, and successful handoff', async () => {
  const entries = [];
  const job = createRaidScreenshotJob({
    read: () => Buffer.from('input'), eligible: () => true,
    analyze: (_bytes, context) => context.result, publish: result => entries.push(result),
    log: message => entries.push(message),
  });
  const skip = { reason: '未检测到背包' };
  const found = { payload: { rows: [{}] } };
  assert.equal(job.enqueue('screens', 'backpack.png', { result: skip }), true);
  assert.equal(job.enqueue('screens', 'another.png', { result: found }), false);
  await tick();
  assert.match(entries[0], /跳过：上张截图仍在分析 · \d+ms/);
  assert.match(entries[1], /跳过：未检测到背包 · \d+ms · 截图 "backpack\.png"$/);
  assert.equal(entries.length, 2);
  assert.equal(job.enqueue('screens', 'another.png', { result: found }), true);
  await tick();
  assert.equal(entries[2], found);
  assert.match(entries[3], /已交付估值 · 1 项 · \d+ms/);

  const health = { payload: { status: 'health', alerts: [{ art: 'heavy' }, { art: 'relief' }] } };
  assert.equal(job.enqueue('screens', 'health.png', { result: health }), true);
  await tick();
  assert.equal(entries[4], health);
  assert.match(entries[5], /已交付健康提示 · 2 项 · \d+ms · 截图 "health\.png"$/);
});

test('新截图在估值忙碌时排队，非背包关闭 HUD 且旧结果不会重新弹出', async () => {
  const old = deferred();
  const events = [];
  const job = createRaidScreenshotJob({
    read: file => { events.push(['read', path.basename(file)]); return Buffer.from('image'); },
    eligible: () => true,
    analyze: (_bytes, context) => context.backpack ? old.promise : { nonBackpack: true, reason: '未检测到背包' },
    publish: result => events.push(['publish', result]),
    onNonBackpack: () => events.push(['close']),
  });
  assert.equal(job.enqueue('screens', 'bag.png', { backpack: true }), true);
  await tick();
  assert.equal(job.enqueue('screens', 'outside.png', { backpack: false }), true);
  await tick();
  old.resolve({ payload: {} });
  await tick();
  assert.deepEqual(events, [['read', 'bag.png'], ['read', 'outside.png'], ['close']]);
});

test('自动帧不能读取背包，自动状态检查遇到手动帧时让位', async () => {
  const events = [];
  const job = createRaidScreenshotJob({
    read: () => {events.push('read'); return Buffer.from('screenshot');}, eligible: () => true,
    analyze: (_bytes, context) => context.result,
    publish: () => events.push('show'), publishAutoHealth: () => events.push('health'),
    onNonBackpack: () => events.push('close'), onNoItems: () => events.push('notice'),
    retainFailure: () => events.push('retained'),
  });
  const auto = result => job.consume('screens','auto.png',{isAutoScreenshot:true,result});
  for (const result of [{nonBackpack:true,noItems:true},{failed:true},{payload:{status:'health'}},
    {payload:{status:'inventory',rows:[]}}]) await auto(result);
  assert.deepEqual(events,[]);
  const bag = {payload:{status:'inventory',rows:[{}]}};
  for (const firstAuto of [false,true]) {
    const old = deferred();
    const first = job.consume('screens','first.png',{isAutoScreenshot:firstAuto,healthOnly:firstAuto,result:old.promise});
    await tick();
    const next = job.consume('screens','second.png',{isAutoScreenshot:!firstAuto,healthOnly:!firstAuto,result:bag});
    old.resolve(firstAuto ? {payload:{status:'health',alerts:[{art:'tremor'}]}} : bag);
    await Promise.all([first,next]);
  }
  assert.deepEqual(events,['read','show','read','read','show']);
});

test('自动定位仅交付左上角状态，无结果时不弹窗、不留样、不关闭手动估值', async () => {
  const events = [];
  const job = createRaidScreenshotJob({
    read: () => Buffer.alloc(1), eligible: () => true, analyze: (_, context) => context.result,
    publish: () => events.push('manual'), publishAutoHealth: ({payload}) => events.push(payload.alerts[0].art),
    onNonBackpack: () => events.push('close'), retainFailure: () => events.push('retained'),
  });
  for (const result of [null, {failed:true}, {payload:{status:'inventory'}}, {payload:{status:'health',healthTargets:[{}]}},
    {payload:{status:'health',alerts:[{art:'thirsty'}]}}]) {
    await job.consume('screens','auto.png',{isAutoScreenshot:true,healthOnly:true,result});
  }
  assert.deepEqual(events,['thirsty']);
});

test('手动背包截图界面不匹配或格子为空时记录原因并给出短提示', async () => {
  const events = [];
  const job = createRaidScreenshotJob({
    read: () => Buffer.from('screenshot'), eligible: () => true,
    analyze: (_bytes, context) => context.result,
    publish: () => events.push('publish'),
    onNonBackpack: () => events.push('close'),
    onNoItems: () => events.push('notice'),
    log: message => events.push(message),
  });
  const mismatch = { reason: '未检测到背包', nonBackpack: true, noItems: true };
  await job.consume('screens', 'mismatch.png', { result: mismatch });
  await job.consume('screens', 'empty.png', { result: { payload: { status: 'inventory', rows: [] } } });
  await job.consume('screens', 'health.png', { healthOnly: true, result: mismatch });
  assert.deepEqual(events.map(event => event.split(' · ')[0]), [
    'close', 'notice', '跳过：未检测到背包',
    'close', 'notice', '跳过：未检测到物品格子',
    'close', '跳过：未检测到背包',
  ]);
  assert.match(events[2], /截图 "mismatch\.png"$/);
  assert.match(events[5], /截图 "empty\.png"$/);
});

test('被更新截图替换或已离开战局的结果不弹空截图提示', async () => {
  const firstAnalysis = deferred();
  const secondAnalysis = deferred();
  const events = [];
  let active = true;
  const job = createRaidScreenshotJob({
    read: () => Buffer.from('screenshot'), eligible: () => active,
    analyze: (_bytes, context) => context.analysis,
    publish: () => events.push('publish'),
    onNonBackpack: () => events.push('close'),
    onNoItems: () => events.push('notice'),
    log: message => events.push(message.split(' · ')[0]),
  });
  const first = job.consume('screens', 'first.png', { analysis: firstAnalysis.promise });
  await tick();
  const second = job.consume('screens', 'second.png', { analysis: secondAnalysis.promise });
  const mismatch = { reason: '未检测到背包', nonBackpack: true, noItems: true };
  firstAnalysis.resolve(mismatch);
  await first;
  await tick();
  active = false;
  secondAnalysis.resolve(mismatch);
  await second;
  assert.deepEqual(events, ['跳过：已有更新截图', '跳过：估值结果已过期']);
});
