'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkScreenshotConflict } = require('../src/screenshot-conflict');

test('游戏截图键先核对启用的应用绑定，冲突时不抢占系统按键', async () => {
  const settings = { ocrHotkey:'F3' };
  let called = false;
  const result = await checkScreenshotConflict('F3',settings,{ocrHotkey:{label:'查价'}},async () => { called = true; });
  assert.match(result.message, /游戏截图.*查价/);
  assert.equal(called,false);
  assert.deepEqual(settings,{ocrHotkey:'F3'});
  settings.hotkeyEnabled = {ocrHotkey:false};
  assert.equal((await checkScreenshotConflict('F3',settings,{},async ()=>'busy')).state,'busy');
});
test('按键检测保留 Shift、PrintScreen 与不确定状态',async () => {
  for (const [code,vk,shift] of [['PrintScreen',44,false],['Shift+Digit1',49,true]]) {
    const r = await checkScreenshotConflict(code,{}, {}, async key => key.vk === vk && key.shift === shift ? 'free':'unknown');
    assert.equal(r.state,'free');
  }
  assert.equal((await checkScreenshotConflict('bad',{},{})).state,'invalid');
  assert.equal((await checkScreenshotConflict('F8',{}, {},async()=>{throw Error();})).state,'unknown');
});
