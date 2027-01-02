const test = require('node:test');
const assert = require('node:assert/strict');

const nearby = import('../renderer/common/nearby-spawn.js');

test('森林介绍：队友只剩取信目标时也有营地三图，拒绝跨图、跨楼和多刷点借图', async () => {
  const { guideSpawnImages, createRadarGuide } = await nearby;
  const task = structuredClone(require('../data/quests-dump.json').tasks.find(t => t.name === '介绍'));
  const html = require('../data/task-guides.json').guides[task.id].guideHtml;
  const obj = task.objectives.find(o => o.type === 'findQuestItem');
  const point = obj.spots[0];
  const images = () => guideSpawnImages(html, point.map, obj.text, 1, 1, null, task);
  const photos = images();
  assert.equal(photos.length, 3);
  for (const url of photos) assert.ok(require('node:fs').existsSync(require('node:path').resolve(__dirname, '..', url.slice(6))));
  const guide = createRadarGuide();
  guide.update({ position: point, detail, points: [{...point, mapId: point.map, images: photos, spawnKey:'peer', peerOnly:true}] });
  assert.equal(guide.preview(3).count,3);
  assert.equal(guide.preview(3).src,photos[0]);
  obj.spots.push({...point});
  assert.deepEqual(images(), []);
  obj.spots.pop();
  point.y += 10;
  assert.deepEqual(images(), []);
  point.y -= 10;
  point.map = 'other';
  assert.deepEqual(images(), []);
});
const p = (spawnKey, x, y) => ({ spawnKey, x, y, z: 0, label: spawnKey });
const detail = { svgLayer: 'Ground', layers: [{ name: 'Second Level', svgLayer: 'Upper', extents: [{ height: [4, 8] }] }] };

test('省吃俭用按地堡共享两张实图，口粮和水可独立完成，普通判定区不进雷达', async () => {
  const fs = require('node:fs'), path = require('node:path');
  const task = structuredClone(require('../data/quests-dump.json').tasks.find(t => t.name === '生存者之路 - 省吃俭用'));
  const map = task.maps[0], dump = { tasks: [task] };
  require('../src/quests-data').applyQuestsOverlay(dump, path.resolve(__dirname, '../data'));
  const { applyTaskWikiData } = await import('../renderer/common/task-wiki-data.js');
  applyTaskWikiData(dump, require('../data/task-spawn-images.json'));
  const src = fs.readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const hidden = new Set(), cfg = { miniSpawnGuide: true };
  let preview, nearbyPoints;
  const ctx = { ...await nearby, ...await import('../renderer/common/quest-filter.js'),
    ...await import('../renderer/common/fieldfix-contract.js'), ...await import('../renderer/common/quest-members.js'),
    ...await import('../renderer/common/route-planner-contract.js'), ...await import('../renderer/common/radar-navigation.js'),
    ...await import('../renderer/common/atlas-offset.js'), state: { cfg, detail }, view: {},
    guideOf: id => require('../data/task-guides.json').guides[id], api: { setMiniGuide: g => { preview = g; } },
    currentMapId: () => map, quest: { dump, ui: {}, pickRoute: members => members }, questLine: { done: new Set() },
    questMembers: () => [{ id: 'self', options: { checked: new Set([task.id]), hiddenObjectives: hidden } }],
    card: { update: points => { nearbyPoints = points; } },
    routeActive: false, nearbyTimer: null, selectedQuestTarget: null };
  require('node:vm').runInNewContext(part('const spawnGuideCache =', 'function markerDestination(') +
    part('function remainingRouteTaskPoints(', 'function toggleTaskRoute(') +
    part('function routePoint(', 'function startTaskRoute(') +
    part('const radarGuide =', 'async function routeCommand(') +
    part('function renderTaskRoute(', 'function refreshRouteOptions()') + '\nnearbySpawnCard = card;', ctx);
  const images = new Set();
  for (const bunker of ['ZB-014', 'ZB-016']) {
    const objectives = task.objectives.filter(o => o.text.includes(bunker));
    const food = objectives.find(o => o.text.includes('Iskra')), water = objectives.find(o => o.text.includes('瓶装水'));
    const markers = require('../data/wiki-guides.json').maps[map].filter(g =>
      g.kind === 'task' && g.taskIds.includes(task.id) && g.description.includes(bunker));
    assert.deepEqual(markers.map(g => g.id), [food.zones[0].plantGuideMarker]);
    ctx.view.player = food.zones[0];
    const stops = ctx.remainingRouteTaskPoints(map).filter(p => p.label.includes(bunker));
    assert.equal(stops.length, 2);
    assert.notEqual(stops[0].spawnKey, stops[1].spawnKey);
    assert.deepEqual(stops[0].images, stops[1].images);
    assert.equal(stops[0].images.length, 2);
    for (const url of stops[0].images) {
      assert.ok(fs.existsSync(path.resolve(__dirname, '..', url.slice(6))));
      assert.ok(!images.has(url));
      images.add(url);
    }
    hidden.add(food.id);
    ctx.renderTaskRoute();
    assert.equal(preview.label, water.text);
    assert.equal(preview.src, stops[1].images[0]);
    assert.equal(preview.count, 2);
    cfg.miniSpawnGuide = false;
    ctx.renderTaskRoute();
    assert.equal(preview, null);
    assert.equal(nearbyPoints.length, 1);
    assert.deepEqual(nearbyPoints[0].images, stops[1].images);
    cfg.miniSpawnGuide = true;
    hidden.add(water.id);
    ctx.renderTaskRoute();
    assert.equal(preview, null);
    assert.equal(nearbyPoints.length, 0);
  }
  const [first] = task.objectives;
  hidden.delete(first.id);
  ctx.view.player = first.zones[0];
  delete first.zones[0].plantGuideMarker;
  first.zones[0].imageUrl = 'unbound';
  ctx.renderTaskRoute();
  assert.equal(preview, null);
  assert.equal(nearbyPoints.length, 0);
});

