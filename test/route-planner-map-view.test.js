const test = require('node:test');
const assert = require('node:assert/strict');

class Node {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = new Map();
    this.listeners = new Map();
    this.style = {};
    const classes = () => new Set((this.getAttribute('class') || '').split(' ').filter(Boolean));
    this.classList = {
      contains: name => classes().has(name),
      toggle: (name, force = !classes().has(name)) => {
        const updated = classes();
        if (force) updated.add(name);
        else updated.delete(name);
        this.setAttribute('class', [...updated].join(' '));
      },
      add: name => this.classList.toggle(name, true),
      remove: name => this.classList.toggle(name, false),
    };
  }
  get innerHTML() { return this.html; }
  set innerHTML(html) {
    this.html = html;
    this.replaceChildren();
    if (html.includes('mapstage-svg')) {
      for (const name of ['mapstage-svg', 'world', 'mapstage-overlay']) {
        const node = new Node('g');
        node.classList.add(name);
        this.appendChild(node);
      }
    }
  }
  get isConnected() { return !!this.parentNode; }
  get firstChild() { return this.children[0] || null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  removeAttribute(name) { this.attrs.delete(name); }
  cloneNode() {
    const clone = new Node(this.tag);
    clone.attrs = new Map(this.attrs);
    return clone;
  }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, before) {
    if (node.tag === '#fragment') {
      for (const child of [...node.children]) this.insertBefore(child, before);
      return node;
    }
    node.remove();
    const index = before ? this.children.indexOf(before) : this.children.length;
    assert.ok(index >= 0);
    this.children.splice(index, 0, node);
    node.parentNode = this;
    return node;
  }
  remove() {
    if (!this.parentNode) return;
    const children = this.parentNode.children;
    children.splice(children.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    for (const node of nodes) this.appendChild(node);
  }
  contains(target) { return this === target || this.children.some(child => child.contains(target)); }
  matches(list) {
    return list.split(',').map(s => s.trim()).some(s => {
      if (s.startsWith('.')) return this.classList.contains(s.slice(1));
      if (s.startsWith('#')) return this.getAttribute('id') === s.slice(1);
      return this.tag === s;
    });
  }
  closest(selector) { return this.matches(selector) ? this : this.parentNode?.closest(selector); }
  querySelectorAll(selector) {
    return this.children.flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, fn) {
    this.listeners.set(type, [...(this.listeners.get(type) || []), fn]);
  }
  dispatch(type, props) {
    const event = {
      target: this,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      ...props,
    };
    for (const fn of this.listeners.get(type) || []) fn(event);
    return event;
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 200 }; }
}

const floors = [{ name: 'Upper', svgLayer: 'upper', extents: [{ height: [5, 15] }] }];
const map = (id, base = 'ground') => ({
  id, key: id, svgLayer: base, layers: floors, bounds: [[-100, -100], [100, 100]], transform: [1, 0, -1, 0],
  extracts: [{ id: 'upper-exit', name: 'Upper exit', faction: 'pmc', position: { x: 20, z: 20, y: 8 } }],
});

async function fixture(t, extractFixtures) {
  const { MapView } = await import('../renderer/common/map-view.js');
  const win = new Node('window');
  const pending = new Map();
  let frame = 0;
  const globals = {
    window: win,
    Element: Node,
    document: {
      createElement: tag => new Node(tag),
      createElementNS: (_, tag) => new Node(tag),
      createDocumentFragment: () => new Node('#fragment'),
    },
    requestAnimationFrame: fn => { pending.set(++frame, fn); return frame; },
    cancelAnimationFrame: id => pending.delete(id),
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (before === undefined) delete globalThis[key]; else globalThis[key] = before; });
  }
  const view = new MapView(new Node('div'));
  view.loadIcons = async () => {};
  t.after(() => clearTimeout(view._overlayTimer));
  const flush = () => {
    for (const [id, render] of [...pending]) {
      if (pending.delete(id)) render();
    }
  };
  const load = async (id, base) => {
    const detail = map(id, base);
    if (extractFixtures) detail.extracts = extractFixtures;
    await view.setMap(detail, null);
    view.setViewport({ cx: 0, cy: 0, scale: 1, rot: 0 });
    flush();
  };
  await load('fictional-map');
  const pointer = (x, y, button, target = view.el) => ({ clientX: x + 100, clientY: y + 100, button, target });
  const down = (x, y, button = 0) => view.el.dispatch('mousedown', pointer(x, y, button));
  const up = (x, y, button = 0, target) => win.dispatch('mouseup', pointer(x, y, button, target));
  const move = (x, y) => win.dispatch('mousemove', pointer(x, y, 0));
  const key = (key, target) => win.dispatch('keydown', { key, target });
  const routeLayer = () => view.overlaySvg.querySelector('.route-planner-layer');
  const steps = () => routeLayer().querySelectorAll('text').map(node => node.textContent);
  return { view, load, flush, down, up, move, key, routeLayer, steps };
}

test('旧地图图标晚到不能覆盖回跳后的任务视口', async t => {
  const { view } = await fixture(t, []);
  let release;
  view.loadIcons = () => new Promise(resolve => { release = resolve; });
  const old = view.setMap(map('slow-map'), null);
  view.loadIcons = async () => {};
  await view.setMap(map('woods'), null);
  view.setViewport({ cx: 12, cy: 7, scale: 3, rot: 0 });
  const focused = view.getViewport();
  release();
  await old;
  assert.equal(view.detail.id, 'woods');
  assert.deepEqual(view.getViewport(), focused);
});

test('圣诞树使用独立树形图标，隐藏图例及换图后移除，不绘制个人轨迹', async t => {
  const { view, flush, load } = await fixture(t, []);
  const detail = map('field');
  detail.extracts = [];
  detail.fieldNotes = [{ kind: 'holiday', name: '圣诞树', guide: '浮桥',
    position: { x: 0, y: 0, z: 0 }, trail: [[0, 0], [10, 0]] }];
  await view.setMap(detail, null);
  view.setViewport({ cx: 0, cy: 0, scale: 4, rot: 0 });
  flush();
  const tree = () => view.overlaySvg.querySelector('image');
  assert.equal(tree().getAttribute('href'), 'app://data/icons/christmas-tree.svg');
  assert.equal(view.overlaySvg.querySelector('.field-trail'), null);
  view.setMarkerToggles({ fieldHoliday: false });
  flush();
  assert.equal(tree(), null);
  view.setMarkerToggles({ fieldHoliday: true });
  flush();
  assert.ok(tree());
  await load('next');
  assert.equal(tree(), null);
});

test('门口选取不被定位更新打断，Esc 仅取消选取，原有路线保留',async t=>{
  const {view,flush,down,up,key,routeLayer}=await fixture(t);
  const points=[{x:0,z:0},{x:3,z:4}];
  view.setRoute({points});
  const saved=[];
  view.beginRouteStartPick(p=>saved.push(p),null,true);
  assert.equal(view.cancelRouteStartPick('position'),false);
  key('Escape');
  flush();
  assert.ok(routeLayer());
  assert.equal(saved.length,0);
  view.beginRouteStartPick(p=>saved.push(p),null,true);
  down(5,6);up(5,6);flush();
  assert.equal(saved.length,1);
  assert.ok(routeLayer());
});

