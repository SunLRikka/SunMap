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

async function ritualFixture(t, writeText) {
  for (const [key, value] of Object.entries({ document: { createElement: () => new Element() },
    Option: Element, AquaRitualPlan: require('../renderer/common/ritual-plan'),
    navigator: { clipboard: { writeText } } })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => prev ? Object.defineProperty(globalThis, key, prev) : delete globalThis[key]);
  }
  const { createRitualUI } = await import('../renderer/common/ritual-ui.js');
  return createRitualUI;
}

test('普通献祭按模板分别建立资料库跳转，缺失条目保留原名', async t => {
  await ritualFixture(t);
  const { ritualRuleItems } = await import('../renderer/common/ritual-ui.js');
  const {ordinary,sixHourRewards} = require('../renderer/common/ritual-exclusions');
  const items = new Map(require('../data/economy-dump.json').items.map(item=>[item.id,item]));
  const rules = [...Object.values(ordinary).flat(),...sixHourRewards];
  const {available,missing} = ritualRuleItems(rules,items);
  assert.deepEqual(available.map(row=>row.id),rules.flatMap(rule=>rule.slice(2)));
  assert.deepEqual(missing,rules.filter(r=>r.length===2).map(r=>r[0]));
  assert.ok(available.every(row=>row.name===items.get(row.id).name && items.get(row.id).icon));
});

test('仪式圈按模式保存阈值和总件数，零阈值有效，切档不带入临时方案', async t => {
  const createRitualUI = await ritualFixture(t);
  const { createLibraryFilterStore } = require('../renderer/common/library-filters');
  const patches = [];
  const forMode = createLibraryFilterStore({pvps:{ritualThreshold:350001, ritualLimit:2}},
    async patch => patches.push(patch.libraryFilters));
  let mode = 'regular';
  const host = new Element();
  const render = () => ui.draw({ items:[], mode, modeLabel:mode, ...forMode(mode),
    matches:()=>true, iconUrl:()=>'' });
  const ui = createRitualUI({}, host, render);
  ui.observe({ritualPresets:[{id:'demo', name:'临时查看', threshold:120000, limit:1,
    items:[{itemId:'example', count:1}]}]});
  const head = () => host.lastElementChild.children[0].children;
  const range = () => head().find(el => el.type === 'range');
  const radio = count => head().find(el => el.className === 'ritual-limit').children[count].children[0];
  render();
  range().value = 0;
  range().events.change();
  radio(3).events.change();
  const preset = host.lastElementChild.lastElementChild.children.find(el => el.className === 'ritual-preset-row');
  preset.children[0].events.click();
  assert.equal(range().value, 120000);
  mode = 'pvps'; render();
  assert.equal(range().value, 350001);
  assert.equal(radio(2).checked, true);
  mode = 'regular'; render();
  assert.equal(range().value, 0);
  assert.equal(radio(3).checked, true);
  assert.deepEqual(patches, [{regular:{ritualThreshold:0}}, {regular:{ritualLimit:3}}]);
});

test('仪式圈同种物品占满五格时横排，逐格保留单价、复制、详情与临时排除', async t => {
  let copied, opened;
  const createRitualUI = await ritualFixture(t, async name => { copied = name; });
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
