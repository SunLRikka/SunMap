'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const lib = fs.readFileSync(require.resolve('../renderer/library.js'), 'utf8');
const section = (a, b) => lib.slice(lib.indexOf(a), lib.indexOf(b, lib.indexOf(a)));
const format = section('function escapeHtml(', 'function offersCell(') + section('function countText(', 'function pctInt(');
const helpers = import('../renderer/common/library-collection.js');
const sample = { id: 'part', name: '材料<一>', minFlea: 25, p: { regular: { last: 20, offers: 1 } } };

test('跳蚤可购要求模式、解锁等级、禁售和在售状态同时满足', async () => {
  const { materialFleaReason: reason } = await helpers;
  assert.equal(reason(sample, 'regular', 25), '');
  for (const level of [null, 1, 14]) assert.match(reason({ ...sample, minFlea: 0 }, 'regular', level), /Lv 15/);
  assert.equal(reason({ ...sample, minFlea: 0 }, 'regular', 15), '');
  assert.equal(reason({ ...sample, types: ['ammo', 'noFlea'] }, 'regular', 25), '');
  assert.match(reason(sample, 'regular', null), /25/);
  assert.match(reason(sample, 'regular', 24), /25/);
  assert.match(reason(sample, 'pve', 50), /暂无/);
  assert.match(reason({ ...sample, types: ['noFlea'] }, 'regular', 50), /禁售/);
  assert.ok(reason({ ...sample, minFlea: null }, 'regular', 50));
  assert.ok(reason({ ...sample, p: { regular: { offers: 0, last: 30 } } }, 'regular', 50));
  assert.ok(reason(null, 'regular', 50));
});

for (const [method, key] of [['renderCraft', 'crafts'], ['renderBarter', 'barters']]) {
  test(key + ' 产物和所有材料均可打开、复制，过滤只检查材料并包含工具', async () => {
    const items = { part: sample, tool: { ...sample, id: 'tool', minFlea: 30 },
      product: { ...sample, id: 'product', types: ['noFlea'] } };
    const recipe = { id: 'r', traderId: 't', stationId: 's', targetSellerPrice: 999999, require: [
      { item: 'part', count: 2 }, { item: 'tool', count: 1, tool: true }], reward: [{ item: 'product', count: 1 }] };
    const state = { data: { market: { [key]: [recipe] } }, filters: {}, mode: 'regular',
      offerContext: { playerStatus: { pmcLevel: 25 } } };
    let result;
    const ctx = vm.createContext({ state, ...await helpers, ...await import('../renderer/common/flea-search.js'),
      queryTokens: () => null, offerMissingUnlocks: () => [],
      itemById: id => items[id], itemIconHtml: () => '', priceById: () => 20, selectHtml: () => '',
      traderName: String, stationLabel: String, offerTools: () => '', UNLOCK_COLUMN: {},
      hideDetail() {}, renderList: cfg => { result = cfg; } });
    vm.runInContext(section('function recipeMode(', '// 搜索一律走') + format + section('function pmcLabel(', '/* ---------- 7.8') + method + '()', ctx);
    assert.equal(result.rows[0].cost, 40);
    assert.equal(result.rows[0].seller, undefined, '制作交换表不可沿用抓取时的固定收购价');
    assert.match(result.tools, /only-flea-materials/);
    const cell = key => result.columns.find(c => c.key === key).cell(result.rows[0]);
    for (const [column, count] of [['reward', 1], ['mats', 2]]) {
      assert.equal(cell(column).match(/data-act="item-detail"/g).length, count);
      assert.equal(cell(column).match(/data-act="copy-name"/g).length, count);
      assert.match(cell(column), /材料&lt;一&gt;/);
    }
    assert.match(cell('mats'), /跳蚤需 PMC Lv 30/);
    state.onlyFleaMaterials = true;
    ctx[method]();
    assert.equal(result.rows.length, 0);
    state.offerContext.playerStatus.pmcLevel = 30;
    ctx[method]();
    assert.equal(result.rows.length, 1);
    state.mode = 'pve';
    ctx[method]();
    assert.equal(result.rows.length, 0);
  });
}

