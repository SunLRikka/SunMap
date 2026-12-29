'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

class Element {
  set value(v) { this.raw = this.type === 'range' ? Math.min(v, this.max ?? 100) : v; }
  get value() { return this.raw; }
  children = [];
  events = {};
  get lastElementChild() { return this.children.at(-1); }
  get childElementCount() { return this.children.length; }
  append(...nodes) { this.children.push(...nodes); }
  prepend(node) { this.children.unshift(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(k, v) { this[k] = v; }
  addEventListener(k, fn) { this.events[k] = fn; }
  add() { const child = new Element(); this.append(child); return child; }
  createTHead() { return this.add(); }
  createTBody() { return this.add(); }
  insertRow() { return this.add(); }
  insertCell() { return this.add(); }
}

test('仪式圈同种物品占满五格时横排，逐格保留单价、复制、详情与临时排除', async t => {
  let copied, opened;
  for (const [key, value] of Object.entries({ document: { createElement: () => new Element() },
    Option: Element, AquaRitualPlan: require('../renderer/common/ritual-plan'),
    navigator: { clipboard: { writeText: async name => { copied = name; } } } })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => prev ? Object.defineProperty(globalThis, key, prev) : delete globalThis[key]);
  }
  const { createRitualUI } = await import('../renderer/common/ritual-ui.js');
  const host = new Element();
  const items = [{ id: 'item', name: '配件 默认', minFlea: 0, icon: 'small', grid: 'large',
    p: { regular: { base: 80000, avg: 10000, offers: 5 } } }];
  const render = () => ui.draw({ items, mode: 'regular', modeLabel: 'PVP', matches: () => true,
    iconUrl: row => row.icon, openItem: id => { opened = id; } });
  const ui = createRitualUI({}, host, render);
  render();
  const range = () => host.lastElementChild.children.find(el => el.className === 'ritual-head')
    .children.find(el => el.type === 'range');
  assert.equal(range().value, 400000);
  range().value = 350001;
  range().events.change();
  assert.equal(range().value, 350001);
  range().value = 400000;
  range().events.change();
  const slots = () => host.lastElementChild.children.find(el => el.className === 'ritual-slots');
  assert.equal(slots().childElementCount, 5);
  assert.match(fs.readFileSync(require.resolve('../renderer/common/ritual-ui.css'), 'utf8'),
    /\.ritual-slots\s*\{[^}]*display: grid;[^}]*grid-template-columns: repeat\(5,/);
  const [copy, cost, base, actions] = slots().children[0].children;
  assert.equal(copy.children[0].src, 'large');
  assert.match(cost.textContent, /成本 10,000/);
  assert.match(base.textContent, /基准价 80,000/);
  await copy.events.click();
  assert.equal(copied, '配件/');
  await copy.events.click({ shiftKey: true });
  assert.equal(copied, '配件 默认');
  actions.children[0].events.click();
  assert.equal(opened, 'item');
  actions.children[1].events.click();
  assert.equal(slots(), undefined);
});
