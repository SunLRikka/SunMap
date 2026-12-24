'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { rememberLayout, windowLimits } = require('../src/main-window-layout');
const { scanInWorker, scanFrame } = require('../src/backpack-worker');

test('主图保留同级顺序，雷达同级按距离，置顶和跨层优先级不变', async () => {
  const { orderVisibleMarkers, mapPriority } = await import('../renderer/common/label-grid.js');
  const markers = ['lock', 'boss:a', 'label', 'loose', 'lock', 'transit', 'wiki', 'other']
    .map((group, i) => ({ group, _miniD: 10 - i, offFloor: i === 6 }));
  const pins = { loose: 2 };
  for (const mini of [true, false]) {
    const expected = [...markers].sort((a, b) => mapPriority(a, pins) - mapPriority(b, pins)
      || (mini ? a._miniD - b._miniD : 0));
    assert.deepEqual(orderVisibleMarkers(markers, pins, mini), expected);
  }
});

test('背包工作线程转移位图并原样交还，处理结果与本地一致，支持取消', async () => {
  const file = require.resolve('../src/backpack-worker');
  const options = { health: true, inventory: true };
  const frame = { width: 1920, height: 1080, pixels: Buffer.alloc(1920 * 1080 * 4, 17) };
  const expected = scanFrame(frame, options);
  const { pixels, ...result } = await scanInWorker(file, frame, options);
  assert.equal(frame.pixels.byteLength, 0);
  assert.deepEqual(result, expected);
  assert.ok(Buffer.from(pixels.buffer).equals(Buffer.alloc(1920 * 1080 * 4, 17)));
  const controller = new AbortController();
  const pending = scanInWorker(file, { ...frame, pixels }, options, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('小工作区和负坐标副屏使用 DIP，拔屏后恢复，最大化时不改普通边界，关闭后移除监听', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const screen = new EventEmitter(), win = new EventEmitter();
  let display = { scaleFactor: 2, workArea: { x: -800, y: 12, width: 800, height: 510 } };
  let bounds = { x: -922, y: 0, width: 1230, height: 790 }, min = [900, 560], maximized = false;
  screen.getDisplayMatching = () => display;
  Object.assign(win, {
    isDestroyed: () => false, isMinimized: () => false, isFullScreen: () => false,
    isMaximized: () => maximized, getBounds: () => bounds, getMinimumSize: () => min,
    setMinimumSize: (...v) => { min = v; }, setBounds: b => { bounds = b; },
  });
  assert.deepEqual(windowLimits(display, { minWidth: 940, minHeight: 600 }), { minWidth: 800, minHeight: 510 });
  rememberLayout(win, screen, () => {});
  screen.emit('display-metrics-changed');
  t.mock.timers.tick(155);
  assert.deepEqual(bounds, display.workArea);
  assert.deepEqual(min, [800, 510]);
  maximized = true;
  display = { scaleFactor: 1.5, workArea: { x: 0, y: 0, width: 1480, height: 960 } };
  screen.emit('display-removed');
  t.mock.timers.tick(155);
  assert.equal(bounds.x, -800);
  maximized = false;
  win.emit('unmaximize');
  t.mock.timers.tick(155);
  assert.deepEqual(bounds, { x: 0, y: 12, width: 900, height: 560 });
  win.emit('closed');
  assert.equal(screen.listenerCount('display-removed'), 0);
});
