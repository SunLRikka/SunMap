'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { wikiSpawnPoints, buildKeySpawnResult, isSpawnTitle } = require('../src/key-spawns');
const { attachMapGuides } = require('../src/wiki-guides');
const { buildEconIndex } = require('../src/econ-index');
const { fleaAccess } = require('../src/item-demand');
const { buildKeyMenu } = require('../renderer/common/wiki-guides.js');
const { dollChoices, dollCategoriesForPoint, dollMatches, missingDolls, dollTask, dollCategoryForObjective } = require('../renderer/common/doll-categories.js');
const { bindNearbyLayout } = require('../renderer/common/nearby-spawn.js');
const { LIVE_FIELDS, readLiveValue, liveEventFor, setPath } = require('../renderer/common/settings-live.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const map = read('renderer/map.js');
const maps = require('../src/maps-data');
maps.load(path.join(__dirname, '../data/maps-dump.json'));
const streets = maps.get().maps.find(m => m.detail.key === 'streets-of-tarkov').detail;

test('街区军械库只有开门图和随机物资池，合并栏目与开门位置均不进入固定刷点或虚线', () => {
  const keys = require('../data/key-locations.json').keys;
  const id = Object.keys(keys).find(k => keys[k].name === 'TerraGroup军械库钥匙');
  assert.ok(id);
  assert.equal(isSpawnTitle('开锁地点及刷点'), false);
  assert.equal(isSpawnTitle('开锁地点及刷新点'), false);
  assert.ok(isSpawnTitle('RB-OB钥匙刷新点#1') && isSpawnTitle('宿舍110房间钥匙刷点'));
  assert.deepEqual(wikiSpawnPoints(keys[id]), []);
  const econ = buildEconIndex(require('../data/economy-dump.json'));
  const item = econ.byId.get(id);
  assert.equal(item.uses, 40);
  assert.equal(fleaAccess(item, null, false, 'pve').buy, 25);
  const { index, chance } = buildKeySpawnResult(maps.get().maps, econ.keyIds);
  assert.ok(!index.has(id) && chance.has(id));
  const door = streets.locks.find(l => l.key?.id === id);
  assert.equal(door.wikiDetails.kind, 'lock');
  assert.ok(door.wikiDetails.images.length);
  assert.ok(!streets.wikiGuides.some(g => g.id === door.wikiDetails.id));
  const copy = { id: streets.id, locks: [{ ...door, wikiDetails: undefined }] };
  attachMapGuides(copy, [{ ...door.wikiDetails, kind: 'key', name: '开锁地点及刷点' }]);
  assert.equal(copy.locks[0].wikiDetails.kind, 'lock');
  assert.ok(!copy.lootLoose?.length);
  const ctx = { state: { detail: streets }, view: {} };
  vm.runInNewContext(map.slice(map.indexOf('function keyLinkFor('), map.indexOf('function keyLibBtn(')), ctx);
  assert.equal(ctx.keyLinkFor({ spawns: [], chanceSpots: chance.get(id) }, door.position), null);
  const p = Object.values(keys).flatMap(wikiSpawnPoints).find(p => p.mapId === streets.id);
  assert.ok(ctx.keyLinkFor({ spawns: [{ mapId: streets.id, points: [p] }] }, door.position));
});

test('附近刷点图默认不透明，滑条限制 30–100，持久化、预览和恢复使用同一配置键', t => {
  const field = LIVE_FIELDS.find(f => f.path === 'nearbyGuideOpacity');
  assert.equal(field.sel, '#set-nearby-guide-opacity');
  assert.equal(liveEventFor({ type: 'range' }), 'input');
  assert.match(read('renderer/map.html'), /id="set-nearby-guide-opacity" type="range" min="30" max="100"/);
  assert.match(read('main.js'), /nearbyGuideOpacity: 100/);
  assert.match(read('renderer/map.css'), /opacity: var\(--guide-opacity, 1\)/);
  assert.match(read('renderer/common/settings-preview.js'), /nearbyGuideOpacity: read\('nearby-guide-opacity'\)/);
  const props = new Map(), previous = globalThis.ResizeObserver;
  t.after(() => { if (previous) globalThis.ResizeObserver = previous; else delete globalThis.ResizeObserver; });
  globalThis.ResizeObserver = class { observe() {} };
  const layout = bindNearbyLayout({ dataset: {}, style: { setProperty: (k,v) => props.set(k,v) } });
  layout({});
  assert.equal(props.get('--guide-opacity'), '1');
  for (const [value, result] of [[12, 30], [67, 67], [130, 100], ['', 100]]) {
    const cfg = JSON.parse(JSON.stringify({ [field.path]: readLiveValue(field, { value }) }));
    assert.equal(cfg.nearbyGuideOpacity, result);
    layout(cfg);
    assert.equal(Number(props.get('--guide-opacity')), result / 100);
  }
});

test('双击恢复默认将新配置写盘并同步当前图、滑条和预览', async () => {
  const field = LIVE_FIELDS.find(f => f.path === 'nearbyGuideOpacity');
  const input = { type: 'range', value: 61 };
  let saved, applied, previewed;
  const ctx = {
    api: { getConfigDefaults: () => ({ nearbyGuideOpacity: 100 }), setConfig: patch => { saved = patch; } },
    liveTimers: new Map(), setPath, clearTimeout, state: { cfg: { nearbyGuideOpacity: 61 } },
    mergeSettings: (cfg, patch) => ({ ...cfg, ...patch }), applyPatchToViews: patch => { applied = patch; },
    syncRangeVals() {}, $: sel => sel === field.sel ? input : { refreshPreview: () => { previewed = input.value; } },
  };
  vm.runInNewContext(map.slice(map.indexOf('async function resetDisplayControls('), map.indexOf('function pricePlans(')), ctx);
  await ctx.resetDisplayControls([field]);
  assert.equal(saved.nearbyGuideOpacity, 100);
  assert.equal(applied.nearbyGuideOpacity, 100);
  assert.equal(ctx.state.cfg.nearbyGuideOpacity, 100);
  assert.equal(previewed, 100);
});

test('钥匙子项箭头只循环该钥匙，点击不改变筛选', t => {
  const previous = globalThis.document;
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
  globalThis.document = { createElement: () => ({
    children: [], value: '', textContent: '', setAttribute() {},
    append(...args) { this.children.push(...args); this.firstChild = this.children[0]; },
    addEventListener(name, fn) { this[name] = fn; },
  }) };
  const markers = streets.lootLoose.filter(l => l.wikiKind === 'key').map(l => ({ ...l.position, keyItems: l.items }));
  const ids = markers.flatMap(m => m.keyItems.map(k => k.id));
  const id = ids.find(i => ids.indexOf(i) !== ids.lastIndexOf(i));
  const points = markers.filter(m => m.keyItems.some(k => k.id === id));
  assert.ok(points.length > 1);
  const visits = [];
  const menu = buildKeyMenu(markers, null, () => assert.fail('不应勾选'), p => visits.push(p));
  const row = menu.children[3].children.find(row => row.firstChild.value === id);
  const button = row.children.at(-1);
  assert.equal(button.textContent, '→');
  for (let i = 0; i <= points.length; i++) button.click({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(visits, [...points, points[0]]);
  assert.ok(row.firstChild.checked);
});

test('街区玩偶只列非零类别，按新起点上交和库存筛选，不改变各类真实点数', () => {
  const markers = streets.lootLoose.filter(l => l.wikiKind === 'doll').map(p => ({ dollCategories: dollCategoriesForPoint(p) }));
  const rows = dollChoices(markers);
  assert.equal(rows.length, 2);
  const task = dollTask(require('../data/quests-dump.json').tasks);
  const [first, second] = rows;
  const objective = category => task.objectives.find(o => dollCategoryForObjective(o) === category);
  const done = new Set([objective(first.category).id]);
  const needed = missingDolls(task, [], done);
  assert.equal(needed.has(first.category), false);
  assert.ok(needed.has(second.category));
  assert.deepEqual(markers.filter(m => dollMatches(m, needed)), second.points);
  const complete = missingDolls(task, [{ objectiveId: objective(second.category).id, ready: true }], done);
  assert.ok(!markers.some(m => dollMatches(m, complete)));
  assert.ok(rows.every(r => r.points.length));
  assert.deepEqual(dollChoices([]), []);
});
