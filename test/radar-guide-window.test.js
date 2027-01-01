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
  assert.equal(child.opacity, .8);
  settings.miniGuideOpacity = 95;
  owner.setOpacity(.55);
  controller.update();
  assert.equal(child.opacity, .95);
  assert.equal(owner.getOpacity(), .55);
  assert.equal(sends, 1, '仅调不透明度不重载攻略图');
  ctx.avoiding = 'fade';
  owner.setOpacity(.25);
  controller.update();
  assert.equal(child.opacity, .25);
  settings.miniGuideOpacity = 20;
  controller.update();
  assert.equal(child.opacity, .2);
  ctx.avoiding = null;
  owner.setOpacity(0);
  controller.update();
  assert.equal(child.opacity, 0);
  owner.setOpacity(.8);
  state.guideHidden = true;
  controller.update();
  assert.equal(child.isVisible(), false);
  state.guideHidden = false;
  settings.miniGuideSizeB = 500;
  state.guidePresetB = true;
  controller.update();
  assert.equal(child.bounds.width, 1600);
  assert.equal(child.opacity, .2);
  state.guidePresetB = false;
  controller.update();
  assert.equal(child.bounds.width, 640);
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

test('大屏 A/B 分离、显隐不改设置，跨屏负坐标拖动和保存使用同一套布局', () => {
  const { radarTarget, radarPatch } = require('../src/guide-preview');
  const { guidePreset, guidePlacement } = require('../renderer/common/guide-layout');
  const left = {id:1, bounds:{x:-3840,y:-500,width:3840,height:2160}, workArea:{x:-3840,y:-500,width:3840,height:2120}};
  const right = {id:2, workArea:{x:0,y:0,width:1280,height:720}};
  const screen = {getAllDisplays:()=>[left,right],getPrimaryDisplay:()=>right,getDisplayMatching:r=>r.x<0?left:right};
  const cfg = {miniDisplayId:'1',miniPos:{x:200,y:300},miniSize:320,miniGuideSize:125,miniGuideSizeB:1500,nearbyGuideSizeB:2800};
  const target = radarTarget(cfg, screen);
  assert.ok(target.pos.x < 0);
  const large = guidePreset(cfg,true);
  assert.equal(large.nearbyGuideSize,2800);
  assert.equal(radarGuideRect(radar,target.area,large).width,3840);
  assert.equal(radarGuideRect(radar,target.area,guidePreset(cfg,false)).width,400);
  const rect = {...radarGuideRect(radar,target.area,cfg), x:-2900, y:-200};
  const patch = guidePlacement(rect, radar, 'miniGuide', false);
  assert.deepEqual(radarGuideRect(radar, target.area, {...cfg,...patch}), rect);
  assert.equal(radarPatch(null,target), null);
  const saved = radarPatch({miniSize:380,miniPos:{x:-3200,y:88},gameImeGuard:true,...patch},target);
  assert.equal(saved.gameImeGuard,undefined);
  assert.deepEqual(radarTarget({...cfg,...saved},screen).pos, saved.miniPos);
});
