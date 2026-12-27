const test = require('node:test');
const assert = require('node:assert/strict');

// Exercise the actual MapView event handlers without launching Electron or a window.
class FakeNode {
  constructor() {
    this.listeners = new Map();
    this.children = new Map();
    this.classList = { toggle() {}, add() {}, remove() {} };
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatch(type, props = {}) {
    const event = { button: 0, clientX: 100, clientY: 100, target: this,
      preventDefault() { this.defaultPrevented = true; }, ...props };
    for (const fn of this.listeners.get(type) || []) fn(event);
    return event;
  }
  contains(node) { return node === this; }
  closest() { return null; }
  appendChild(node) { return node; }
  querySelector(key) {
    if (!this.children.has(key)) this.children.set(key, new FakeNode());
    return this.children.get(key);
  }
  setAttribute() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 200 }; }
}

async function fixture(t) {
  const { MapView } = await import('../renderer/common/map-view.js');
  const win = new FakeNode();
  const globals = { window: win, Element: FakeNode, cancelAnimationFrame() {}, document: { createElement: () => new FakeNode(),
    createElementNS: () => new FakeNode() }, requestAnimationFrame: () => 1 };
  for (const [key, value] of Object.entries(globals)) {
    const original = globalThis[key];
    globalThis[key] = value;
    t.after(() => { if (original === undefined) delete globalThis[key]; else globalThis[key] = original; });
  }
  const view = new MapView(new FakeNode());
  t.after(() => clearTimeout(view._overlayTimer));
  view.proj = { project: (x, z) => ({ x, y: z }), unproject: (x, y) => ({ x, z: y }) };
  const changes = [], modes = [];
  view.onAnnoChange = list => changes.push(list);
  view.onDrawModeChange = mode => modes.push(mode);
  const down = (x, y, button = 0) => view.el.dispatch('mousedown', { button, clientX: x + 100, clientY: y + 100 });
  const move = (x, y, props = {}) => win.dispatch('mousemove', { clientX: x + 100, clientY: y + 100, ...props });
  const up = (x, y, props = {}) => win.dispatch('mouseup', { clientX: x + 100, clientY: y + 100, ...props });
  const click = (x, y) => { down(x, y); up(x, y); };
  const key = (key, props = {}) => win.dispatch('keydown', { key, ...props });
  const tool = tool => view.setDrawMode({ tool });
  return { view, changes, modes, down, move, up, click, key, tool };
}

test('实地记录按地图独立合并，图例能分别隐藏节日点位和实测通道', async t => {
  const maps = require('../src/maps-data');
  const root = require('node:path').join(__dirname, '../data');
  const { view } = await fixture(t);
  maps.load(require('node:path').join(root, 'maps-dump.json'));
  const detail = maps.getByKey('interchange');
  assert.equal(detail.fieldNotes.length, 4);
  assert.equal(maps.applyOverlay([{ detail }], root, 'field-notes.json').applied, 0);
  assert.equal(maps.getByKey('customs').fieldNotes.filter(n => n.kind === 'passage').length, 2);
  for (const key of ['shoreline', 'streets-of-tarkov']) {
    assert.equal(maps.getByKey(key).fieldNotes[0].kind, 'passage');
  }
  assert.equal(maps.getByKey('factory').fieldNotes, undefined);
  view.detail = { fieldNotes: detail.fieldNotes };
  const group = view.getLegend().find(g => g.id === 'g-field');
  assert.ok(group.text);
  assert.deepEqual(group.items.map(i => [i.id, i.count]), [['fieldPassage', 2], ['fieldHoliday', 1], ['fieldLookout', 1]]);
  assert.equal(group.items.find(i => i.id === 'fieldHoliday').label, '圣诞树');
  const tree = view.markerCache.find(m => m.group === 'fieldHoliday');
  assert.equal(tree.label, '圣诞树');
  assert.match(tree.fieldGuide, /装饰球/);
  assert.ok(Math.hypot(tree.x - 237, tree.z + 69) < 2);
  assert.equal(tree.y, 22.6);
  view.detail = { fieldNotes: maps.getByKey('woods').fieldNotes };
  view.markerCache = null;
  const woods = view.getLegend().find(g => g.id === 'g-field');
  assert.deepEqual(woods.items.map(i=>[i.label,i.count]),[
    ['实测通道',11],['圣诞树',1],['搜刮提示',5],['观察位与地标',3],['受阻记录',1],
  ]);
  assert.equal(view.markersOfGroup('fieldSearch').filter(m => m.label.includes('沙拉')).length, 2);
  assert.ok(view.markersOfGroup('fieldCaution').every(m => !m.fieldTrail));
  const [lake] = view.markersOfGroup('fieldHoliday');
  const [pier] = view.markersOfGroup('fieldPassage');
  assert.ok(Math.hypot(lake.x + 22,lake.z - 163) < 1);
  assert.match(lake.fieldGuide,/红色集装箱.*浮桥/);
  assert.equal(pier.label,'湖边浮桥入口');
  assert.deepEqual(pier.fieldTrail[0],[pier.x,pier.z]);
  for (const mark of [lake,pier]) {
    const [x,z] = mark.fieldTrail.at(-1);
    assert.ok(Math.hypot(x-lake.x,z-lake.z) < 2);
  }
  view.detail = {};
  view.markerCache = null;
  assert.ok(!view.getLegend().some(g => g.id === 'g-field'));
});

