'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../renderer/library.js'), 'utf8');
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

function setup() {
  const state = {
    data: { economy: {}, market: {} }, loading: {}, loadErr: {}, mode: 'pve', q: '',
    pages: {}, sorts: {}, filters: {}, sel: {}, playerContexts: new Map(),
  };
  const details = [], requests = [], sorts = [];
  const tools = { addEventListener(name, handler) { this[name] = handler; } };
  const host = {
    writes: 0, set innerHTML(html) {
      this.writes++;
      this.replaceChildren({ html, querySelector: () => null, addEventListener(name, handler) { this[name] = handler; } });
    },
    replaceChildren(...nodes) { this.childNodes = nodes; this.firstChild = nodes[0]; },
    querySelectorAll: () => [],
    querySelector(selector) {
      if (selector === '.list-tools') return tools;
      if (selector === '.lib-table') return this.firstChild;
      if (selector.startsWith('tr[data-idx=')) return { classList: { add: () => { this.highlight = selector; } } };
    },
  };
  const ctx = {
    state, $: () => host, PAGE_SIZE: 100, num: String, sortRows: rows => rows, tableHtml() {}, pagerHtml() {},
    categoryDepthHtml:()=>'', tableDepth:()=>0, tableFolds:new Map(),
    onSortClick: (...args) => sorts.push(args), isEditableKeyEvent: e => e.editable, LIBRARY_PLACEHOLDER: 'fallback',
    hideDetail() {}, showItemDetail: id => details.push(id), showAmmoDetail() {}, showGearDetail() {}, showKeyDetail() {},
    DUMPS: { economy:{file:'economy'}, market: { file: 'market' }, quests: { file: 'quests' } }, render() {}, pendingGoto: null,
    loadContainerLayouts:async()=>({}), completeEquipment() {},
    SunMapStoryItems:{ loadStoryItems:async()=>new Map() }, SunMapAmmoPacks:{applyAmmoPackBases() {}}, paintDataTime() {},
    noFleaCache: { src: state.data.economy },
    fetch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  };
  const { renderList, restoreList, ensureDump, invalidatePriceDumps, indexEconomy } = vm.runInNewContext(
    section('const OFFER_TABS =', 'let mountedPlayerEditor') +
    section('function fallbackImage(', 'function statGrid(') +
    section('const listPages =', 'function renderTab(') +
    section('async function ensureDump(', 'function itemById(') +
    '({renderList, restoreList, ensureDump, invalidatePriceDumps, indexEconomy})', ctx);
  function draw(tabId, onSelect) {
    renderList({ tabId, rows: [{ key: 'a' }, { key: 'b' }], keyOf: row => row.key,
      defaultSort: { key: 'name', dir: 'asc' }, onSelect });
    return host.firstChild;
  }
  function refresh(tab) {
    ctx.refreshListPage = () => { host.patches = (host.patches || 0) + 1; };
    vm.runInNewContext('refreshingPrices = true', ctx);
    draw(tab);
  }
  return { ctx, state, host, tools, details, requests, sorts, draw, refresh, restoreList, ensureDump, invalidatePriceDumps, indexEconomy };
}

test('制作收藏、收集未完成切换沿用现有表格和工具栏', () => {
  for (const tab of ['craft','collect']) {
    const { draw, refresh, tools, host, state } = setup();
    const first = draw(tab);
    if (tab === 'collect') tools.change({target:{matches:sel=>sel.includes('#collect-unfinished')}});
    else state.favoriteCraftsOnly = true;
    refresh(tab);
    assert.equal(host.firstChild, first);
    assert.equal(host.writes, 1);
    assert.equal(host.patches, 1);
  }
});

test('整表委托保留缓存行的选中、排序和图标回退，行内控件不误选', () => {
  const { draw, sorts, restoreList } = setup();
  const selected = [];
  const table = draw('items', row => selected.push(row.key));
  draw('craft');
  const img = { tagName: 'IMG', dataset: {}, getAttribute: () => 'bad' };
  table.error({ target: img });
  assert.equal(img.src, 'fallback');
  assert.ok(restoreList('items'));
  const header = { dataset: { sort: 'name', dir: 'asc' } };
  table.click({ target: { closest: sel => sel === 'th[data-sort]' && header } });
  assert.deepEqual(sorts, [['items', 'name', 'asc']]);
  const row = { dataset: { idx: '1' }, classList: { add() {} } };
  const target = { closest: sel => sel === 'tbody tr[data-idx]' && row };
  const control = { closest: sel => sel.includes('button') || target.closest(sel) };
  table.click({ target: control });
  table.click({ target: { closest:sel => sel.includes('[data-item-copy]') || target.closest(sel) } });
  table.keydown({ target: control, key: 'Enter' });
  table.keydown({ target, key: ' ', editable: true });
  assert.deepEqual(selected, []);
  table.click({ target });
  let prevented = false;
  table.keydown({ target, key: 'Enter', type: 'keydown', preventDefault() { prevented = true; } });
  assert.deepEqual(selected, ['b', 'b']);
  assert.equal(prevented, true);
});

