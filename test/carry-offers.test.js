'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function element(tagName) {
  return {
    tagName, dataset: {}, childNodes: [], classList: { add() {}, toggle() {} },
    append(...nodes) { this.childNodes.push(...nodes); },
    prepend(...nodes) { this.childNodes.unshift(...nodes); },
    replaceChildren(...nodes) { this.childNodes = nodes; },
    setAttribute(key, value) { this[key] = value; },
    find(name) { return this.childNodes.find(n => n.className === 'supply-' + name); },
  };
}

async function offers(t, sources) {
  const { renderCarryOffers } = await import('../renderer/common/carry-offers.js');
  global.document = { createElement: element };
  t.after(() => { delete global.document; });
  const report = element('div'), opened = [];
  const render = () => renderCarryOffers(report, [{ blocked: true, sources }], 1,
    { task: id => opened.push(id), item: id => opened.push(id) },
    (textContent, title, onclick) => Object.assign(element('button'), { textContent, title, onclick }));
  render();
  return { report, opened, render };
}

test('本图要带的兑换和制作逐条收起，直购仍可见，解锁任务和材料可分别跳转', async t => {
  const material = { id:'a', name:'LCD', count:2, available:0, lacking:2 };
  const { report, opened, render } = await offers(t, [
    { kind:'buy', name:'枪匠', price:2500 },
    { kind:'barter', name:'枪匠', level:4, known:true, ready:false, reward:2,
      tasks:[{ id:'unlock', name:'枪匠大师' }], cost:15000,
      materials:[material, { ...material, id:'b', source:{ name:'跳蚤', price:7500 } }] },
    { kind:'craft', name:'工作台', materials:[{ ...material, lacking:0, available:2 }] },
  ]);
  const [market, buy, barter, craft] = report.childNodes;
  assert.equal(market.className, 'supply-market');
  assert.match(market.innerHTML, /profile-icons\/flea\.webp/);
  assert.equal(buy.tagName, 'div');
  assert.equal(buy.find('cost').textContent, '单价 2,500 ₽');
  for (const card of [barter, craft]) {
    assert.equal(card.tagName, 'details');
    assert.equal(card.childNodes[0].tagName, 'summary');
    assert.ok(!card.open && !card.name);
    assert.ok(card.find('materials'));
    assert.ok(!card.find('summary').find('materials'));
  }
  const head = barter.find('summary').find('head');
  assert.equal(head.find('kind').textContent, '兑换 ×2');
  assert.equal(head.find('status').dataset.status, 'locked');
  assert.equal(barter.find('summary').find('brief').textContent, '2 种材料 · 缺 2 种 · 已知补购约 15,000 ₽');
  assert.equal(craft.find('summary').find('head').find('kind').textContent, '制作');
  assert.equal(craft.find('summary').find('brief').textContent, '1 种材料已齐');
  barter.open = true;
  barter.find('task').onclick();
  barter.find('materials').childNodes[0].childNodes[0].onclick();
  assert.deepEqual(opened, ['unlock','a']);
  render();
  assert.ok(!report.childNodes[2].open);
});

test('收起时区分全额补购、仍需收集和比例待核对，不把未知成本写成免费', async t => {
  const material = { name:'电线', count:2, lacking:1, available:1 };
  const { report } = await offers(t, [
    { kind:'barter', materials:[{ ...material, source:{ name:'跳蚤', price:1200 } }], cost:1200 },
    { kind:'barter', materials:[material], cost:0 },
    { kind:'barter', unknownBatch:true },
  ]);
  assert.deepEqual(report.childNodes.slice(1).map(card => card.find('summary').find('brief').textContent),
    ['1 种材料 · 缺 1 种 · 补购约 1,200 ₽', '1 种材料 · 缺 1 种 · 需收集', '兑换比例待核对']);
});

