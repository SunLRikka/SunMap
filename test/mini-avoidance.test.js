const test = require('node:test');
const assert = require('node:assert/strict');
const { createMiniAvoidance } = require('../src/mini-avoidance');
test('前台指针、失焦、未知状态和手动豁免', () => {
  const a = createMiniAvoidance();
  const mode = opts => a.mode({ enabled:true, foreground:true, locked:false, now:0, ...opts });
  assert.equal(mode(), 'hide');
  assert.equal(mode({style:'fade'}), 'fade');
  for (const opts of [{locked:true},{locked:null},{foreground:false},{dragging:true},{enabled:false}]) assert.equal(mode(opts), null);
  a.exempt(100);
  assert.equal(mode({now:5099}), null);
  assert.equal(mode({now:5100}), 'hide');
});
test('单击 5 秒，连按 8 秒，切出游戏清除按键计时', () => {
  const a = createMiniAvoidance();
  const mode = (now, foreground = true) => a.mode({ enabled:true, foreground, locked:true, now });
  a.press(0);
  assert.equal(mode(4999), 'hide');
  assert.equal(mode(5000), null);
  a.press(6000);
  a.press(6300);
  assert.equal(mode(14299), 'hide');
  assert.equal(mode(14300), null);
  a.press(15000);
  assert.equal(mode(15100,false), null);
  assert.equal(mode(15200), null);
});