test('方向模式中止旧寻路，不创建新 Worker，恢复避障后经入口且不增加编号',async t=>{
  const {view,flush,routeLayer}=await fixture(t);
  const previous=global.Worker, jobs=[];
  global.Worker=class {
    postMessage(message){jobs.push({worker:this,message});}
    terminate(){this.closed=true;}
  };
  t.after(()=>{ if(previous) global.Worker=previous; else delete global.Worker; });
  const points=[{x:0,z:0},{x:3,z:4,entrancePoint:{x:1,z:4}}];
  view.setRoute({points});
  flush();
  assert.deepEqual(jobs[0].message.points[1].entrancePoint,points[1].entrancePoint);
  assert.equal(routeLayer().querySelector('.route-planner-leg').tag,'polyline');
  view.setRoute({points},{mode:'direction'});
  await view.refreshRouteTerrain();
  flush();
  assert.equal(jobs.length,1);
  assert.ok(jobs[0].worker.closed);
  const line=routeLayer().querySelector('.route-planner-leg');
  assert.equal(line.tag,'line');
  assert.equal(line.getAttribute('data-direction'),'1');
  assert.equal(line.getAttribute('data-uncertain'),null);
  const cue=routeLayer().querySelector('.route-direction');
  assert.ok(cue.querySelector('path'));
  assert.equal(cue.querySelector('text').textContent,'5 米');
  view.setRoute({points},{mode:'terrain'});
  flush();
  assert.equal(jobs.length,2);
  assert.equal(routeLayer().querySelector('.route-direction'),null);
  assert.equal(routeLayer().querySelectorAll('.route-planner-step').length,2);
  view.clearRoute();
});

test('BOSS 范围仅在 2D 使用 SVG，3D 与任务共用遮罩，关闭任务和切纯净飞行可独立刷新',async t=>{
  const {view,flush}=await fixture(t,[]);
  const group='cultist';
  view.setMarkerToggles({cultist:true,'quest:zone':true});
  view.bossAreas={[group]:true};
  view.markerCache=[{group,x:1,y:0,z:1,label:'test',color:'#aabbcc'}];
  view.invalidate();flush();
  assert.ok(view.overlaySvg.querySelector('.boss-area'));
  let mask;
  view.scene={update(){},skipOverlay(){return false;},zones(list){mask=list;},camera:{eye:{x:0,y:0,z:0}}};
  view.invalidate();flush();
  assert.equal(view.overlaySvg.querySelector('.boss-area'),null);
  assert.deepEqual(mask.map(a=>a.dashed),[true]);
  view.setQuests([{id:'fixture',label:'T',color:'#aabbcc',zones:[{x:2,z:2,outline:[[0,0],[1,1],[2,0]]}]}]);
  flush();
  assert.equal(mask.length,2);
  view.setQuests([]);flush();
  assert.equal(mask.length,1);
  view.scene.cleanFlight=true;
  view.invalidate();flush();
  assert.deepEqual(mask,[]);
  view.scene.cleanFlight=false;
  view.invalidate();flush();
  assert.equal(mask.length,1);
});

test('route draws above dense markers, remains visible across floors, and reprojects on both maps', async t => {
  const { view, load, flush, routeLayer, steps } = await fixture(t);
  const points = [
    { x: 0, z: 0, floor: 'ground' },
    { x: 12, z: 20, y: 1, floor: '' },
    { x: 20, z: 25, y: 8, floor: 'Localized upper floor' },
    { x: 20, z: 25, y: 1 },
  ];
  assert.equal(view.setRoute({ points }), true);
  flush();
  const layer = routeLayer();
  const legs = () => routeLayer().querySelectorAll('.route-planner-leg');
  const offFloor = () => routeLayer().querySelectorAll('.route-planner-step').map(step => step.classList.contains('route-other-floor'));
  assert.equal(layer.getAttribute('pointer-events'), 'none');
  assert.ok(view.overlaySvg.children.indexOf(layer) > view.overlaySvg.children.indexOf(view.questMarkLayer));
  assert.ok(view.overlaySvg.children.indexOf(layer) < view.overlaySvg.children.indexOf(view.peerLayer));
  assert.deepEqual(steps(), ['1', '2', '3', '4']);
  assert.deepEqual(offFloor(), [false, false, true, false]);
  assert.equal(legs().length, 2);
  assert.equal(legs()[0].getAttribute('x2'), '112');
  const labels = layer.querySelectorAll('.route-planner-step');
  assert.notEqual(labels[2].getAttribute('transform'), labels[3].getAttribute('transform'));
  view.setViewport({ cx: 0, cy: 0, scale: 2, rot: Math.PI / 2 });
  flush();
  assert.equal(legs()[0].getAttribute('x2'), '60');
  assert.equal(legs()[0].getAttribute('y2'), '124');
  view.setFloor('upper');
  flush();
  assert.deepEqual(steps(), ['1', '2', '3', '4']);
  assert.deepEqual(offFloor(), [true, true, false, true]);
  assert.equal(legs().length, 2);
  view.setFloor('auto');
  flush();
  assert.deepEqual(offFloor(), [false, false, true, false]);
  await load('fictional-map');
  assert.notEqual(routeLayer(), layer);
  assert.deepEqual(steps(), ['1', '2', '3', '4']);
  view.follow = false;
  view.setPlayer({ x: 20, z: 25, y: 8 });
  flush();
  assert.deepEqual(offFloor(), [true, true, false, true]);
  view.mini = true;
  assert.equal(view.setRoute({ points }), true);
  flush();
  assert.deepEqual(steps(), ['1', '2', '3', '4']);
  view.clearRoute();
  assert.equal(routeLayer(), null);
});

test('radar self marker survives teammate updates and can place a bounded avatar on top', async t => {
  const { view, flush } = await fixture(t);
  view.mini = true;
  view.setMarkerToggles({ player: false });
  view.setPlayer({ x: 5, y: 1, z: 6 });
  view.setPeers([{ id: 'mate', nick: 'Mate', map: 'fictional-map', pos: { x: 5, y: 1, z: 6 } }]);
  flush();
  assert.deepEqual(view.player, { x: 5, y: 1, z: 6 });
  assert.match(view.playerEl.innerHTML, /<path/);
  assert.equal(view.overlaySvg.children.at(-1), view.playerEl);
  view.setPlayerMarkerPreferences({ miniPlayerStyle: 'avatar', playerAvatar: 'data:image/webp;base64,YQ==' });
  flush();
  assert.match(view.playerEl.innerHTML, /<image href="data:image\/webp;base64,YQ=="/);
  assert.match(view.playerEl.innerHTML, /width="18" height="18"/);
  view.setPlayerMarkerPreferences({ miniPlayerOnTop: false });
  flush();
  assert.equal(view.overlaySvg.children.at(-1), view.playerEl);
  const { radarIconSize } = await import('../renderer/common/map-view.js');
  assert.deepEqual([0.1, 1, 5].map(s => radarIconSize('extract_shared', s)), [16, 19, 22]);
});