test('森林容器和赛季文件的实测说明只挂在原点位，改层或换类型不套用', async t => {
  const maps = require('../src/maps-data');
  const { view } = await fixture(t);
  maps.load(require('node:path').join(__dirname, '../data/maps-dump.json'));
  const { fieldHints, lootContainers, id } = maps.getByKey('woods');
  const season = require('../data/season-2.json');
  view.seasonDocs = season.maps[id].points;
  view.seasonTypes = season.types;
  view.seasonNo = 2;
  view.detail = { fieldHints, lootContainers };
  view.getLegend();
  const loot = view.markerCache.filter(m => m.group.startsWith('loot:'));
  assert.equal(loot.length, lootContainers.length);
  assert.equal(loot.filter(m => m.fieldGuide).length, 15);
  assert.ok(loot.some(m => m.group === 'loot:medbag' && m.fieldGuide?.includes('折叠椅')));
  const docs = view.markerCache.filter(m => m.group.startsWith('season:'));
  assert.equal(docs.length, season.maps[id].points.length);
  assert.equal(docs.filter(m => m.seasonNote?.includes('测试 S2')).length, 1);
  const { position } = fieldHints.find(h => h.group === 'loot:medbag');
  view.detail = { fieldHints, lootContainers: [
    { position: { ...position, y: position.y + 3 }, lootContainer: { normalizedName: 'medbag' } },
    { position, lootContainer: { normalizedName: 'duffle-bag' } },
  ] };
  view.markerCache = null;
  view.getLegend();
  assert.ok(!view.markerCache.some(m => m.fieldGuide));
});

test('right click commits confirmed path vertices and exits drawing', async t => {
  const { view, changes, click, move, down, up, key, tool } = await fixture(t);
  tool('path');
  click(0, 0);
  click(20, 10);
  move(40, 50);
  key('Enter');
  view.el.dispatch('dblclick');
  assert.equal(changes.length, 0);
  down(70, 70, 2); up(70, 70, { button: 2 });
  assert.equal(changes.length, 1);
  assert.deepEqual(view.annos.at(-1).pts, [{ x: 0, z: 0 }, { x: 20, z: 10 }]);
  assert.ok(view.annos.at(-1).id);
  assert.equal(view.drawMode, null);
  assert.equal(view.rightPin, null);
  tool('path'); click(0, 0); move(20, 20); down(30, 30, 2);
  assert.equal(view.annos.length, 1, 'hover is not a second confirmed vertex');
});