async function librarySupply(t, fetch) {
  const library = fs.readFileSync(path.join(__dirname, '../renderer/library.js'), 'utf8');
  const { renderCarryOffers } = await import('../renderer/common/carry-offers.js');
  const document = global.document = { createElement: element };
  t.after(() => { delete global.document; });
  const report = element('div'), opened = [], lookups = [];
  const panel = { dataset:{}, isConnected: true, open: false, querySelector: () => report,
    addEventListener(type, fn) { this[type] = fn; } };
  const state = { mode: 'pve', filters: { category: 'food' },
    playerContexts: new Map([['pve', { playerStatus: { pmcLevel: 10 } }]]) };
  const api = {
    carrySupply(mode, ids) { lookups.push([mode, ...ids]); return fetch(); },
    keyFlea: () => ({ target: { protect: true, buy: 15 } }),
    openLibraryMapDetail: async ({ kind, id }) => { opened.push([kind, id]); return true; },
  };
  const cards = library.slice(library.indexOf('function recipeItems('), library.indexOf('function recipeSummary('));
  const bind = vm.runInNewContext(cards + library.slice(library.indexOf('function uniqueItemOffers('),
    library.indexOf('function showItemDetail(')) + 'bindItemSupply', {
      api, state, document, renderCarryOffers, traderPortraitUrl:slug=>`app://data/trader-portraits/${slug}.webp`, refreshingPrices:false, recipeMode:mode=>mode, $:()=>null, ensureDump:async()=>({}), mountLootSources:async()=>false, itemById: id => ({ id }),
      escapeHtml:String, countText:String, itemIconHtml:() => '<img>', copyNameButton:() => '<button>复制</button>',
      traderName:id => id, rub:n => n+' ₽',
    });
  bind(panel, 'target', 'pve');
  return { panel, report, state, opened, lookups };
}

test('资料库展开后复用获取渠道，去除重复配方，保留不同前置和批次，可跳转材料与任务', async t => {
  const materials = [
    { id:'wire', name:'电线', count:1, available:2, lacking:0 },
    { id:'bulb', name:'灯泡', count:3, available:1, lacking:2, source:{kind:'buy', traderId:'商人', price:1200} },
  ];
  const one = { kind:'barter', name:'商人', slug:'mechanic', level:2, tasks:[{ id:'task', name:'前置' }], materials };
  const sources = [one, { ...one, materials: materials.slice().reverse() }, { ...one, level:3 },
    { ...one, reward:2 }, { ...one, tasks:[] }, { ...one, name:'其他商人' }];
  const { panel, report, state, opened, lookups } = await librarySupply(t, () => ({
    target: { sources, total:3, reserved:3, available:0 },
  }));
  await panel.toggle();
  assert.equal(lookups.length, 0);
  panel.open = true;
  await panel.toggle();
  await panel.toggle();
  assert.deepEqual(lookups, [['pve', 'target']]);
  const [market, ...recipes] = report.childNodes;
  assert.equal(report.find('stock'), undefined, '查询获取渠道不显示携带预留');
  assert.equal(market.find('status').dataset.status, 'locked');
  assert.equal(recipes.length, 5);
  assert.ok(recipes.every(row => row.tagName === 'details' && !row.open));
  recipes[0].find('task').onclick();
  assert.deepEqual(opened, [['task', 'task']]);
  const cards = recipes[0].find('materials').innerHTML;
  assert.match(cards, /recipe-item recipe-mat stock.*data-act="item-detail" data-id="wire".*<img>.*电线.*2 \/ 1.*齐备.*复制/);
  assert.match(cards, /recipe-item recipe-mat trader.*data-id="bulb".*1200 ₽.*1 \/ 3.*缺 2 · 商人直购/);
  assert.equal(state.filters.category, 'food', '材料跳转交给 onGoto 临时放开筛选，保留原分类');
  assert.equal(sources.length, 6);
});

test('快速选行和切换模式丢弃旧渠道，查询失败可重新展开', async t => {
  let reply;
  const { panel, state, report } = await librarySupply(t, () => new Promise(resolve => { reply = resolve; }));
  panel.open = true;
  const miss = panel.toggle();
  reply({});
  await miss;
  assert.match(report.textContent, /重试/);
  const stale = panel.toggle();
  state.mode = 'regular';
  reply({ target: { sources: [] } });
  await stale;
  assert.equal(report.childNodes.length, 0);
  state.mode = 'pve';
  const next = await librarySupply(t, () => new Promise(resolve => { reply = resolve; }));
  next.panel.open = true;
  const changed = next.panel.toggle();
  next.panel.isConnected = false;
  reply({ target: { sources: [] } });
  await changed;
  assert.equal(next.report.childNodes.length, 0);
});