test('安放图拒绝错图、标记冲突、多个判定区和非安放目标', () => {
  const task = structuredClone(require('../data/quests-dump.json').tasks.find(t => t.name === '生存者之路 - 省吃俭用'));
  const [wrong, conflict, multiple, visit] = task.objectives;
  wrong.zones[0].map = 'other';
  conflict.zones[0].markerId = 'other';
  multiple.zones.push({ ...multiple.zones[0], x: 0 });
  visit.type = 'visit';
  require('../src/quests-data').applyQuestsOverlay({ tasks: [task] }, require('node:path').resolve(__dirname, '../data'));
  assert.ok(task.objectives.every(o => o.zones.every(z => !z.plantGuideMarker)));
});

test('雷达刷点默认 50 米，原地修改距离可立即显示或清空边界点', async () => {
  const { createRadarGuide } = await nearby;
  const guide = createRadarGuide();
  const position = p('player', 0, 0);
  const points = [15, 50, 51, 150, 151].map(x => ({ ...p(String(x), x, 0), images: ['a'] }));
  for (const [radius, count] of [[undefined, 2], [150, 4], [15, 1]]) {
    guide.update({ position, detail, points, radius });
    assert.equal(guide.preview(1).count, count);
  }
  guide.update({ position, detail, points: points.slice(1), radius: 15 });
  assert.equal(guide.preview(1), null);
});

test('定位不变时，收到雷达距离变更就更新 IPC，重复广播不回写', async () => {
  const { createRadarGuide } = await nearby;
  const src = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const part = (a,b) => {
    const start = src.indexOf(a), end = src.indexOf(b,start);
    assert.ok(start >= 0 && end > start, '找不到雷达逻辑边界 ' + a + ' / ' + b);
    return src.slice(start,end);
  };
  const sent = [];
  const cfg = { miniSpawnGuide: false, miniSpawnRadius: 50, nearbyReminders: false };
  const ctx = { state: { cfg, detail, questEpoch: 1 }, view: { player: p('player', 0, 0) },
    createRadarGuide, api: { setMiniGuide: guide => sent.push(guide?.spawnKey ?? null) },
    routeActive: false, lastRoutePositionKey: null, nearbyTimer: null, nearbySpawnCard: { update() {} },
    currentMapId: () => 'map', remainingRouteTaskPoints: () =>
      [{ ...p('A', 50, 0), isSpawn: true, mapId: 'map', images: ['a'] }] };
  require('node:vm').runInNewContext(part('const radarGuide =', 'async function routeCommand(') +
    part('function renderTaskRoute(', 'function refreshRouteOptions()') +
    'function broadcast(checkMarkerArrival = false) {' + part('  const routePositionKey =', '  const floor = nextStatusFloor(') + '}', ctx);
  ctx.broadcast();
  cfg.miniSpawnGuide = true;
  ctx.broadcast();
  cfg.miniSpawnRadius = 49;
  ctx.broadcast();
  cfg.miniSpawnRadius = 51;
  ctx.broadcast();
  ctx.broadcast();
  assert.deepEqual(sent, [null, 'A', null, 'A']);
});