test('藏身处按当前模式及 FIR 口径计算库存，余额单列，详情同时显示等级与差额', async () => {
  const { hideoutStock, RUB_ID, materialFleaReason } = await helpers;
  const collection = { mode: 'pve', pmcLevel: 21, inventory: { byMode: {
    regular: { part: { total: 10 } }, pve: { part: { total: 2, fir: 1 } },
  } } };
  const req = { item: 'part', count: 5 };
  assert.equal(hideoutStock(req, collection).missing, 3);
  assert.equal(hideoutStock({ ...req, foundInRaid: true }, collection).missing, 4);
  assert.equal(hideoutStock({ ...req, count: 1 }, collection).missing, 0);
  assert.equal(hideoutStock({ ...req, item: 'unknown' }, collection).missing, 5);
  assert.equal(hideoutStock({ ...req, item: RUB_ID }, collection).held, null);
  collection.stashBalances = { rub: 3 };
  assert.equal(hideoutStock({ ...req, item: RUB_ID }, collection).missing, 2);
  let html;
  const ctx = { state: { collection }, ...await helpers, ...await import('../renderer/common/flea-search.js'),
    hideoutModules: () => [{ normalizedName: 'module' }], unfinishedLevels: () => [{ level: 2, requirements: [req] }],
    collectionLevels: () => ({}), hideoutName: () => '设施', hideoutIcon: () => '', hideoutModuleRemaining: () => 20,
    hideoutLevelCost: () => 20, priceById: () => 4, itemById: () => sample, showDetail: value => { html = value; } };
  vm.runInNewContext(format + section('function fleaBadge(', 'function materialTools(') +
    section('function planUpgrade(', 'function renderHideout(') + section('function copyNameButton(', 'function recipeItems(') +
    section('function showHideoutDetail(', 'function renderPlayerStatus(') + "showHideoutDetail('module')", ctx);
  assert.match(html, /2\/5 · 还差 3/);
  assert.match(html, /跳蚤需 PMC Lv 25/);
  assert.match(html, /材料&lt;一&gt;/);
  assert.match(html, /data-act="copy-name"/);
  assert.match(html, /data-act="item-detail"/);
});

test('单级补购只计当前模式可买的缺口，带勾材料、货币和箱内物品另核', async () => {
  const { hideoutLevelPlan, RUB_ID } = await helpers;
  const { snapshotOffer } = require('../renderer/common/flea-market');
  const scan = '2026-12-28T09:00:00Z';
  const now = '2026-12-29T09:00:00Z';
  const market = { pve: { last: 20, offers: 4, scan } };
  const items = { part: { ...sample, p: market }, fir: { ...sample, p: market },
    box: { ...sample, types: ['container'] }, locked: { ...sample, minFlea: 35, p: market } };
  const reqs = [{ item: 'part', count: 5 }, { item: 'box', count: 1 }, { item: 'fir', count: 3, fir: true },
    { item: 'locked', count: 1 }, { item: RUB_ID, count: 2000 }];
  const level = { stationLevels: [{ station: 'intel', level: 2 }], requirements: reqs };
  const mods = new Map([['intel', { normalizedName: 'intelligence-center' }]]);
  const inventory = { byMode: { pve: { part: { total: 2 }, box: { total: 1 }, fir: { total: 4, fir: 1 } } } };
  const state = { inventory, mode: 'pve', pmcLevel: 25, hideoutLevels: { pve: { 'intelligence-center': 1 } } };
  const plan = (time = now) => hideoutLevelPlan(level, state, mods, id => items[id],
    (it, mode) => snapshotOffer(it, mode, time));
  const first = plan();
  assert.equal(first.priced, 1);
  assert.equal(first.budget, 60);
  assert.equal(first.missing, 4);
  assert.equal(first.rows[2].stock.missing, 2);
  assert.equal(first.rows[4].stock.missing, null);
  assert.ok(first.checkContainer && first.blocked && first.unrecorded);
  assert.equal(first.dependencies[0].current, 1);
  assert.equal(plan('2026-12-31T09:00:00Z').priced, 0);
  state.hideoutLevels.pve['intelligence-center'] = 2;
  assert.deepEqual(plan().dependencies, []);
  state.mode = 'pvps';
  assert.equal(plan().priced, 0);
  assert.equal(plan().checkContainer, false);
  assert.equal(plan().dependencies.length, 1);
  assert.equal(plan().blocked, false, '未记录的前置和材料不能当作已确认不足');
});