test('同 ID 同报价才共享行情对象，保留缺失及不同报价，刷新释放旧快照', () => {
  const { ctx, indexEconomy, invalidatePriceDumps } = setup();
  const item = { id: 'id', weight:0.001, p: { regular: { last: 10 }, pve: { sell: [{ p: 20 }] } } };
  const other = structuredClone(item);
  other.p.pve.sell[0].p++;
  const dump = { items: [item], gear: [structuredClone(item)], ammo: [other], keys: [{ id: 'id' }] };
  const byId = indexEconomy(dump);
  assert.equal(byId.get(item.id), item);
  assert.equal(dump.gear[0].p, item.p);
  assert.notEqual(other.p, item.p);
  assert.equal(other.p.pve.sell[0].p, 21);
  assert.equal(dump.keys[0].p, undefined);
  assert.equal(dump.keys[0].weight, item.weight);
  invalidatePriceDumps();
  assert.equal(ctx.noFleaCache, null);
});

test('资料库为旧防具、钥匙和弹药补齐重量，与总表按物品 ID 一致', () => {
  const { indexEconomy } = setup();
  const { items, gear, keys, ammo } = require('../data/economy-dump.json');
  const copy = list => list.map(({id}) => ({id}));
  const dump = {items, gear:copy(gear), keys:copy(keys), ammo:copy(ammo)};
  const byId = indexEconomy(dump);
  for (const row of [...dump.gear,...dump.keys,...dump.ammo]) {
    assert.ok(Number.isFinite(row.weight),row.id);
    assert.equal(row.weight,byId.get(row.id).weight);
  }
});

test('来源只依赖经济快照，资料库任务索引保留双语名称和 Wiki 链接', async () => {
  const tabs = vm.runInNewContext(section('const TABS =', 'const DUMPS =') + 'TABS');
  assert.deepEqual([...tabs.find(t => t.id === 'source').dumps], ['economy']);
  const { requests, ensureDump } = setup();
  const expected = { id: 'q', name: '任务', nameEn: 'Quest', wiki: 'entry' };
  const pending = ensureDump('quests');
  await Promise.resolve();
  const prestige = { id: 'p', nameEn: 'New Beginning', prestigeStage: 5 };
  const event = { id: 'e'.repeat(24), wikiBrief: { provisional: true, original: 'Event', checklist: [{}] } };
  requests[0].resolve({ ok: true, json: async () => ({ tasks: [{ ...expected, objectives: [{}] }, prestige, event] }) });
  const index = await pending;
  assert.deepEqual({ ...index.get('q') }, expected);
  const { taskWikiOptions, wikiLinks } = await import('../renderer/common/wiki-links.js');
  assert.match(wikiLinks(taskWikiOptions(index.get('p')))[1].url, /New_Beginning_\(Prestige_5\)$/);
  const [zh, en] = wikiLinks(taskWikiOptions(index.get(event.id)));
  assert.equal(zh.fallback, true);
  assert.match(en.url, /\/wiki\/Event$/);
  assert.equal(index.get(event.id).wikiBrief.checklist, undefined);
});

test('资料库返回同一页复用列表，按当前跳转目标重画详情，控件改过即失效', () => {
  const { state, host, tools, details, draw, restoreList } = setup();
  const first = draw('items');
  draw('ammo');
  state.sel.items = 'b';
  assert.equal(restoreList('items'), true);
  assert.equal(host.firstChild, first);
  assert.equal(host.writes, 2);
  assert.equal(host.highlight, 'tr[data-idx="1"]');
  state.sel.items = 'off-page';
  restoreList('items');
  assert.deepEqual(details, ['b', 'off-page']);
  tools.change();
  assert.equal(restoreList('ammo'), false);
  draw('collect');
  assert.equal(restoreList('collect'), false);
});

