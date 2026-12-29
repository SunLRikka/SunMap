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
    const recipe = { id: 'r', traderId: 't', stationId: 's', require: [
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
  const ctx = { state: { collection }, hideoutStock, materialFleaReason,
    hideoutModules: () => [{ normalizedName: 'module' }], unfinishedLevels: () => [{ level: 2, requirements: [req] }],
    collectionLevels: () => ({}), hideoutName: () => '设施', hideoutIcon: () => '', hideoutModuleRemaining: () => 20,
    hideoutLevelCost: () => 20, priceById: () => 4, itemById: () => sample, showDetail: value => { html = value; } };
  vm.runInNewContext(format + section('function fleaBadge(', 'function materialTools(') +
    section('function showHideoutDetail(', 'function renderPlayerStatus(') + "showHideoutDetail('module')", ctx);
  assert.match(html, /2\/5 · 还差 3/);
  assert.match(html, /跳蚤需 PMC Lv 25/);
});