test('附近刷点优先同层，过滤过远和重复点位，使用当前位置重算排序', async () => {
  const { nearbyTaskSpawns } = await nearby;
  const points = [p('same-far', 20, 6), p('same-near', 12, 6), p('off-floor', 0, 0), p('very-far', 200, 6), p('same-near', 12, 6)];
  const rank = position => nearbyTaskSpawns({ position, detail, points }).map(({ spawnKey }) => spawnKey);
  assert.deepEqual(rank(p('player', 0, 6)), ['same-near', 'same-far', 'off-floor']);
  assert.deepEqual(rank(p('player', 22, 6)), ['same-far', 'same-near', 'off-floor']);
  assert.deepEqual(rank(p('player', 0, 0)), ['off-floor', 'same-near', 'same-far']);
  assert.deepEqual(rank(null), []);
});

class Element {
  constructor(tag, doc) { this.tag = tag; this.ownerDocument = doc; this.classList = new Set(); this.listeners = {}; this.children = []; }
  setAttribute() {}
  append(...nodes) { for (const node of nodes) { node.parentNode = this; this.children.push(node); } }
  replaceChildren(...nodes) { for (const node of this.children) node.parentNode = null; this.children = []; this.append(...nodes); }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  dispatch(name) { this.listeners[name]?.({ preventDefault() {}, stopPropagation() {} }); }
}

test('附近卡片可切换和放大对应的图，实时刷新不会丢失已选点位', async () => {
  const { createNearbySpawnCard } = await nearby;
  const doc = { createElement: tag => new Element(tag, doc) };
  const root = doc.createElement('aside');
  const inspected = [], opened = [], skipped = [], skippedTask = [], selected = [];
  const card = createNearbySpawnCard(root, { onPoint: key => selected.push(key), onInspect: point => inspected.push(point), openImage: (...args) => opened.push(args),
    onSkip: point => skipped.push(point), onSkipTask: point => skippedTask.push(point) });
  const photo = 'app://data/task-shots/example.webp';
  const [a, b] = [{ ...p('A', 1, 0), meters: 1, imageUrl: 'javascript:bad' }, { ...p('B', 2, 0), meters: 2, imageUrl: photo }];
  const [, label, meta, media, actions] = root.children;
  assert.equal(root.hidden, true);
  card.update([a, b]);
  assert.equal(label.textContent, 'A');
  assert.equal(media.children[0].tag, 'span');
  card.update([b,{...a,meters:3}]);
  assert.equal(label.textContent,'A');
  assert.match(meta.textContent,/^1\/2 · 3 米/);
  assert.deepEqual(selected,[]);
  actions.children[1].dispatch('click');
  assert.deepEqual(selected,['B']);
  const image = media.children[0];
  assert.equal(image.src, photo);
  image.dispatch('click');
  assert.deepEqual(opened, [[photo, 'B', image]]);
  card.update([{ ...b, meters: 31, sameFloor: true }, a]);
  assert.equal(label.textContent, 'B');
  assert.match(meta.textContent, /31 米 · 同层$/);
  assert.equal(media.children[0], image);
  actions.children[2].dispatch('click');
  assert.equal(inspected[0].spawnKey, 'B');
  actions.children[3].dispatch('click');
  actions.children[4].dispatch('click');
  assert.deepEqual([skipped[0].spawnKey, skippedTask[0].spawnKey], ['B', 'B']);
  image.dispatch('error');
  assert.equal(media.children[0].tag, 'span');
  card.update([]);
  assert.equal(root.hidden, true);
});

test('财不外露按 Wiki 标记绑定六个刷点，顺路下一站优先，切图和本局排查按不同粒度处理', async () => {
  const { createRadarGuide, guideSpawnImages } = await nearby;
  const dump = JSON.parse(JSON.stringify(require('../data/quests-dump.json')));
  require('../src/quests-data').applyQuestsOverlay(dump, require('node:path').resolve(__dirname, '../data'));
  const task = dump.tasks.find(task => task.name === '财不外露');
  const html = require('../data/task-guides.json').guides[task.id].guideHtml;
  const obj = task.objectives.find(o => o.spots.length === 6);
  const points = obj.spots.map((spot, i) => ({ ...spot, mapId: spot.map, spawnKey: spot.markerId,
    images: guideSpawnImages(html, spot.map, obj.text, i + 1, 6, spot.markerId) }));
  assert.ok(points.every(p => p.images.length));
  const guide = createRadarGuide();
  const next = points[0];
  const update = points => guide.update({ position: obj.spots[1], detail, next, points });
  update(points);
  assert.equal(guide.preview(1).spawnKey, next.spawnKey);
  assert.equal(guide.preview(1).count, points.flatMap(p => p.images).length);
  guide.cycle(1);
  update(points);
  assert.equal(guide.preview(1).src, next.images[1]);
  guide.cycle(-1);
  assert.equal(guide.preview(1).src, next.images[0]);
  const source = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const decisions = new Map();
  const ctx = { routeStopDecisions: decisions, radarGuide: guide, currentMapId: () => next.mapId,
    renderTaskRoute: () => update(points.filter(p => !decisions.has(p.spawnKey))) };
  const vm = require('node:vm');
  vm.runInNewContext(source.slice(source.indexOf('function handleRouteStop('), source.indexOf('async function completeRouteObjective(')) +
    source.slice(source.indexOf('async function routeCommand('), source.indexOf('let routeActive = false;')), ctx);
  await ctx.routeCommand('guide-inspect', next.spawnKey);
  ctx.renderTaskRoute();
  assert.equal(decisions.get(next.spawnKey), 'inspect');
  assert.notEqual(guide.preview(1).spawnKey, next.spawnKey);
  assert.equal(guide.preview(1).count, points.slice(1).flatMap(p => p.images).length);
  guide.update({ position: { x: 0, z: 0 }, detail, points });
  assert.equal(guide.preview(1), null);
});