test('行情列表跟随查询、排序、页码、模式、筛选、钥匙地图、配方、进度和报价快照', () => {
  const { state, draw, restoreList, invalidatePriceDumps } = setup();
  function check(tab, change) {
    draw(tab);
    assert.equal(restoreList(tab), true);
    change();
    assert.equal(restoreList(tab), false, String(change));
  }
  check('ammo', () => state.q = 'BP');
  check('ammo', () => state.filters.caliber = '9mm');
  check('gear', () => state.sorts.gear.dir = 'desc');
  check('gear', () => state.pages.gear++);
  check('items', () => state.mode = 'regular');
  check('items', () => state.playerContexts.set('regular', { playerStatus: { traders: { jaeger: { level: 2 } } } }));
  check('items', () => state.data.economy = {});
  check('keys', () => state.keyMaps = {});
  check('craft', () => state.data.market = {});
  check('craft', () => state.recipeAccess = 'ready');
  check('barter', () => state.recipeAccess = 'reachable');
  check('craft', () => state.data.cashUnlocks = {});
  check('barter', () => state.playerContexts.set('regular', { recipeStock:{ part:{ total:2 } } }));
  check('barter', () => state.playerContexts.set('regular', {}));
  check('resale', () => state.onlyUnlocked = true);
  check('resale', () => state.data.cashUnlocks = {});
  check('resale', () => state.filters.resaleLevel = '3');
  check('resale', () => state.filters.resaleTraders = ['merchant']);
  check('resale', () => state.filters.resaleKind = 'barter');
  check('resale', () => state.filters.resaleHideDirect = true);
  check('resale', () => state.filters.resalePriced = true);
  check('items', invalidatePriceDumps);
});

test('仓库变更刷新当前配方页，切换模式和切回原页均不能复用旧库存', () => {
  const { ctx, state, draw, restoreList } = setup();
  const rendered = [];
  ctx.render = async () => rendered.push(state.tab);
  const invalidate = vm.runInNewContext(
    section('let mountedPlayerEditor =', 'let filtersForMode') +
    section('function invalidateCollection(', 'function collectionTools(') +
    'invalidateCollection', ctx);
  for (const [mode,tab] of [['pve','craft'], ['regular','barter']]) {
    state.tab = tab;
    state.mode = mode;
    state.playerContexts.set(mode,{ recipeStock:{ part:{total:2} } });
    draw(tab);
    assert.equal(restoreList(tab),true);
    invalidate();
    assert.equal(state.collectionDirty,true);
    assert.equal(state.playerContexts.size,0);
    assert.equal(restoreList(tab),false);
    state.playerContexts.set(mode,{ recipeStock:{ part:{total:0} } });
    assert.equal(restoreList(tab),false);
  }
  assert.deepEqual(rendered,['craft','barter']);
});

test('自动刷新只在最新快照到达后更新当前页，等待和失败时沿用上轮报价', async () => {
  const { ctx, state, requests, ensureDump, invalidatePriceDumps } = setup();
  state.tab = 'items';
  state.data.economy = state.data.market = null;
  const reply = amount => ({ok:true, json:async()=>({items:[{id:'item', amount}]})});
  const initial = ensureDump('economy');
  await Promise.resolve();
  requests[0].resolve(reply(1));
  await initial;
  const previous = state.data.economy;
  const renders = [];
  const ritualPrices = [];
  ctx.ritualUI = { pricesChanged: () => ritualPrices.push(state.data.economy.items[0].amount) };
  ctx.render = patch=>renders.push(patch);
  const stale = invalidatePriceDumps();
  const latest = invalidatePriceDumps();
  await Promise.resolve();
  assert.equal(await ensureDump('economy'), previous);
  assert.deepEqual(renders, []);
  requests[2].resolve(reply(2));
  await latest;
  requests[1].resolve(reply(3));
  await stale;
  assert.deepEqual(renders, [true]);
  assert.deepEqual(ritualPrices, [2], '旧快照不能再通知仪式圈');
  assert.equal(state.data.economy.items[0].amount, 2);
  const retry = invalidatePriceDumps();
  await Promise.resolve();
  requests[3].reject(new Error('离线'));
  await retry;
  assert.equal(state.data.economy.items[0].amount, 2);
  assert.equal(state.loadErr.economy, null);
});

test('重读行情时旧请求迟到或报错，不能覆盖新结果、清掉新请求或触发重复读取', async () => {
  const { state, requests, ensureDump, invalidatePriceDumps } = setup();
  invalidatePriceDumps();
  const first = ensureDump('market');
  await Promise.resolve();
  invalidatePriceDumps();
  const second = ensureDump('market');
  await Promise.resolve();
  invalidatePriceDumps();
  const latest = ensureDump('market');
  await Promise.resolve();
  requests[1].reject(new Error('旧报价失败'));
  await second;
  const shared = ensureDump('market');
  requests[2].resolve({ ok: true, json: async () => '新报价' });
  await latest;
  assert.equal(requests.length, 3);
  assert.equal(await shared, '新报价');
  requests[0].resolve({ ok: true, json: async () => '旧报价' });
  await first;
  assert.equal(state.data.market, '新报价');
  assert.equal(state.loadErr.market, null);
});