test('radar renderer tracks Training and PVP before auxiliary loads finish, and paints the route and arrow', async t => {
  const { flush } = await fixture(t);
  const nodes = new Map();
  document.getElementById = id => {
    if (!nodes.has(id)) nodes.set(id, new Node('div'));
    return nodes.get(id);
  };
  document.body = new Node('body');
  let receive;
  let viewportSync;
  const startup = Promise.withResolvers();
  const mapsFetch = Promise.withResolvers();
  const questsFetch = Promise.withResolvers();
  const mapIds = ['training-map', 'pvp-map'];
  const beforeFetch = global.fetch;
  global.fetch = async url => ({ json: async () => {
    if (url.includes('maps-dump')) return mapsFetch.promise;
    if (url.includes('quests-dump')) return questsFetch.promise;
    return {};
  } });
  t.after(() => { global.fetch = beforeFetch; });
  window.localStorage = { getItem: () => JSON.stringify({ 'training-map': 2, 'pvp-map': 3 }) };
  window.api = {
    onState: fn => { receive = fn; }, getState: () => startup.promise,
    onViewportSync: fn => { viewportSync = fn; },
    onMiniPanBegin() {}, onMiniPanEnd() {}, onMiniPan() {}, onMiniWheel() {}, onLockHot() {},
    listMaps: async () => [], setMiniOpacity() {}, miniUnlockRect() {}, miniCenterRect() {},
    getAnnotations: async () => ({}), miniProbe() {},
  };
  await import('../renderer/minimap.js');
  const view = window.__view;
  t.after(() => clearTimeout(view._overlayTimer));
  const tick = async () => { await new Promise(resolve => setImmediate(resolve)); flush(); };
  const position = (x, y = 0) => ({ x, y, z: 0 });
  const push = (gameMode, mapId, x, other = {}) => receive({ gameMode, mapId, position: position(x), positionAt: x, ...other });
  const route = { mapId: 'training-map', points: [position(20), position(38), position(140, 8)] };
  route.points[1].label = '药店 #1';
  route.points[2].label = 'Cardinal 公寓区附近第三家药店';
  push('Training', 'training-map', 10, { config: { miniAutoCenter: true }, localRoute: route });
  push('Training', 'training-map', 20, { headingDeg: 90, localRoute: route });
  mapsFetch.resolve({ maps: mapIds.map(id => ({ detail: map(id) })) });
  await tick();
  const overlay = selector => view.overlaySvg.querySelector(selector);
  const nav = document.getElementById('mini-nav');
  assert.equal(view.player.x, 20);
  assert.equal(view.heading.yawDeg, 90);
  assert.equal(view.getViewport().scale, 2);
  assert.equal(view.getViewport().cx, view.proj.project(20, 0).x);
  assert.equal(overlay('.route-planner-layer'), null);
  assert.equal(document.getElementById('mini-nav-line').style.display, '');
  assert.equal(nav.hidden, false);
  assert.equal(document.getElementById('mini-nav-arrow').style.display, 'none');
  push('Training', 'training-map', 38, { headingDeg: 180, localRoute: route });
  await tick();
  assert.equal(view.getViewport().cx, view.proj.project(38, 0).x);
  assert.equal(view.heading.yawDeg, 180);
  assert.equal(document.getElementById('mini-nav-arrow').style.display, 'none');
  assert.match(document.getElementById('mini-nav-info').textContent, /^0m/);
  assert.match(document.getElementById('mini-nav-info').textContent, /下一站 药店 #1/);
  view.detail.roomLabels = [];
  view.detail.labels = [{ position: [38,0], text:'药店 #1' }];
  const nextRoute = { ...route, points: route.points.slice(1) };
  push('Training', 'training-map', 38, { headingDeg: 180, localRoute: nextRoute });
  await tick();
  assert.equal(document.getElementById('mini-nav-arrow').style.display, '');
  assert.match(document.getElementById('mini-nav-info').textContent, /^102m · ↑/);
  assert.match(document.getElementById('mini-nav-info').textContent, /下一站 Cardinal/);
  assert.doesNotMatch(document.getElementById('mini-nav-info').textContent, /药店 #1/);
  assert.match(document.getElementById('mini-nav-stats').textContent, /当前 药店 #1/);
  startup.resolve({ mapId: 'training-map', position: position(3) });
  push('PVP', 'pvp-map', 57, { quaternion: [0, 0, 0, 1], localRoute: route });
  await tick();
  assert.equal(view.detail.id, 'pvp-map');
  assert.equal(view.getViewport().scale, 3);
  assert.equal(view.getViewport().cx, view.proj.project(57, 0).x);
  assert.equal(overlay('.route-planner-layer'), null);
  assert.equal(nav.hidden, true);
  const before = view.getViewport();
  push('PVP', 'pvp-map', 75, { headingDeg: 270, config: { miniAutoCenter: false } });
  viewportSync({});
  await tick();
  assert.equal(view.player.x, 75);
  assert.equal(view.heading.yawDeg, 270);
  assert.equal(view.getViewport().cx, before.cx);
  questsFetch.resolve({ tasks: [] });
  await tick();
  const nearest = view.nearestExtract;
  view.nearestExtract = () => ({ x: 250, z: 0, label: '稳定撤离点', meters: 175 });
  for (const miniNearestExtract of [undefined, false, true]) {
    push('PVP', 'pvp-map', 75, { config: { miniNearestExtract } });
    await tick();
    assert.equal(nav.hidden, miniNearestExtract === false);
    assert.match(document.getElementById('mini-nav-info').textContent, /175m/);
  }
  view.nearestExtract = nearest;
  const auto = { miniMapAutoZoom: true, miniMapDefaultZoom: 1, miniMapIndoorZoom: 1.8 };
  push('PVP', 'pvp-map', 75, { config: auto });
  await tick();
  const baseScale = view.getViewport().scale;
  push('PVP', 'pvp-map', 75, { position: position(75, 8), config: auto });
  await tick();
  assert.ok(Math.abs(view.getViewport().scale / baseScale - 1.8) < 1e-8);
  push('PVP', 'pvp-map', 75, { position: position(75, 8), config: { ...auto, miniMapAutoZoom: false } });
  await tick();
  assert.equal(view.getViewport().scale, 3);
});

test('门锁图例跟随旧配置，同钥匙多扇门共用开关，名称、刷点和机关独立', async t => {
  const { view, flush } = await fixture(t, []);
  const { lockChoices, lockBatch } = await import('../renderer/common/lock-legend.js');
  const { keyChoices } = await import('../renderer/common/wiki-guides.js');
  const { labelToggleOff } = await import('../renderer/common/map-view.js');
  const marks = ['a','a','b'].map((keyId, i) => ({
    group: 'lock', keyId, x: (i - 1) * 35, y: 0, z: 0, label: '门锁 ' + i, shortLabel: '钥匙 ' + keyId,
  }));
  view.markerCache = marks;
  view.iconSet = new Set(['lock']);
  view.setViewport({ cx:0, cy:0, scale: 3, rot:0 });
  const drawn = () => { flush(); return view.markerLayer.querySelectorAll('.map-marker'); };
  view.setMarkerToggles({ lock: false, switch: true, wikiKey: true });
  view.setLabelToggles({ 'g-access': false });
  assert.equal(drawn().length, 0);
  assert.equal(view.markersOfGroup('lock').length, 0);
  assert.deepEqual(keyChoices(lockChoices(view.markersOfGroup('lock', true))).map(row => [row.id, row.count]),
    [['lock:a', 2], ['lock:b', 1]]);
  view.setMarkerToggles({ 'lock:a': true });
  assert.equal(drawn().length, 2);
  assert.ok(drawn().every(marker => !marker.querySelector('text')));
  assert.equal(view.markersOfGroup('lock').length, 2);
  view.setLabelToggles({ 'lock:a': true });
  assert.ok(drawn().every(marker => marker.querySelector('text')?.textContent === '钥匙 a'));
  assert.equal(labelToggleOff(view.labelToggles, 'switch'), true);
  assert.equal(labelToggleOff(view.labelToggles, 'lock:b'), true);
  assert.equal(view.groupVisible('switch'), true);
  assert.equal(view.groupVisible('wikiKey'), true);
  assert.deepEqual(lockBatch(view.markerToggles, false), { 'lock:a': false });
  view.setMarkerToggles({ lock: true, ...lockBatch(view.markerToggles, true) });
  assert.equal(drawn().length, 3);
  view.setLabelToggles({ 'g-access': true, ...lockBatch(view.labelToggles, true) });
  assert.ok(drawn().every(marker => marker.querySelector('text')));
});

test('关闭开关大类后只启用对应操作点，单独切换名称，再关掉时详情也不能强显', async t => {
  const { view, flush } = await fixture(t, []);
  const { lockChoices, lockBatch } = await import('../renderer/common/lock-legend.js');
  const marks = [0,1].map(i => ({
    group:'switch', switchToggle:'switch:m:' + i, x:i * 35, y:0, z:0, label:'警报', shortLabel:'警报',
  }));
  view.markerCache = marks;
  view.iconSet = new Set(['switch']);
  view.setViewport({ cx:0, cy:0, scale:3, rot:0 });
  const drawn = () => { flush(); return view.markerLayer.querySelectorAll('.map-marker'); };
  view.setMarkerToggles({ switch:false });
  view.setLabelToggles({ 'g-access':false });
  assert.equal(drawn().length, 0);
  assert.deepEqual(lockChoices(view.markersOfGroup('switch', true)).map(x => x.keyItems[0].id), marks.map(m => m.switchToggle));
  view.setMarkerToggles({ 'switch:m:1':true });
  assert.deepEqual(view.markersOfGroup('switch'), [marks[1]]);
  assert.equal(drawn().length, 1);
  assert.ok(!drawn()[0].querySelector('text'));
  view.setLabelToggles({ 'switch:m:1':true });
  assert.equal(drawn()[0].querySelector('text')?.textContent, '警报');
  view.revealSwitch(marks[1]);
  view.setMarkerToggles(lockBatch(view.markerToggles, false, 'switch'));
  assert.equal(drawn().length, 0);
});

test('门锁与钥匙刷点在信息卡和图例共用正确的资源', async t => {
  const { view } = await fixture(t);
  view.iconSet = new Set(['key', 'lock', 'wiki_key']);
  assert.equal(view.keyMarkerIcon('lock'), 'lock.png');
  assert.equal(view.keyMarkerIcon('wikiKey'), 'key.png');
  assert.equal(view.keyMarkerIcon('extract_pmc'), null);
  view.iconSet.delete('lock');
  assert.equal(view.keyMarkerIcon('lock'), null);
});

test('map and radar annotations use each author’s live color, including drafts and saved paths', async t => {
  const { view, flush, down, move, up } = await fixture(t);
  const pts = [{ x: 1, z: 5 }, { x: 7, z: 5 }];
  const oldAnno = { id: 'own', kind: 'path', color: '#ff0000', pts };
  const peerAnno = { id: 'peer', kind: 'line', color: '#00ff00', owner: 'mate', pts };
  view.setPeers([{ id: 'mate', memberColor: '#d97706' }], { memberColor: '#6040e1' });
  view.setAnnotations([oldAnno]);
  view.setPeerAnnos([peerAnno]);
  view.setDrawMode({ tool: 'pen', width: 4 });
  down(35, 45);
  move(65, 45);
  flush();
  const stroke = className => view.annoLayer.querySelector(`.${className}`).getAttribute('stroke');
  assert.equal(stroke('anno-item'), '#6040e1');
  assert.equal(stroke('anno-draft'), '#6040e1');
  assert.equal(stroke('peer-anno'), '#d97706');
  up(65, 45);
  assert.equal(view.annos.length, 1);
  down(65, 45, 2); up(65, 45, 2);
  flush();
  assert.equal(view.annos.at(-1).color, '#6040e1');
  view.setPeers([{ id: 'mate', memberColor: '#e11d48' }], { memberColor: '#22aaff' });
  flush();
  assert.equal(stroke('anno-item'), '#22aaff');
  assert.equal(stroke('peer-anno'), '#e11d48');
  assert.equal(oldAnno.color, '#ff0000');
  assert.equal(peerAnno.color, '#00ff00');
});

test('start pick is a one-shot blank left click and preserves measurement, markers and drags', async t => {
  const { view, flush, down, up, move, key } = await fixture(t);
  const picked = [], cancelled = [];
  view.setFloor('upper');
  view.setMeasureMode(true);
  assert.equal(view.beginRouteStartPick(point => picked.push(point), reason => cancelled.push(reason)), true);
  const exits = [];
  view.onMarkerClick = marker => exits.push(marker);
  flush();
  const upperExit = () => view.markerLayer.querySelectorAll('.map-marker')
    .find(marker => marker.getAttribute('data-group') === 'extract_pmc');
  const marker = upperExit();
  assert.ok(marker);
  down(20, 20); up(20, 20, 0, marker);
  marker.dispatch('click');
  assert.equal(exits.length, 1);
  assert.equal(view.el.classList.contains('route-start-pick'), true);
  down(10, 10, 1); up(10, 10, 1);
  down(10, 10); move(30, 20); up(30, 20);
  down(10, 10); up(10, 10, 0, new Node('outside'));
  assert.deepEqual(picked, []);
  view.setViewport({ cx: 3, cy: 4, scale: 2, rot: 0 });
  flush();
  key('Escape', { tagName: 'INPUT' });
  assert.equal(view.el.classList.contains('route-start-pick'), true);
  down(10, 12); up(10, 12);
  assert.deepEqual(picked, [{ x: 8, z: 10, floor: 'upper' }]);
  assert.deepEqual(cancelled, []);
  assert.deepEqual(view.measurePoints, []);
  assert.equal(view.el.classList.contains('route-start-pick'), false);
  assert.equal(view.setRoute({ points: [picked[0], { x: 20, z: 20, y: 8 }] }), true);
  assert.equal(upperExit().dispatch('click').propagationStopped, true);
  assert.deepEqual(exits.map(({ group, x, z, y }) => ({ group, x, z, y })),
    Array.from({ length: 2 }, () => ({ group: 'extract_pmc', x: 20, z: 20, y: 8 })));
  down(12, 12); up(12, 12);
  assert.equal(picked.length, 1);
  assert.deepEqual(view.measurePoints, [{ x: 9, z: 10 }]);
});

test('Escape and map changes clear route callbacks, picking cursor and only the route layer', async t => {
  const { view, load, flush, key, routeLayer } = await fixture(t);
  const reasons = [];
  const arm = () => {
    view.setRoute({ points: [{ x: 1, z: 2 }] }, { onCancel: reason => reasons.push(['route', reason]) });
    view.beginRouteStartPick(() => assert.fail('unexpected start pick'), reason => reasons.push(['pick', reason]));
  };
  const annos = view.annoLayer;
  const peers = view.peerLayer;
  arm();
  flush();
  view.setDrawMode({ tool: 'pen' });
  assert.deepEqual(reasons, [['pick', 'draw-mode']]);
  assert.equal(key('Escape').defaultPrevented, true);
  assert.ok(routeLayer());
  assert.equal(view.drawMode, null);
  view.beginRouteStartPick(() => {}, reason => reasons.push(['pick', reason]));
  assert.equal(key('Escape').defaultPrevented, true);
  assert.deepEqual(reasons.slice(1), [['pick', 'escape'], ['route', 'escape']]);
  assert.equal(routeLayer(), null);
  assert.equal(view.annoLayer, annos);
  assert.equal(view.peerLayer, peers);
  flush();
  assert.equal(routeLayer(), null);
  arm();
  await load('another-fictional-map');
  assert.deepEqual(reasons.slice(-2), [['pick', 'map-change'], ['route', 'map-change']]);
  assert.equal(routeLayer(), null);
  assert.equal(view.el.classList.contains('route-start-pick'), false);
});


test('关闭图例仍绘制本局和手选出口，自动最近优先稳定出口', async t => {
  const car = { id:'car', faction:'pmc', name:'宿舍载具撤离点', position:{ x:10, z:5, y:0 } };
  const safe = { id:'safe', faction:'pmc', name:'稳定点', position:{ x:45, z:5, y:0 } };
  const { view, flush } = await fixture(t, [car, safe]);
  const count = () => view.overlaySvg.querySelectorAll('.map-marker').filter(el => el.getAttribute('data-group') === 'extract_pmc').length;
  view.setMarkerToggles({ extract_pmc:false });
  flush();
  assert.equal(count(), 0);
  assert.equal(view.nearestExtract(0,0).x, 45);
  assert.equal(view.nearestExtract(0,0,'pvp','pmc',car.position).x, 10);
  view.setPeers([], { raidExtracts:{ mapId:'fictional-map', entries:[{ id:'safe', status:'available' }] } });
  flush();
  assert.equal(count(), 1);
  assert.equal(view.nearestExtract(0, 0, 'pve', 'pmc', car.position).x, 10);
  view.setPeers([], { raidExtracts: { mapId: 'fictional-map', entries: [{ id: 'car', status: 'conditional' }] } });
  assert.equal(view.nearestExtract(0, 0, 'pve'), null);
  assert.equal(view.nearestExtract(0, 0, 'pve', 'pmc', safe.position).x, 45);
  view.setPeers([], { raidExtracts:{ mapId:'fictional-map', entries:[{ id:'safe', status:'available' }] } });
  view.setRoute({ points:[{x:0,z:0},car.position] });
  flush();
  assert.equal(count(), 2);
});

test('主图和雷达在不换图的情况下即时切换撤离偏好，手选和关闭状态优先', async t => {
  const safe = { id: 'safe', faction: 'pmc', name: '普通出口', position: { x: 10, z: 5, y: 0 } };
  const flare = { id: 'flare', faction: 'pmc', name: '铁路通道（信号弹）', exitPreference: 'greenFlare',
    position: { x: 60, z: 5, y: 0 } };
  const { view } = await fixture(t, [safe, flare]);
  const use = (greenFlare, status = 'conditional') => view.setRaidContext({ mode: 'pve', raidRole: 'pmc',
    extractPreferences: { greenFlare }, raidExtracts: { mapId: 'fictional-map',
      entries: [{ id: safe.id, status: 'available' }, { id: flare.id, status }] } });
  const nearest = fixed => view.nearestExtract(0, 0, 'pve', 'pmc', fixed)?.marker.extractName;
  use(false);
  assert.equal(nearest(), safe.name);
  use(true);
  assert.equal(nearest(), flare.name);
  assert.equal(nearest(safe.position), safe.name);
  use(true, 'unavailable');
  assert.equal(nearest(), safe.name);
  use(false);
  assert.equal(nearest(), safe.name);
});

test('主图和雷达强制绘制本局 Scav 出口，隐藏 PMC 任务与 PvE 合作出口，结束后恢复', async t => {
  const exits = [
    { id: 'pmc', name: 'PMC', faction: 'pmc', position: { x: 5, y: 0, z: 0 } },
    { id: 'coop', name: '合作撤离点', faction: 'shared', position: { x: 10, y: 0, z: 0 } },
    { id: 'scav', name: '通风管道', faction: 'scav', position: { x: 20, y: 0, z: 0 } },
  ];
  const { view, flush } = await fixture(t, exits);
  view.iconSet = new Set(['extract_pmc', 'extract_scav', 'extract_shared']);
  view.setMarkerToggles({ extract_scav: false });
  view.setLabelToggles({ extract_scav: false });
  view.setQuests([{ id: 'quest', label: 'PMC 任务', mine: true, zones: [], spots: [{ x: 12, y: 0, z: 12 }] }]);
  view.setQuestFocus({ x: 3, y: 0, z: 3 });
  const markers = group => view.overlaySvg.querySelectorAll('.map-marker').filter(el => el.getAttribute('data-group') === group);
  const shown = group => markers('extract_' + group).length;
  const raidExtracts = { mapId: 'fictional-map', entries: exits.map(({ id }) => ({ id, status: 'available' })) };
  for (const mini of [false, true]) {
    view.mini = mini;
    view.setMarkerToggles({ extract_scav: undefined });
    view.setRaidContext({ raidRole: 'pmc', mode: 'pve', raidExtracts });
    flush();
    assert.equal(shown('scav'), 0);
    assert.equal(shown('pmc'), 1);
    assert.equal(shown('shared'), 0);
    view.setMarkerToggles({ extract_scav: true });
    flush();
    assert.equal(shown('scav'), 1);
    assert.equal(view.nearestExtract(20, 0, 'pve').x, 5);
    view.setMarkerToggles({ extract_scav: false });
    view.setRaidContext({ raidRole: 'scav', mode: 'pve', raidExtracts });
    flush();
    assert.equal(shown('pmc'), 0);
    assert.equal(shown('shared'), 0);
    assert.equal(shown('scav'), 1);
    const marker = markers('extract_scav')[0];
    assert.equal(marker.querySelector('image').getAttribute('href'), 'app://data/icons/extract_scav.png');
    assert.equal(marker.querySelector('text').textContent, '通风管道');
    assert.equal(view.overlaySvg.querySelector('.quest-focus'), null);
    assert.equal(view.overlaySvg.querySelector('.quest-spot'), null);
    const near = view.nearestExtract(0, 0, 'pve', 'pmc', exits[1].position);
    assert.equal(near.label, '通风管道');
    assert.equal(near.meters, 20);

    view.setRaidContext({ raidRole: 'scav', mode: 'pve', showPveCoopExtracts: true, raidExtracts });
    flush();
    assert.equal(shown('shared'), 1);
    view.setRaidContext({ raidRole: null, mode: 'regular', raidExtracts: null });
    flush();
    assert.equal(shown('pmc'), 1);
    assert.equal(shown('scav'), 0);
    assert.equal(shown('shared'), 1);
    assert.ok(view.overlaySvg.querySelector('.quest-focus'));
  }
});

test('合并的撤离点保留条件、点击与两个阵营的 ID，全队纯绿只在人人可撤时出现', async t => {
  const door = { id: 'pmc-exit', name: 'Door', faction: 'pmc', condition: '电源接通后撤离', conditionShort: '需供电',
    position: { x: 20, z: 20, y: 8 } };
  const scavDoor = { ...door, id: 'scav-exit', faction: 'scav', position: { x: 22, z: 20, y: 8 } };
  const { view, flush } = await fixture(t, [door, scavDoor]);
  view.setFloor('upper');
  const peer = { id: 'peer', nick: '小队友', map: 'fictional-map', memberColor: '#c080a0' };
  const raidExtracts = { mapId: 'fictional-map', entries: [{ id: 'scav-exit', status: 'available' }] };
  const exits = () => view.overlaySvg.querySelectorAll('.map-marker').filter(el => el.getAttribute('data-group') === 'extract_shared');
  const marker = () => exits()[0];
  const dotColors = () => marker().querySelectorAll('.raid-extract-dot').map(el => el.getAttribute('fill'));
  view.setPeers([peer], { raidExtracts, memberColor: '#010203' });
  flush();
  assert.equal(exits().length, 1);
  assert.equal(marker().getAttribute('data-raid-extract'), 'available');
  assert.deepEqual(dotColors(), ['#010203']);
  assert.match(marker().querySelector('title').textContent, /电源接通后撤离.*本局可撤离/);
  view.setPeers([{ ...peer, extracts: ['pmc-exit'] }]);
  flush();
  assert.deepEqual(dotColors(), ['#00ff00']);
  assert.match(marker().querySelector('title').textContent, /全队可撤离/);
  let clicked;
  view.onMarkerClick = mark => { clicked = mark; };
  marker().dispatch('click');
  assert.deepEqual(clicked.extractIds, ['pmc-exit', 'scav-exit']);
  assert.equal(clicked.condition, door.condition);
  assert.equal(clicked.shortLabel, 'Door');
  view.setPeers([{ ...peer, extracts: ['pmc-exit'] }, { id: 'different-map', map: 'other', extracts: ['pmc-exit'] }]);
  flush();
  assert.deepEqual(dotColors(), ['#010203', '#c080a0']);
  view.setPeers([], { raidExtracts: { ...raidExtracts, entries: [] } });
  flush();
  assert.equal(marker().getAttribute('data-raid-extract'), 'absent');
  view.setPeers([], { raidExtracts: null });
  flush();
  assert.equal(marker().getAttribute('data-raid-extract'), null);
  assert.match(marker().querySelector('title').textContent, /电源接通后撤离/);
});

test('范围默认关闭，反复平移缩放只留当前帧，关掉范围保留图钉', async t => {
  const { view, flush } = await fixture(t);
  view.setMapPreferences({});
  view.markerCache = ['boss', 'cultist'].map(group => ({ group, bossInfo: group === 'boss', x: 0, z: 0, label: group }));
  view.setMarkerToggles({ boss: true, cultist: true });
  flush();
  const zones = () => view.overlaySvg.querySelectorAll('.boss-area');
  assert.equal(zones().length, 0);
  view.setMapPreferences({ bossAreas: { boss: true, cultist: true } });
  flush();
  assert.equal(zones().length, 2);
  const before = zones()[0].getAttribute('points');
  for (let i = 1; i <= 30; i++) {
    view.setViewport({ cx: i, cy: i, scale: 1 + i / 20, rot: 0 });
    flush();
    assert.equal(zones().length, 2);
  }
  assert.notEqual(zones()[0].getAttribute('points'), before);
  view.setMapPreferences({ bossAreas: {} });
  flush();
  assert.equal(zones().length, 0);
  assert.equal(view.markerLayer.querySelectorAll('.map-marker').length, 2);
});

test('定位无朝向时显示手选出口，OO 漏识别仍保留，切回自动后实时刷新', async t => {
  const exits = ['东门', '西门'].map((name, i) => ({ name, id: name, faction: 'pmc', position: { x: i * 40 + 10, z: 0, y: 0 } }));
  const { view } = await fixture(t, exits);
  const source = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  const ctx = { view, state: { raidRole: 'pmc' }, routeActive: true, directMarker: null, routeEnd: exits[0].position,
    $: sel => { assert.equal(sel,'#route-faction'); return { value: 'pmc' }; } };
  require('node:vm').runInNewContext(source.slice(source.indexOf('function updateTravelStatus('), source.indexOf('let quickBusy')), ctx);
  const highlighted = (name, meters) => {
    const near = ctx.updateTravelStatus({});
    assert.equal(view.nearestExfil, near.marker);
    assert.deepEqual([near.label, near.meters], [name, meters]);
  };
  view.setPlayer({ x: 0, y: 0, z: 0 }, null);
  highlighted('东门',10);
  ctx.directMarker = { x: 4, z: 5, label: '圣诞树' };
  highlighted('东门',10);
  ctx.directMarker = null;
  view.setRaidContext({ raidRole: 'pmc', raidExtracts: { mapId: view.detail.id, entries: [{ id: '西门', status: 'available' }] } });
  highlighted('东门',10);
  ctx.routeEnd = undefined;
  highlighted('西门',50);
  view.setPlayer({ x: 48, y: 0, z: 0 }, null);
  highlighted('西门',2);
});

test('地图任务点依图例显示共同参与人的队号，隐藏或重连不混淆任务编号', async t => {
  const { view, flush } = await fixture(t);
  const peers = [{ id: 'z', nick: '陈' }, { id: 'a', nick: '陈' }];
  view.setPeers(peers, { selfId: 'm' });
  view.setQuests([{ id: 'q', label: '#4 查找', mine: true, peers: ['z','a'], ownersText: '你和队友',
    zones: [{ x: 0, z: 0, bottom: -1, top: 1 }] }]);
  const label = () => {
    flush();
    const group = view.questMarkLayer.querySelector('.quest-name');
    if (!group) return;
    assert.equal(group.children.at(-1).textContent, '#4 查找');
    assert.equal(group.getAttribute('pointer-events'), 'none');
    const marks = group.querySelectorAll('.quest-member-mark');
    for (const mark of marks) assert.equal(mark.querySelector('circle').getAttribute('stroke'),mark.querySelector('text').getAttribute('fill'));
    return marks.map(mark=>[mark.getAttribute('data-member'),mark.querySelector('text').textContent]);
  };
  assert.deepEqual(label(), [['a','1'],['m','2'],['z','3']]);
  view.setMarkerToggles({ 'quest:mine': false, 'quest:peer:a': false });
  assert.deepEqual(label(), [['z','3']]);
  view.setPeers([...peers].reverse(), { selfId: 'm' });
  assert.deepEqual(label(), [['z','3']]);
  view.setMarkerToggles({ 'quest:mine': false, 'quest:peer:a': false, 'quest:peer:z': false });
  assert.equal(label(), undefined);
  view.setMarkerToggles({ 'quest:mine': true, 'quest:peer:a': true, 'quest:peer:z': true });
  view.setLabelToggles({ 'g-quest': false });
  assert.equal(label(), undefined);
  assert.ok(view.questMarkLayer.querySelector('.quest-dot'));
});

test('主图和雷达的任务刷新点沿用本人和队友的彩色圆标，箭头仍用昵称首字', async t => {
  const { view, flush, steps } = await fixture(t);
  const peer = {id:'b', nick:'测试乙', memberColor:'#ff9d52', memberMark:'A', pos:{x:20,z:20,y:1}};
  view.setPeers([peer],{selfId:'a', selfMark:'林',memberColor:'#22d3ee'});
  view.setQuests([{ id:'task', label:'#1 寻找物品', mine:true, peers:['b'], spots:[{x:0,y:0,z:0}] }]);
  view.setRoute({points:[{x:10,z:10},{x:20,z:20}]});
  const legend = view.getLegend().find(group=>group.id==='g-quest').items;
  assert.deepEqual(legend.filter(it=>it.swatch==='peer').map(it=>[it.id,it.initial,it.color]),
    [['quest:mine','林','#22d3ee'],['quest:peer:b','A','#ff9d52']]);
  for (const mini of [false,true]) {
    view.mini = mini;
    view.setViewport({cx:0,cy:0,scale:1,rot:0});
    flush();
    const marks = view.questMarkLayer.querySelectorAll('.quest-member-mark');
    assert.deepEqual(marks.map(mark=>[mark.querySelector('text').textContent,mark.querySelector('circle').getAttribute('stroke')]),
      [['林','#22d3ee'],['A','#ff9d52']]);
    assert.equal(view.questMarkLayer.querySelector('.quest-name').children.at(-1).textContent,'#1 寻找物品');
    assert.deepEqual(steps(),['1','2']);
    const arrow = view.peerLayer.querySelector('.peer-mark');
    assert.equal(arrow.querySelector('text').textContent,'测');
    assert.equal(arrow.querySelector('.peer-member-mark')?.querySelector('text').textContent,mini ? undefined : 'A');
  }
  view.setPeers([],{selfId:'a'});
  flush();
  assert.equal(view.questMarkLayer.querySelectorAll('.quest-member-mark').length,0);
  assert.equal(view.questMarkLayer.querySelector('.quest-name').textContent,'#1 寻找物品');
});

test('路线摘要和雷达导航只为已有队号画圆，不改变任务编号、距离、楼层和站序', async t => {
  const { view } = await fixture(t);
  const { renderRouteMarks } = await import('../renderer/common/map-member-marks.js');
  view.setPeers([{id:'b',memberMark:'A'},{id:'c'}],{selfId:'a',selfMark:'林'});
  const render = (prefix,label,leader) => {
    const el = {textContent:prefix+label,replaceChildren(...nodes){ this.nodes=nodes; }};
    renderRouteMarks(el, view.mapMembers, label, leader);
    return (el.nodes || [el.textContent]).map(value=>typeof value==='string' ? value :
      '['+value.getAttribute('data-member')+':'+value.querySelector('text').textContent+']').join('');
  };
  assert.equal(render('跟随 A → ','〔①林〕 #1 3 层 · 跟A、林开门','b'),'跟随 [b:A] → [c:1][a:林] #1 3 层 · 跟[b:A]、[a:林]开门');
  assert.equal(render('下一站 ','① 找到关押位置 · 请队友A、林开门'),'下一站 [c:1] 找到关押位置 · 请队友[b:A]、[a:林]开门');
  assert.equal(render('下一站 ','① #2 查找物品'),'下一站 [c:1] #2 查找物品');
  assert.equal(render('120m · ↑2层 · 下一站 ','搜钥匙 · 需A①'),'120m · ↑2层 · 下一站 搜钥匙 · 需[b:A][c:1]');
  view.setPeers([{id:'b',memberMark:'A'},{id:'c',memberMark:'1'}],{selfId:'a',selfMark:'林'});
  assert.equal(render('下一站 ','〔1〕 1 号门'),'下一站 [c:1] 1 号门');
  for (const label of ['#1 查找 ①','A区 1 层','A 区域','〔林Z〕 任务','1 号门','林区','钥匙 · 需Z']) {
    assert.equal(render('下一站 ',label),'下一站 '+label);
  }
});

test('已完成目标仅在定位时临时显示对应区域与图例，不改存储的开关', async t => {
  const { view, flush } = await fixture(t);
  const zone = {x:0, z:1, bottom:-1, top:1};
  view.setMarkerToggles({'quest:mine':false,'quest:zone':false,'quest:spot':false});
  view.setQuestFocus(zone, {id:'q', label:'已完成', mine:true, zones:[zone], spots:[]});
  flush();
  assert.equal(view.groupVisible('quest:zone'),true);
  assert.equal(view.groupVisible('quest:spot'),false);
  assert.equal(view.markerToggles['quest:zone'],false);
  assert.equal(view.markersOfGroup('quest:zone').length,1);
  assert.ok(view.questMarkLayer.querySelector('.quest-dot'));
  view.clearQuestFocus();
  flush();
  assert.equal(view.groupVisible('quest:zone'),false);
  assert.equal(view.markersOfGroup('quest:zone').length,0);
  assert.ok(!view.questMarkLayer.querySelector('.quest-dot'));
});

test('点击任务点切到目标层并居中，异层任务框和刷点随手动楼层切换淡显', async t => {
  const { view, flush } = await fixture(t);
  // fixture 使用空白底图，补入真实 SVG 才有的可选层。
  view.floors.push({ key: 'upper' });
  const point = { x: 18, y: 8, z: 0 }, zone = { x: -20, z: 0, bottom: -1, top: 1 };
  view.setQuests([{ id: 'q', label: '任务', mine: true, zones: [zone], spots: [point] }]);
  flush();
  const opacity = name => view.questMarkLayer.querySelector(name).getAttribute('opacity');
  assert.equal(opacity('.quest-spot'), '0.35');
  const source = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  let center;
  const ctx = { view, pendingQuestTarget: { mapId: 'm', point }, currentMapId: () => 'm', questLocationKey: () => 'key',
    pickFloor: layer => view.setFloor(layer), syncFloorPicker() {}, focusWorld: (x,z) => { center = [x,z]; },
    highlightQuestTarget() {}, syncQuestLocationButtons() {} };
  require('node:vm').runInNewContext(source.slice(source.indexOf('function applyPendingQuestTarget()'), source.indexOf('function navigateQuestObjective(')), ctx);
  ctx.applyPendingQuestTarget();
  flush();
  assert.equal(view.floor, 'upper');
  assert.deepEqual(center, [18, 0]);
  assert.equal(opacity('.quest-dot'), '0.35');
  assert.notEqual(opacity('.quest-spot'), '0.35');
  view.setOffFloorStyle('hide');
  flush();
  assert.equal(view.questMarkLayer.querySelector('.quest-dot'), null);
  assert.ok(view.questMarkLayer.querySelector('.quest-spot'));
  view.setFloor('ground');
  flush();
  assert.equal(view.questMarkLayer.querySelector('.quest-spot'), null);
  assert.ok(view.questMarkLayer.querySelector('.quest-dot'));
  view.setOffFloorStyle('ghost');
  flush();
  assert.equal(opacity('.quest-spot'), '0.35');
});

test('精简保留撤离点，关闭后恢复勾选，严格分层不误显相邻楼板的点', async t => {
  const { view, flush } = await fixture(t);
  const detail = map('compact');
  detail.fieldNotes = [{ kind:'holiday', name:'圣诞树', position:{x:-28,y:5.1,z:5} }];
  await view.setMap(detail,null);
  view.floors.push({key:'upper'});
  view.setViewport({cx:0,cy:0,scale:2,rot:0});
  view.setPlayer({x:0,y:4.9,z:-20});
  view.setMarkerToggles({fieldHoliday:true,extract_pmc:true});
  const groups = () => view.overlaySvg.querySelectorAll('.map-marker').map(el=>el.aquaMarker.group);
  view.setOffFloorStyle('hide');
  flush();
  assert.ok(groups().includes('extract_pmc'));
  assert.ok(!groups().includes('fieldHoliday'));
  view.setFloor('upper');
  flush();
  assert.ok(groups().includes('fieldHoliday'));
  const saved = {...view.markerToggles};
  view.setLegendCompact(true);
  flush();
  assert.ok(groups().includes('extract_pmc'));
  assert.ok(!groups().includes('fieldHoliday'));
  view.setLegendCompact(false);
  flush();
  assert.ok(groups().includes('fieldHoliday'));
  assert.deepEqual(view.markerToggles,saved);
});

test('SPT 实际点位在同一覆盖层独立过滤，默认无巡逻线、关闭后不残留', async t => {
  const { view, flush } = await fixture(t, []);
  const reserve = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='reserve').detail;
  const points = require('../data/boss-tactical-points.json').maps[reserve.id];
  const trees = require('../data/event-points.json').maps[reserve.id];
  const detail = { ...map(reserve.id), name:reserve.name, layers:[], extracts:[], ...points, ...trees,
    fieldNotes:require('../data/field-notes.json').maps[reserve.id]?.fieldNotes };
  await view.setMap(detail,null);
  view.setMarkerToggles({});
  flush();
  const group = key=>view.overlaySvg.querySelectorAll('.map-marker').filter(n=>n.aquaMarker.group===key);
  const lines = ()=>view.overlaySvg.querySelectorAll('.tactical-segment');
  const legend = view.getLegend().find(g=>g.id==='g-threat');
  const patrol='patrol:glukhar';
  assert.deepEqual(legend.items.map(i=>i.id),['bossStay','guardPost']);
  assert.equal(group('bossStay').length,points.bossStays.length);
  assert.equal(group('bossStay')[0].querySelector('image').getAttribute('href'),'app://data/icons/tactical-star.svg');
  assert.ok(group('guardPost')[0].querySelector('circle'));
  const measured = detail.fieldNotes.filter(p => p.kind === 'holiday');
  assert.deepEqual(group('fieldHoliday').map(n => n.aquaMarker.searchRadius), measured.map(p => p.radius));
  assert.equal(group(patrol).length,0);
  assert.equal(lines().length,0);
  view.setMarkerToggles({bossStay:false,fieldHoliday:false,patrol:true});
  flush();
  assert.equal(group('bossStay').length+group('fieldHoliday').length,0);
  assert.equal(group('guardPost').length,points.guardPosts.length);
  assert.equal(group(patrol).length+lines().length,0,'旧配置打开巡逻亦无节点和线段');
  view.setMarkerToggles({guardPost:false,[patrol]:true});
  flush();
  assert.equal(lines().length+group('guardPost').length+group(patrol).length,0);
});

test('海关的自定义地名与改名独立显示，机枪默认不受其它楼层过滤，AGS 照常过滤', async t => {
  const { view, flush } = await fixture(t, []);
  const { mapLandmarkKey } = await import('../renderer/common/map-callouts.js');
  const { id, key, svgLayer, layers, bounds, transform, stationaryWeapons, labels } =
    require('../data/maps-dump.json').maps.find(m=>m.detail.key==='customs').detail;
  const source = labels.find(l=>l.text==='主播房');
  const detail = { id, key, svgLayer, layers, bounds, transform, stationaryWeapons, labels };
  await view.setMap(detail, null);
  // 放大到图标免避让的比例，避免把同一建筑上的相邻机枪合并。
  view.refScale = view.view.scale / 4;
  view.setMarkerToggles({ label:false, weapon:true });
  view.setOffFloorStyle('hide');
  view.setFloor(svgLayer);
  const local = {id:'gpu',map:id,x:566,y:2,z:-55,floor:svgLayer,name:'显卡房',origin:'local'};
  const aliases = [local,{...local,id:'room',target:mapLandmarkKey(source),name:'二楼北侧'}];
  assert.equal(view.setCallouts(aliases),true);
  assert.equal(view.setCallouts(aliases),false);
  flush();
  const names = () => view.markerEls.filter(el => el.aquaMarker.group==='callout').map(el=>el.querySelector('text').textContent);
  assert.deepEqual(names(),['显卡房']);
  assert.equal(view.getLegend().find(g=>g.id==='g-label').items.find(i=>i.id==='callout').count,2);
  const guns = () => view.markerEls.filter(el=>el.aquaMarker.group==='weapon').map(el=>el.aquaMarker);
  assert.equal(guns().length,3);
  assert.ok(guns().every(m=>m.machineGun && !m.offFloor));
  view.setMapPreferences({machineGunNormal:false});
  flush();
  assert.equal(guns().length,0);
  view.setFloor('Second_Floor');
  flush();
  assert.deepEqual(names(),['二楼北侧']);
  assert.ok(guns().some(m=>!m.machineGun));
  view.setCallouts([]);
  const regular = ['label','labelUpper'].flatMap(k=>view.markersOfGroup(k));
  assert.deepEqual(regular.filter(m=>/^\d+号仓库$/.test(m.label) && view.floorForMarker(m)===svgLayer)
    .map(m=>m.label).sort(), ['3号仓库','4号仓库','6号仓库','7号仓库','17号仓库'].sort());
  const room = regular.find(m=>m.label==='主播房');
  assert.equal(view.floorForMarker(room),'Second_Floor');
  assert.ok(room.z<source.position[1]);
});

test('海关货运车厢覆盖化学品 1 的所有已知刷点，矩形统一在抽象图坐标中投影', () => {
  const { railcars } = require('../renderer/common/customs-structures.js');
  const task = require('../data/quests-dump.json').tasks.find(t=>t.id==='5979f9ba86f7740f6c3fe9f2');
  const spots = task.objectives.flatMap(o=>o.spots);
  assert.equal(spots.length,3);
  const inCar = (ring,{x,z}) => {
    const signs = ring.map(([a,b],i) => {
      const [c,d] = ring[(i+1)%ring.length];
      return Math.sign((x-a)*(d-b)-(z-b)*(c-a));
    });
    return signs.every(v=>v===signs[0]);
  };
  assert.equal(new Set(railcars.map(([id])=>id)).size,railcars.length);
  assert.equal(railcars.filter(([,ring])=>spots.every(spot=>inCar(ring,spot))).length,1);
});

test('海关 17 号仓：默认 13px 上限下，钥匙 Aa 与两份相邻文件独立显示，文字避让不移动图标', async t => {
  const { view, flush } = await fixture(t, []);
  const maps = require('../src/maps-data');
  const { passPoints } = require('../renderer/common/pass-documents');
  maps.load(require.resolve('../data/maps-dump.json'));
  const detail = maps.getByKey('customs');
  const key = detail.lootLoose.find(p => p.name === '宿舍110房间钥匙刷点');
  const { x, z } = key.position;
  const docs = passPoints(require('../data/season-2.json'), detail).filter(p => Math.hypot(p.x - x, p.z - z) < 5);
  const { id, svgLayer, layers, bounds, transform } = detail;
  view.iconSet = new Set(Object.keys(require('../data/icons/manifest.json').files));
  await view.setMap({ id, key: detail.key, svgLayer, layers, bounds, transform, lootLoose: [key],
    passDocuments: docs, labels: detail.labels.filter(l => l.text === '17号仓') }, null);
  view.markerMaxSize = 13;
  view.refScale = 5;
  view.setMarkerToggles({ wikiKey: true, 'season2:project': true, 'season2:finances': true });
  const center = view.proj.project(x, z);
  const texts = (keys, files) => {
    view.setLabelToggles({ 'g-wiki-key': keys, 'g-pass': files });
    flush();
    const markers = view.markerEls.filter(el => el.aquaMarker.group !== 'label');
    assert.equal(markers.length, 3);
    for (const el of markers) {
      assert.ok(el.querySelector('image'));
      const m = el.aquaMarker;
      const enabled = m.group === 'wikiKey' ? keys : files;
      const label = el.querySelector('text');
      assert.equal(label?.textContent, enabled ? m.shortLabel : undefined, m.group);
      if (enabled) assert.ok(Number(label.getAttribute('font-size')) >= 9);
    }
    return markers.map(el => [el.aquaMarker.group, el.getAttribute('transform')]);
  };
  for (const scale of [10, 35]) {
    view.setViewport({ cx: center.x, cy: center.y, scale, rot: 0 });
    const original = texts(true, true);
    assert.deepEqual(texts(false, true), original);
    assert.deepEqual(texts(true, false), original);
  }
});

test('三类任务的区域、刷新点与队友开关各自计数和定位', async t => {
  const { view, flush } = await fixture(t);
  view.setPeers([{id:'b',nick:'队友',pos:{x:20,z:20,y:1}}],{selfId:'a'});
  const base = { label:'目标', mine:false, peers:['b'], zones:[{x:1,y:0,z:2}], spots:[{x:3,y:0,z:4}] };
  view.setQuests([{...base,id:'a'}, {...base,id:'b',kind:'story'}, {...base,id:'c',kind:'operation'}]);
  const entries = () => view.getLegend().find(g=>g.id==='g-quest').items;
  for (const prefix of ['quest:','quest:story:','quest:operation:']) {
    assert.equal(entries().find(it=>it.id===prefix+'peer:b').count,1);
    for (const key of ['spot','zone']) assert.equal(view.markersOfGroup(prefix+key,true).length,1);
  }
  view.setMarkerToggles({'quest:operation:peer:b':false,'quest:story:spot':false});
  flush();
  assert.equal(view.markersOfGroup('quest:operation:zone',true).length,0);
  assert.equal(view.markersOfGroup('quest:story:zone',true).length,1);
  assert.equal(view.markersOfGroup('quest:spot',true).length,1);
  assert.equal(view.groupVisible('quest:story:spot'),false);
});

test('多人共享任务按成员独立控制每种区域和物品，合并点的队号同步过滤', async t => {
  const { view, flush } = await fixture(t);
  view.setPeers([{id:'b',nick:'队友',pos:{x:20,z:20,y:1}}], {selfId:'a'});
  for (const kind of ['side','story','operation']) {
    const prefix = kind === 'side' ? 'quest:' : 'quest:' + kind + ':';
    const zone = prefix + 'zone', spot = prefix + 'spot';
    const peerZone = zone + ':peer:b', peerSpot = spot + ':peer:b';
    view.setQuests([{id:'shared',kind,mine:true,peers:['b'],label:'任务',zones:[{x:0,z:0,y:0}],spots:[{x:80,z:60,y:0}]}]);
    const list = view.getLegend().find(g => g.id === 'g-quest').items;
    for (const key of [zone,spot,peerZone,peerSpot]) {
      assert.equal(list.find(it=>it.id===key).count,1);
      assert.equal(view.markersOfGroup(key).length,1);
    }
    view.setMarkerToggles({[zone]:false,[peerSpot]:false});
    flush();
    const marks = () => view.questMarkLayer.querySelectorAll('.quest-member-mark').map(m=>m.getAttribute('data-member'));
    assert.deepEqual(marks().sort(),['a','b']);
    view.setMarkerToggles({[peerZone]:false});
    flush();
    assert.deepEqual(marks(),['a']);
    assert.equal(view.questMarkLayer.querySelector('.quest-dot'),null);
    view.setMarkerToggles({[spot]:false});
    flush();
    assert.deepEqual(marks(),[]);
  }
});
