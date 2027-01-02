'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const screen = { width:1200, height:800 };
const rect = (left, top, width, height) => ({ left, top, right:left + width, bottom:top + height });
const grid = rect(640, 310, 520, 450);

test('仓库定位提示优先放在目标上方，容器第一行改到下方，滚出网格后收起', async () => {
  const { pointerPosition } = await import('../renderer/common/item-pointer.js');
  const point = (x, y) => pointerPosition(rect(x,y,60,60), grid, 260, 78, screen, []);
  assert.deepEqual(point(730, 515), { side:'above', left:630, top:427, arrow:130 });
  assert.deepEqual(point(730, 310), { side:'below', left:630, top:380, arrow:130 });
  assert.equal(point(730, 230), null);
  assert.equal(point(730, 768), null);
  const edge = point(1140, 295);
  assert.equal(edge.left + 260, screen.width - 5);
  assert.equal(edge.left + edge.arrow, 1150);
});

test('上下标签和两侧容器都被占用时移到网格外，不覆盖容器的名称和绑定工具', async () => {
  const { pointerPosition } = await import('../renderer/common/item-pointer.js');
  const cell = rect(890, 460, 60, 60);
  const labels = [rect(640,216,520,90), rect(850,400,96,18), rect(850,530,96,18)];
  const point = () => pointerPosition(cell, grid, 260, 78, screen, labels);
  assert.equal(point().side,'left');
  labels.push(rect(730,469,96,18));
  const outside = point();
  assert.equal(outside.side,'left');
  assert.ok(outside.left + 260 < grid.left);
  assert.equal(outside.top + outside.arrow, 490);
});

test('连续定位只保留当前提示。放大需显式开启，动画结束或减少动态效果后恢复静态', async t => {
  const { pointAtItem } = await import('../renderer/common/item-pointer.js');
  let reduced = false;
  const tips = new Set(), classes = new Set();
  const tags = [], style = new Map();
  const scroll = { getBoundingClientRect: () => grid, querySelectorAll: () => tags };
  const panel = { querySelectorAll: s => s === '.stash-scroll' ? [scroll] : [] };
  const cell = Object.assign(new EventTarget(), {
    isConnected: true, classList: { add:c=>classes.add(c), remove:c=>classes.delete(c) },
    style: { setProperty: (k,v)=>style.set(k,v), removeProperty:k=>style.delete(k) },
    closest: selector => selector === '.stash-scroll' ? scroll : panel,
    getBoundingClientRect: () => ({ ...rect(640,310,60,60), width:60, height:60 }),
  });
  const events = new EventTarget();
  const window = {
    addEventListener: (type, fn) => events.addEventListener(type, fn),
    removeEventListener: (type, fn) => events.removeEventListener(type, fn),
    matchMedia: query => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }),
  };
  const document = { body:{ append:el=>tips.add(el) }, createElement: () => ({
    append(){}, setAttribute(){}, remove(){ tips.delete(this); }, style:{ setProperty(){} },
    dataset:{}, offsetWidth:260, offsetHeight:78,
  }) };
  t.after(() => events.dispatchEvent(new Event('pointerdown')));
  for (const [name,value] of Object.entries({ window, document, innerWidth:1200, innerHeight:800 })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable:true });
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  pointAtItem(cell, { id:'old', companion:true });
  assert.equal(classes.size,0);
  pointAtItem(cell, { id:'new', zoom:true });
  assert.deepEqual([...classes],['item-jump-zoom']);
  assert.equal(style.get('--item-jump-origin'), 'left top');
  assert.deepEqual([...tips].map(tip=>tip.dataset.itemId),['new']);
  assert.equal([...tips][0].dataset.side,'below');
  cell.dispatchEvent(new Event('animationend'));
  assert.equal(classes.size,0);
  assert.equal(style.size,0);
  tags.push({ getBoundingClientRect: () => rect(640,392,90,18) });
  events.dispatchEvent(new Event('scroll'));
  assert.equal([...tips][0].dataset.side,'left');
  assert.equal(classes.size,0);
  pointAtItem(cell, { id:'again', zoom:true });
  assert.ok(classes.has('item-jump-zoom'));
  reduced = true;
  pointAtItem(cell, { id:'still', zoom:true, companion:true });
  assert.equal(classes.size,0);
  assert.equal(tips.size,1);
  events.dispatchEvent(new Event('pointerdown'));
  assert.equal(tips.size,0);
  const css = fs.readFileSync(require.resolve('../renderer/common/item-pointer.css'),'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)[\s\S]*?item-jump-zoom[\s\S]*?@keyframes stash-item-zoom/);
});