test('雷达只在点内去重，正反翻页跨过相邻同图，首尾相接和切点分别处理', async () => {
  const { createRadarGuide } = await nearby;
  const guide = createRadarGuide();
  const points = [['A','A','B','A'], ['B'], ['B','C'], ['A']].map((images, i) =>
    ({ ...p('p' + i, i + 1, 0), images }));
  const args = { position:p('me',0,0), detail, points };
  const check = (index, key, src) => {
    const page = guide.preview(1);
    assert.deepEqual([page.index, page.count, page.spawnKey, page.src], [index, 6, key, src]);
  };
  guide.update(args);
  check(1,'p0','A');
  guide.cycle(-1); check(5,'p2','C');
  guide.cycle(1); check(6,'p3','A');
  guide.cycle(1); check(2,'p0','B');
  guide.cycle(1); check(5,'p2','C');
  guide.cycle(-1); check(4,'p2','B');
  guide.cycle(-1); check(1,'p0','A');
  guide.nextPoint(); check(3,'p1','B');
  guide.nextPoint(); check(4,'p2','B');
  guide.update(args); check(4,'p2','B');
  assert.deepEqual(points[0].images, ['A','A','B','A']);
});

test('雷达全为同图时翻页和 Shift 切点都可用，连续无图点也能逐个查看', async () => {
  const { createRadarGuide } = await nearby;
  const guide = createRadarGuide();
  const update = images => guide.update({ position:p('me',0,0), detail,
    points:images.map((images,i) => ({ ...p('p' + i, i + 1, 0), images })) });
  update([['A','A'], ['A'], ['A']]);
  guide.cycle(-1);
  assert.equal(guide.preview(2).spawnKey, 'p2');
  guide.cycle(1);
  assert.equal(guide.preview(2).spawnKey, 'p0');
  guide.nextPoint();
  assert.equal(guide.preview(2).spawnKey, 'p1');
  update([[], undefined, ['A']]);
  assert.equal(guide.preview(2).spawnKey, 'p1', '点位仍在时，图片缺失也保留已选位置');
  assert.equal(guide.preview(2).src, null);
  guide.cycle(-1);
  assert.equal(guide.preview(2).spawnKey, 'p0');
  assert.equal(guide.preview(2).src, null);
  guide.cycle(1);
  assert.equal(guide.preview(2).spawnKey, 'p1');
  assert.equal(guide.preview(2).src, null);
  guide.cycle(1);
  assert.equal(guide.preview(2).src, 'A');
  update([['A','A']]);
  guide.cycle(-1);
  assert.equal(guide.preview(2).count, 1);
  update([]);
  guide.cycle(1);
  assert.equal(guide.preview(2), null);
});

test('雷达换点跳过同一刷点的其余角度，无图点保留真实坐标，已搜对过期点无效', async () => {
  const { createRadarGuide } = await nearby;
  const guide = createRadarGuide();
  const points = [{ ...p('a', 1, 0), images: ['1', '2'] }, { ...p('b', 3, 0), z: 4 }];
  const args = { position: p('player', 0, 0), detail, points };
  guide.update(args);
  guide.cycle(1);
  assert.equal(guide.preview(5).src, '2');
  guide.nextPoint();
  guide.update(args);
  const { x, z, meters, src, spawnKey } = guide.preview(5);
  assert.deepEqual([x,z,meters,src,spawnKey], [3,4,5,null,'b']);
  guide.nextPoint();
  assert.equal(guide.preview(5).src, '1');
  guide.update({ ...args, points: [points[0]] });
  assert.equal(guide.preview(5).multiple, false);
  const source = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const ctx = { radarGuide: guide, handleRouteStop: () => assert.fail('过期点不能写入决定') };
  require('node:vm').runInNewContext(source.slice(source.indexOf('async function routeCommand('), source.indexOf('let routeActive = false;')), ctx);
  await ctx.routeCommand('guide-inspect', 'b');
});
