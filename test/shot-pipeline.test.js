'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dispatchShot, windowSnapshot, healthAnchor } = require('../src/shot-pipeline');
const { createRaidScreenshotJob } = require('../src/raid-screenshot-job');
const { createScreenshotTrigger } = require('../src/game-screenshot-trigger');

test('隐藏指针只读 HUD 和健康，失败留样完成后才删', async () => {
  const calls = [];
  const job = createRaidScreenshotJob({ read: async () => true, eligible: () => true,
    analyze: async () => ({ failed: true, reason: 'x' }),
    retainFailure: async () => { await new Promise(setImmediate); calls.push('retained'); } });
  await dispatchShot({ isInRaid: true, hasPosition: true, ...await windowSnapshot(() => true) }, {
    hud() { calls.push('hud'); throw Error('offline'); },
    health: () => job.consume('.', 'a.png', {}),
    backpack: () => calls.push('wrong')
  }, () => calls.push('delete'));
  assert.deepEqual(calls, ['hud', 'retained', 'delete']);
});
test('只有同局前台、鼠标可见且有坐标的自动截图能请求原地刷新，不能触发新估值或健康提醒', async () => {
  const events = [];
  const consumers = Object.fromEntries(['popup','health','hud','backpack','handover','refreshBackpack'].map(key =>
    [key, async () => { await new Promise(setImmediate); events.push(key); }]));
  const base = { isAutoScreenshot:true, isInRaid:true, foreground:true, isCursorShowing:true, hasPosition:true };
  for (const change of [{popup:true},{isInRaid:false},{foreground:false},{foreground:null},{hasPosition:false},
    {isCursorShowing:false},{isCursorShowing:null}]) await dispatchShot({...base,...change},consumers,()=>{});
  assert.deepEqual(events,[]);
  await dispatchShot(base,consumers,()=>events.push('deleted'));
  assert.deepEqual(events,['refreshBackpack','deleted']);
});
test('仅已有坐标的前台自动定位帧进入状态检查，识别结束才清理', async () => {
  const events = [];
  const base = { isAutoScreenshot:true, hasPosition:true, isInRaid:true, foreground:true, isCursorShowing:false };
  const consumers = { autoHealth:async () => { await Promise.resolve(); events.push('effects'); },
    health:()=>events.push('manual'), backpack:()=>events.push('bag') };
  for (const change of [{popup:true},{hasPosition:false},{isInRaid:false},{foreground:false},{isCursorShowing:null},{isCursorShowing:true}]) {
    await dispatchShot({...base,...change},consumers,()=>{});
  }
  await dispatchShot(base,consumers,()=>events.push('delete'));
  assert.deepEqual(events,['effects','delete']);
});

test('局外只收激活弹窗，自动、失焦及未知状态不新开估值', async () => {
  const calls = [];
  for (const patch of [{ isInRaid: false }, { isInRaid: false, popup: true }, { isAutoScreenshot: true },
    { foreground: false }, { isCursorShowing: null }, {}]) {
    await dispatchShot({ foreground: true, isInRaid: true, isCursorShowing: true, ...patch },
      { popup: () => { calls.push('copy'); return true; }, backpack: () => calls.push('bag') }, () => calls.push('delete'));
  }
  assert.deepEqual(calls, ['copy', 'delete', 'bag']);
});
test('雷达左侧优先，无雷达回退，左下角按客户区定位', () => {
  const anchor = (mode, radar) => healthAnchor(mode, radar, { x: 0, y: 0 }, { x: 0, y: 0, width: 1600, height: 900 }, 1);
  assert.equal(anchor('radar', { x: 1200, y: 0, width: 300, height: 300 }).left, 948);
  assert.equal(anchor('radar').top, 24);
  assert.equal(anchor('bottom').bottom, 876);
});
test('手动重置取消旧计时', () => {
  let n = 0;
  const t = createScreenshotTrigger({ getContext: () => ({ key: 'F8' }), makeWorker: () => ({}),
    schedule: () => ++n, cancel: id => assert.equal(id, 1) });
  t.sync(); t.resetTimer();
  assert.equal(n, 2);
});
