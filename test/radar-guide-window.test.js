'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { radarGuideRect } = require('../renderer/common/guide-layout');
const { attachRadarGuide } = require('../src/radar-guide-window');

const area = { x: -1920, y: 25, width: 1920, height: 1040 };
const radar = { x: -1100, y: 400, width: 320, height: 320 };

test('雷达实图默认宽 180% 居中，偏移精确到一个像素，图框不会改变原雷达尺寸', () => {
  const original = { ...radar };
  const rect = radarGuideRect(radar, area, {});
  assert.equal(rect.width, 576);
  assert.equal(rect.x + rect.width / 2, radar.x + 160);
  assert.ok(Math.abs(rect.y + rect.height / 2 - radar.y - 160) <= .5);
  const moved = radarGuideRect(radar, area, { miniGuideX: -93, miniGuideY: 17 });
  assert.deepEqual(moved, { ...rect, x: rect.x - 93, y: rect.y + 17 });
  assert.deepEqual(radar, original);
  assert.ok(radarGuideRect(radar, area, {}, false).width < rect.width);
});

test('极限偏移和超大图始终在当前副屏内，宽图的左右位置不会反转', () => {
  const wide = { ...radar, width: 560, height: 560 };
  for (const offset of [-4096, 4096]) {
    const rect = radarGuideRect(wide, area, { miniGuideSize: 400, miniGuideX: offset, miniGuideY: offset });
    assert.ok(rect.width > wide.width && rect.x >= area.x && rect.y >= area.y);
    assert.ok(rect.x + rect.width <= area.x + area.width && rect.y + rect.height <= area.y + area.height);
  }
  for (const miniGuideSize of [40, 88, 180]) {
    const get = miniGuidePosition => radarGuideRect(radar, area, { miniGuidePosition, miniGuideSize });
    assert.ok(get('left').x < get('right').x);
    assert.ok(get('top').y < get('bottom').y);
  }
});

test('攻略图子窗按需创建，绑定移动、锁定、避让、换局和销毁，不干扰雷达本体', () => {
  let child, creates = 0, sends = 0;
  class Window extends EventEmitter {
    constructor(options) {
      super();
      if (options) {
        child = this;
        creates++;
        this.webContents = new EventEmitter();
        this.webContents.send = () => sends++;
        assert.equal(options.focusable, false);
        assert.equal(options.show, false);
      }
    }
    isDestroyed() { return !!this.destroyed; }
    getOpacity() { return this.opacity ?? .8; }
    setOpacity(value) { this.opacity = value; }
    getBounds() { return this.bounds; }
    setBounds(bounds) { this.bounds = bounds; }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents(ignore) { this.ignore = ignore; }
    isVisible() { return !!this.visible; }
    showInactive() { this.visible = true; this.emit('show'); }
    hide() { this.visible = false; this.emit('hide'); }
    loadURL() { return Promise.resolve(); }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const owner = new Window();
  owner.bounds = { ...radar };
  const state = { position: {}, mapId: 'a', questEpoch: 2 };
  const settings = { miniSpawnGuide: true, miniGuideSize: 200 };
  const ctx = { state, settings };
  const controller = attachRadarGuide(owner, { BrowserWindow: Window, read: () => ctx,
    screen: { getDisplayMatching: () => ({ workArea: area }) }, log: assert.fail });
  owner.showInactive();
  assert.equal(creates, 0);
  state.miniGuide = { mapId: 'a', epoch: 2, src: 'app://data/task-shots/1.webp' };
  controller.update();
  child.webContents.emit('did-finish-load');
  assert.ok(child.isVisible() && controller.owns(child.webContents));
  assert.equal(child.bounds.width, 640);
  const x = child.bounds.x;
  owner.bounds.x += 27;
  owner.emit('move');
  assert.equal(child.bounds.x, x + 27);
  assert.equal(sends, 1);
  settings.miniClickThrough = true;
  controller.update();
  assert.equal(child.ignore, true);
  ctx.onBar = true;
  controller.update();
  assert.equal(child.isVisible(), false);
  ctx.onBar = false;
  ctx.avoiding = 'hide';
  controller.update();
  assert.equal(child.isVisible(), false);
  ctx.avoiding = null;
  controller.update();
  assert.equal(child.isVisible(), true);
  owner.hide();
  assert.equal(child.isVisible(), false);
  owner.showInactive();
  assert.equal(child.isVisible(), true);
  state.questEpoch++;
  controller.update();
  assert.equal(child.isVisible(), false);
  assert.equal(creates, 1);
  owner.destroy();
  assert.equal(child.isDestroyed(), true);
});
