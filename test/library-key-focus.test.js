'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(require.resolve('../' + file), 'utf8');
const lib = read('renderer/library.js');
const map = read('renderer/map.js');
const view = read('renderer/common/map-view.js');
const main = read('main.js');

test('每个有坐标的刷点和锁点都能独立定位，坐标缺失不生成假按钮', () => {
  const ctx = vm.createContext({...require('../renderer/common/key-room-loot')});
  vm.runInContext(lib.slice(lib.indexOf('function escapeHtml('), lib.indexOf('function offersCell(')) +
    lib.slice(lib.indexOf('function countText('), lib.indexOf('function pctInt(')) +
    lib.slice(lib.indexOf('function keyJumpButton('), lib.indexOf('function fmtCoord(')), ctx);
  const html = ctx.keyExtraHtml({
    spawns: [{ mapId: 'a', count: 3, points: [{ x: 0, z: -1 }, { x: 2, z: 3 }, { x: null, z: 0 }] }],
    groups: [{ mapId: 'b', locks: [{ x: -2, z: 0 }, { x: null, z: 1 }] }],
    locations: [{ mapId: 'c', world: { x: null, z: null } }],
  });
  assert.equal(html.match(/data-jump-group="wikiKey"/g).length, 2);
  assert.equal(html.match(/data-jump-group="lock"/g).length, 1);
  assert.match(html, /data-jump-x="0" data-jump-z="-1"/);
  const button = { dataset: { jumpGroup: 'wikiKey' }, addEventListener: (_, click) => { button.click = click; },
    getAttribute: name => html.match(new RegExp(name + '="([^"]*)"'))[1] };
  let goto, payload;
  ctx.api = { gotoMap: sel => goto(null, sel) };
  ctx.itemById = () => ({ name: '钥匙' });
  Object.assign(ctx, { ipcMain: { handle: (_, fn) => { goto = fn; } }, mapsData: { getById: id => ({ id }) },
    broadcast(patch) { Object.assign(ctx.state, patch); }, focusMainWindow() {}, appLog() {}, state: {}, room: null, mainWin: { isDestroyed: () => false,
      webContents: { isLoading: () => false, send: (_, data) => { payload = data; } } } });
  const start = main.indexOf("ipcMain.handle('map:goto'");
  vm.runInContext(main.slice(start, main.indexOf('\n  });', start) + 6), ctx);
  ctx.wireKeyJump({ querySelectorAll: () => [button] }, 'key');
  button.click();
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), { mapId: 'a', x: 0, z: -1,
    key: { group: 'wikiKey', keyId: 'key', name: '钥匙' } });
  assert.equal(goto(null, { id: 'a' }).room, null);
  const route = { mapId: 'b', points: [{ x: 1, z: 2 }] };
  ctx.room = { snapshot: () => ({ connected: true }), followedRoute: id => id === route.mapId ? route : null };
  const followed = goto(null, { id: 'b' });
  assert.equal(followed.room.connected, true);
  assert.equal(followed.leaderRoute, route);
  assert.equal(followed.localRoute, route);
  assert.equal(goto(null, { id: 'a' }).leaderRoute, undefined);
  assert.match(map, /pendingFocus = \{[^}]*key: f.key/);
  assert.match(map, /view.revealLibraryKey\(target, state\.cfg\.keyHighlightSec\);\s*focusWorld\(target.x, target.z\)/);
});

test('关闭图例时只点亮指定钥匙或锁，跳转替换旧目标，超时恢复，跨图不泄漏', () => {
  const methods = view.slice(view.indexOf('  revealLibraryKey('), view.indexOf('  #miniDiscRadius() {'))
    .replaceAll('this.#', 'this.').replace('#visibleMarkers()', 'visibleMarkers()');
  const timers = new Set(), durations = [];
  const v = vm.runInNewContext('new (class { ' + methods + ' })()', {
    lockToggleKey: require('../renderer/common/wiki-guides').lockToggleKey,
    raidExtractStatuses: () => null, MARKER_GROUPS: { lock: {}, wikiKey: {} },
    setTimeout(fn, ms) { durations.push(ms); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  });
  const toggles = Object.freeze({ wikiKey: false, lock: false });
  Object.assign(v, { detail: { id: 'a' }, markerToggles: toggles, requestRender() {}, resolveFloorLayer() {},
    off(group) { return !this.markerToggles[group]; }, lockMarkerAt() { return null; },
    markerCache: [{ group: 'wikiKey', x: 1, z: 2 }, { group: 'lock', x: 3, z: 4 }] });
  const target = { mapId: 'a', x: 1, z: 2, key: { group: 'wikiKey', keyId: 'k' } };
  assert.equal(v.visibleMarkers().length, 0);
  v.revealLibraryKey(target);
  assert.equal(v.visibleMarkers().length, 1);
  assert.equal(v.visibleMarkers()[0].group, 'wikiKey');
  v.revealLibraryKey({ ...target, key: { group: 'lock', keyId: 'k' }, x: 3, z: 4 }, 27);
  assert.deepEqual(durations, [12000, 27000]);
  assert.equal(timers.size, 1);
  assert.equal(v.visibleMarkers()[0].group, 'lock');
  [...timers][0]();
  assert.equal(v.visibleMarkers().length, 0);
  assert.equal(v.markerToggles, toggles);
  v.revealLibraryKey({ ...target, mapId: 'b' });
  assert.equal(v.visibleMarkers().length, 0);
  assert.match(view, /!focusedKey && !isLabelGroup/);
  assert.match(view, /ring.setAttribute\('class', 'library-key-ring'\)/);
});
