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
  const details = [], requests = [];
  const tools = { addEventListener(name, handler) { this[name] = handler; } };
  const host = {
    writes: 0, set innerHTML(html) { this.writes++; this.replaceChildren({ html }); },
    replaceChildren(...nodes) { this.childNodes = nodes; this.firstChild = nodes[0]; },
    querySelectorAll: () => [],
    querySelector(selector) {
      if (selector === '.list-tools') return tools;
      if (selector.startsWith('tr[data-idx=')) return { classList: { add: () => { this.highlight = selector; } } };
    },
  };
  const ctx = {
    state, $: () => host, PAGE_SIZE: 100, num: String, sortRows: rows => rows, tableHtml() {}, pagerHtml() {}, wireImages() {},
    hideDetail() {}, showItemDetail: id => details.push(id), showAmmoDetail() {}, showGearDetail() {}, showKeyDetail() {},
    DUMPS: { market: { file: 'market' } }, render() {}, pendingGoto: null,
    fetch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  };
  const { renderList, restoreList, ensureDump, invalidatePriceDumps } = vm.runInNewContext(
    section('const OFFER_TABS =', 'let taskNamesById') +
    section('const listPages =', 'function renderTab(') +
    section('async function ensureDump(', 'function itemById(') +
    '({renderList, restoreList, ensureDump, invalidatePriceDumps})', ctx);
  function draw(tabId) {
    renderList({ tabId, rows: [{ key: 'a' }, { key: 'b' }], keyOf: row => row.key,
      defaultSort: { key: 'name', dir: 'asc' } });
    return host.firstChild;
  }
  return { state, host, tools, details, requests, draw, restoreList, ensureDump, invalidatePriceDumps };
}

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
  check('items', () => state.data.economy = {});
  check('keys', () => state.keyMaps = {});
  check('craft', () => state.data.market = {});
  check('craft', () => state.onlyFleaMaterials = true);
  check('barter', () => state.playerContexts.set('regular', {}));
  check('resale', () => state.onlyUnlocked = true);
  check('resale', () => state.data.cashUnlocks = {});
  check('items', invalidatePriceDumps);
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
