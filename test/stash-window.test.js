'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const primary = { id: 1, workArea: { x: 0, y: 20, width: 1440, height: 900 } };
const left = { id: 2, workArea: { x: -1280, y: -40, width: 1280, height: 800 } };
const normal = { x: -1200, y: 0, width: 900, height: 590 };

function fixture(settings = {}) {
  const screen = Object.assign(new EventEmitter(), {
    displays: [primary, left], getPrimaryDisplay: () => primary,
    getAllDisplays() { return this.displays; },
    getDisplayMatching(bounds) { return bounds.x < 0 && this.displays.includes(left) ? left : primary; },
  });
  class Window extends EventEmitter {
    constructor({ x = 0, y = 20, width, height, minWidth, minHeight }) {
      super();
      this.normal = { x, y, width, height };
      this.min = [minWidth, minHeight];
      this.webContents = Object.assign(new EventEmitter(), { isLoading: () => false,
        send: (channel, target) => { this.jump = [channel, target.q]; } });
    }
    getBounds() { return this.max ? screen.getDisplayMatching(this.normal).workArea : this.normal; }
    getNormalBounds() { return this.normal; }
    getMinimumSize() { return this.min; }
    setMinimumSize(...v) { this.min = v; }
    setBounds(rect) { this.normal = rect; this.emit('move'); }
    isDestroyed() { return !!this.destroyed; }
    isMinimized() { return !!this.minimized; }
    isMaximized() { return !!this.max; }
    isFullScreen() { return false; }
    maximize() { this.max = true; this.emit('maximize'); }
    unmaximize() { this.max = false; this.emit('unmaximize'); }
    restore() { this.minimized = false; this.emit('restore'); }
    close() { this.emit('close'); this.destroyed = true; this.emit('closed'); }
    setMenu() {}
    show() {}
  }
  const snapshots = [];
  const api = vm.runInNewContext('let stashWin, libraryWin, pendingLibraryGoto;\n' +
    main.slice(main.indexOf('function openStash('), main.indexOf('let pendingLibraryGoto')) +
    main.slice(main.indexOf('function openLibrary(opts)'), main.indexOf('const OCR_BOX_PAD')) +
    '({ openStash, openLibrary })', {
      process, path, __dirname, VERIFY_QUIET: true, settings, screen, BrowserWindow: Window,
      libraryTitleBarOverlay: () => ({}), safeLoad() {}, saveSettings: () => snapshots.push(structuredClone(settings)),
      require: id => { assert.equal(id, './src/main-window-layout'); return require('../src/main-window-layout'); },
    });
  return { ...api, screen, snapshots, settings };
}

test('资料库复用窗口重载时只补发最后一次跳转，再次载入不重放旧目标', () => {
  const { openLibrary } = fixture();
  const win = openLibrary({ tab: 'items', q: '盐水溶液' });
  win.webContents.emit('did-finish-load');
  assert.deepEqual(win.jump, ['library:goto', '盐水溶液']);
  win.webContents.isLoading = () => true;
  for (const q of ['目标一', '目标二']) openLibrary({ tab: 'items', q });
  win.webContents.emit('did-finish-load');
  assert.deepEqual(win.jump, ['library:goto', '目标二']);
  win.jump = null;
  win.webContents.emit('did-finish-load');
  assert.equal(win.jump, null);
});

test('仓库首次最大化，移动后立即关闭也保存，页签和外部跳转共用仓库而不覆盖资料库或主地图', () => {
  const f = fixture({ mainLayout: { displayId: 5 } });
  const library = f.openLibrary({ tab: 'items' });
  library.close();
  const savedLibrary = structuredClone(f.settings.libraryLayout);
  const win = f.openStash();
  assert.ok(win.isMaximized());
  win.unmaximize();
  win.setBounds(normal);
  win.close();
  const saved = f.snapshots.at(-1);
  assert.deepEqual(saved.stashWindowLayout, { x:80, y:40, width:900, height:590, displayId:2, maximized:false });
  assert.deepEqual(saved.libraryLayout, savedLibrary);
  assert.deepEqual(saved.mainLayout, { displayId: 5 });
  const next = fixture(saved);
  const reopened = next.openLibrary({ tab:'stash' });
  assert.deepEqual(reopened.getBounds(), normal);
  assert.equal(reopened.isMaximized(), false);
  reopened.minimized = true;
  assert.equal(next.openStash({ q:'材料' }), reopened);
  assert.deepEqual(reopened.jump, ['stash:goto','材料']);
  assert.equal(reopened.isMinimized(), false);
  reopened.close();
  assert.equal(next.screen.listenerCount('display-removed'), 0);
});

test('仓库最大化后保留还原尺寸，拔屏后和越界旧位置均限制在可用工作区', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const win = f.openStash();
  win.unmaximize();
  win.setBounds(normal);
  win.maximize();
  t.mock.timers.tick(350);
  assert.equal(f.snapshots.at(-1).stashWindowLayout.maximized, true);
  win.close();
  const reopened = f.openStash();
  assert.ok(reopened.isMaximized());
  assert.deepEqual(reopened.getNormalBounds(), normal);
  f.screen.displays = [primary];
  f.screen.emit('display-removed');
  t.mock.timers.tick(150);
  assert.deepEqual(reopened.getNormalBounds(), normal);
  reopened.unmaximize();
  t.mock.timers.tick(150);
  assert.deepEqual(reopened.getBounds(), { ...normal, x:0, y:20 });
  reopened.close();
  Object.assign(f.settings.stashWindowLayout, { displayId:2, x:10000, y:-900, width:10, height:5000 });
  const clamped = f.openStash();
  assert.deepEqual(clamped.getBounds(), { x:630, y:20, width:810, height:900 });
  clamped.close();
});