test('Escape and cancel discard drafts, restore follow and clear location once', async t => {
  const { view, changes, modes, click, down, move, up, key, tool } = await fixture(t);
  const saved = { id: 'saved', kind: 'line', color: '#f87171', width: 4, pts: [{ x: 0, z: 0 }, { x: 20, z: 20 }] };
  view.setAnnotations([saved]);
  const focus = [];
  view.onQuestFocusChange = p => focus.push(p);
  view.setQuestFocus({ x: 10, z: 20, taskId: 'a' });
  view.setQuests([]);
  assert.equal(view.questFocus.taskId, 'a');
  tool('path'); click(0, 0); click(40, 40);
  assert.equal(view.follow, false);
  const event = key('Escape');
  assert.equal(event.defaultPrevented, true);
  assert.equal(view.questFocus.taskId, 'a'); // drawing takes priority over location
  assert.equal(view.drawMode, null);
  key('Escape');
  assert.equal(view.questFocus, null);
  assert.deepEqual(focus, [{ x: 10, z: 20, taskId: 'a' }, null]);
  assert.equal(view.follow, true);
  assert.equal(modes.at(-1), null);
  assert.deepEqual(view.annos, [saved]);
  tool('pen'); down(0, 0); move(20, 0); view.cancelDraw();
  tool('line'); up(20, 0); key('Enter');
  assert.deepEqual(view.annos, [saved]);
  assert.equal(changes.length, 0);
  const guard = key('Escape', { target: { tagName: 'INPUT' } });
  assert.equal(guard.defaultPrevented, undefined);
  assert.equal(view.drawMode.tool, 'line');
});

test('pen and shapes hold a draft until right click', async t => {
  const { view, changes, down, up, tool } = await fixture(t);
  for (const kind of ['pen', 'line', 'arrow', 'ellipse', 'rect']) {
    tool(kind);
    const count = view.annos.length;
    down(0, 0); up(20, 10, { shiftKey: kind === 'ellipse' });
    assert.equal(view.annos.length, count);
    down(40, 40, 2);
    assert.equal(view.annos.length, count + 1);
    assert.equal(view.drawMode, null);
    assert.equal(view.annos.at(-1).kind, kind);
    assert.deepEqual(view.annos.at(-1).pts.at(-1), { x: 20, z: kind === 'ellipse' ? 20 : 10 });
  }
  tool('rect'); down(0, 0); up(20, 0); down(35, 40, 2);
  assert.equal(changes.length, 5, 'zero-area rect is discarded');
});

test('undo and clear discard drafts, erase only local saved strokes, and changes report complete ID snapshots', async t => {
  const { view, changes, click, tool } = await fixture(t);
  const one = { id: 'one', kind: 'line', color: '#fff000', width: 4, pts: [{ x: 0, z: 0 }, { x: 20, z: 20 }] };
  const two = { ...one, id: 'two', pts: [{ x: 40, z: 40 }, { x: 60, z: 60 }] };
  const peer = { ...one, id: 'remote', owner: 'peer' };
  view.setAnnotations([one, two]);
  view.setPeerAnnos([peer]);
  tool('path'); click(0, 0); click(10, 10);
  assert.equal(view.undoAnno(), true);
  assert.deepEqual(view.annos.map(s => s.id), ['one', 'two']);
  assert.equal(changes.length, 0);
  assert.equal(view.finishDraw(), false);
  tool('erase'); click(10, 10);
  assert.deepEqual(changes.at(-1).map(s => s.id), ['two']);
  assert.deepEqual(view.peerAnnos, [peer]);
  assert.equal(view.undoAnno(), true);
  assert.deepEqual(changes.at(-1), []);
  view.setAnnotations([one]);
  tool('path'); click(0, 0); click(40, 40); view.clearAnnos();
  assert.deepEqual(changes.at(-1), []);
  assert.equal(view.finishDraw(), false);
  assert.equal(changes.length, 3);
});

test('ruler takes two points, keeps the fixed measurement after right click and clears on Escape', async t => {
  const { view, down, up, key } = await fixture(t);
  const pick = (x, y) => {
    down(x, y);
    up(x, y, { target: view.el });
  };
  view.setMeasureMode(true);
  pick(0, 0);
  pick(30, 40);
  down(20, 10, 2);
  assert.equal(view.measureMode, false);
  assert.deepEqual(view.measurePoints, [{ x: 0, z: 0 }, { x: 30, z: 40 }]);
  assert.equal(view.rightPin, null);
  key('Escape');
  assert.deepEqual(view.measurePoints, []);
});

test('right click and Escape cancel an active callout pick without adding a map pin', async t => {
  const { view, down, key } = await fixture(t);
  const pick = () => assert.fail('unexpected callout');
  view.onCalloutCancel = () => { view.onCalloutPoint = null; };
  view.onCalloutPoint = pick;
  down(0, 0, 2);
  assert.equal(view.onCalloutPoint, null);
  assert.equal(view.rightPin, null);
  view.onCalloutPoint = pick;
  assert.equal(key('Escape').defaultPrevented, true);
  assert.equal(view.onCalloutPoint, null);
});
