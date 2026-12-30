'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { attachMapGuides } = require('../src/wiki-guides');
const { alignCameraGuide, localCameraPhoto } = require('../src/camera-guides');
const { MapView } = require('../renderer/common/map-view.js');
const root = path.resolve(__dirname, '..');
const task = require('../data/quests-dump.json').tasks.find(t => t.name === '收视灵药');
const map = task.maps[0];
const cameras = task.objectives.filter(o => o.type === 'plantItem');
const sources = require('../data/wiki-guides.json').maps[map].filter(g => g.taskIds?.includes(task.id));
const photos = require('../data/task-guides.json').guides[task.id].shots;
const shot = index => 'data/task-shots/' + photos[index] + '.webp';

function mapView(t) {
  const node = () => ({ querySelector: node, addEventListener() {}, setAttribute() {}, appendChild(n) { return n; },
    classList: { toggle() {}, add() {}, remove() {} } });
  const globals = { window: node(), document: { createElement: node, createElementNS: node }, requestAnimationFrame: () => 1 };
  for (const [key, value] of Object.entries(globals)) {
    const original = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (original === undefined) delete globalThis[key]; else globalThis[key] = original; });
  }
  const { layers, svgLayer } = require('../data/maps-dump.json').maps.find(m => m.detail.id === map).detail;
  const view = new MapView(node());
  t.after(() => clearTimeout(view._overlayTimer));
  view.layers = layers;
  view.baseLayer = svgLayer;
  view.detail = { id: map };
  attachMapGuides(view.detail, sources);
  return view;
}

test('收视灵药独立 Wiki 图层随模式切换，图钉计数和定位只在 PvE 排除击杀范围', t => {
  const view = mapView(t);
  for (const [mode, count] of [['regular', 5], ['pve', 4], ['pvps', 5], ['pve', 4], ['regular', 5]]) {
    view.setRaidContext({ mode, raidRole: 'pmc' });
    const markers = view.markersOfGroup('wikiTask');
    assert.equal(markers.length, count);
    assert.equal(markers.some(m => m.wikiDetails.description.includes('击杀')), mode !== 'pve');
    assert.equal(view.markerCounts.wikiTask, count);
  }
  assert.ok(sources.every(g => !g.hiddenModes && g.position.y === 0));
  const kill = sources.find(g => g.description.includes('击杀'));
  for (const other of [{ ...kill, kind: 'other' }, { ...kill, taskIds: [task.id, 'other'] }, { ...kill, id: 'other' }]) {
    assert.equal(alignCameraGuide(other, map), other);
  }
  assert.equal(alignCameraGuide(kill, 'other'), kill);
});

test('四个机位取实际判定区和高度，独立针与任务卡使用相同特写图', t => {
  const view = mapView(t);
  view.setRaidContext({ mode: 'pve' });
  const markers = view.markersOfGroup('wikiTask');
  const floors = ['4th Floor', 'Ground_Level', 'Second_Floor', 'Ground_Level'];
  cameras.forEach((o, i) => {
    const source = sources.find(g => g.description === o.text);
    const m = markers.find(m => m.wikiDetails.id === source.id);
    const z = o.zones[0];
    assert.deepEqual([m.x, m.y, m.z], [z.x, z.y, z.z]);
    assert.equal(view.floorForMarker(m), floors[i]);
    assert.equal(m.wikiFloorLayer, floors[i]);
    assert.ok(m.wikiDetails.description.startsWith((i + 1) + ' 号机位'));
    assert.deepEqual(m.wikiDetails.images, ['app://' + shot([3, 5, 7, 9][i])]);
    assert.ok(m.wikiDetails.wikiZh.endsWith('?marker=' + source.id));
  });
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(__dirname, 'camera-wiki-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const photos = path.join(dir, 'quest-photos');
  return { dir, photos, file: path.join(photos, cameras[0].id + '.png') };
}

test('替换照片只允许已登记特写，拒绝目录跳转、硬链接、不完整或过大的 PNG', async t => {
  const { dir, photos, file } = fixture(t);
  const outside = path.join(dir, 'other');
  fs.mkdirSync(outside);
  const original = path.join(outside, path.basename(file));
  fs.copyFileSync(path.join(root, 'renderer/mascots/photo.png'), original);
  fs.symlinkSync(outside, photos, 'junction');
  assert.equal(await localCameraPhoto(dir, shot(3)), null);
  fs.unlinkSync(photos);
  fs.mkdirSync(photos);
  fs.linkSync(original, file);
  assert.equal(await localCameraPhoto(dir, shot(3)), null);
  fs.unlinkSync(file);
  const png = fs.readFileSync(original);
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(100000, 16);
  for (const bytes of [Buffer.from('non-image'), png.subarray(0, -5), oversized]) {
    fs.writeFileSync(file, bytes);
    assert.equal(await localCameraPhoto(dir, shot(3)), null);
  }
  fs.copyFileSync(original, file);
  for (const rel of [shot(0), shot(5), '../' + shot(3), shot(3) + '?x', 'quest-photos/' + path.basename(file)]) {
    assert.equal(await localCameraPhoto(dir, rel), null);
  }
  assert.deepEqual(await localCameraPhoto(dir, shot(3)), png);
});

test('app 协议缺少本地特写时回退离线 WebP，合法个人照片按 PNG 返回且不缓存', async t => {
  const { dir, photos, file } = fixture(t);
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const at = main.indexOf("protocol.handle('app'");
  let handle;
  vm.runInNewContext(main.slice(at, main.indexOf('\n  });', at) + 6), {
    URL, Response, path, fs, REPO_ROOT: root, USER_DATA_DIR: dir, REFRESH_DIR: dir,
    require: require('node:module').createRequire(path.join(root, 'main.js')),
    ...require('../src/refresh-data'), assetCacheControl: () => 'no-cache',
    protocol: { handle: (_, fn) => { handle = fn; } },
  });
  const request = () => handle({ url: 'app://' + shot(3) });
  const bundled = fs.readFileSync(path.join(root, shot(3)));
  fs.mkdirSync(photos);
  for (const invalid of [false, true]) {
    if (invalid) fs.writeFileSync(file, 'bad');
    const response = await request();
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bundled);
  }
  fs.copyFileSync(path.join(root, 'renderer/mascots/photo.png'), file);
  const photo = await request();
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.equal(photo.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), fs.readFileSync(file));
});
