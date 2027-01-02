'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const lib = fs.readFileSync(require.resolve('../renderer/library.js'), 'utf8');
const section = (a, b) => lib.slice(lib.indexOf(a), lib.indexOf(b, lib.indexOf(a)));
const format = section('function escapeHtml(', 'function offersCell(') + section('function countText(', 'function pctInt(');
const helpers = import('../renderer/common/library-collection.js');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
const sample = { id: 'part', name: '材料<一>', minFlea: 25, p: { regular: { last: 20, offers: 1 } } };

for (const tab of ['craft','barter']) {
  test(tab+' 合并表头与排序栏共用指标。切换升降序回到第一页，缺值始终沉底', () => {
    const state = { tab, sorts:{}, pages:{} };
    const ctx = vm.createContext({ state, document:{}, render:async()=>{}, recipeCondition(){}, recipeBudget(){} });
    vm.runInContext(format+section('const ZH_COLLATOR =','function pagerHtml(')+
      section('function setListSort(', 'const listPages =')+section('function recipeColumns(', 'function renderCraft('),ctx);
    const craft = tab==='craft';
    const columns = ctx.recipeColumns(craft);
    const keys = ['unlock',craft?'stationLevel':'level',...(craft?['hours']:[]),'reward','rewardCount',
      'profit','missingCount','buyCost','cost','value',...(craft?['perHour']:[])];
    const metrics = columns.flatMap(c=>c.sorts||[]);
    assert.deepEqual(Array.from(metrics,m=>m.key),keys);
    const row = (v,name) => ({station:craft?name:null,trader:craft?null:name,stationLevel:v,level:v,hours:v,
      rewards:[{name,count:v},{name:'额外产物',count:10-v}],profit:v,missingCount:v,buyCost:v,cost:v,value:v,perHour:v,complete:true});
    const a = row(1,'A'), b = row(2,'B'), unknown = {rewards:[],complete:false,cost:0,value:0};
    for (const metric of metrics) {
      const { key, sortDir='desc' } = metric;
      state.pages[tab] = 3;
      ctx.setListSort(tab,key,sortDir);
      for (const dir of [sortDir,sortDir==='asc'?'desc':'asc']) {
        assert.equal(state.sorts[tab].dir,dir);
        assert.equal(state.pages[tab],1);
        const html = ctx.tableHtml({tabId:tab,columns},[]);
        const tools = ctx.sortPicker(columns,state.sorts[tab]);
        const option = 'value="'+key+'" data-dir="'+sortDir+'" selected';
        assert.ok(html.includes(option) && tools.includes(option));
        assert.equal(html.match(/aria-sort=/g)?.length,1);
        assert.ok(html.includes('aria-sort="'+(dir==='asc'?'ascending':'descending')+'"'));
        const sorted = ctx.sortRows([b,unknown,a],state.sorts[tab],columns);
        assert.deepEqual(sorted,dir==='asc'?[a,b,unknown]:[b,a,unknown],key);
        state.pages[tab] = 2;
        ctx.onSortClick(tab,key,sortDir);
      }
    }
    const plain = ctx.tableHtml({tabId:tab,columns:[{key:'name',label:'名称',sortDir:'asc'}]},[]);
    assert.match(plain,/data-sort="name" data-dir="asc"/);
    assert.doesNotMatch(plain,/sort-picker/);
  });
}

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
  test(key + ' 产物和材料均可打开、复制，备料筛选考虑库存、工具、购买及配方解锁', async () => {
    const items = { part: sample, tool: { ...sample, id: 'tool', minFlea: 30 },
      product: { ...sample, id: 'product', types: ['noFlea'] } };
    const recipe = { id: 'r', level: 1, taskUnlock: null, targetSellerPrice: 999999,
      ...(key === 'crafts' ? {stationId: 's', duration: 3600} : {traderId: 't'}), require: [
      { item: 'part', count: 2 }, { item: 'tool', count: 1, tool: true }], reward: [{ item: 'product', count: 1 }] };
    const state = { data: { market: { [key]: [recipe] } }, filters: {}, mode: 'regular',
      recipeAccess: 'all', offerContext: { recipeStock:{}, hideoutLevels:{s:1},
        playerStatus: { pmcLevel: 25, traders:{t:{level:1}} } } };
    let result;
    const ctx = vm.createContext({ state, ...await helpers, ...await import('../renderer/common/flea-search.js'),
      ...await import('../renderer/common/recipe-access.js'), ...await import('../renderer/common/offer-unlocks.js'),
      queryTokens: () => null,
      itemById: id => items[id], itemIconHtml: () => '', priceById: () => 20, selectHtml: () => '',
      traderName: String, stationLabel: String, offerTools: () => '', UNLOCK_COLUMN: {},
      hideDetail() {}, renderList: cfg => { result = cfg; } });
    vm.runInContext(section('function recipeMode(', '// 搜索一律走') + format + section('function pmcLabel(', '/* ---------- 7.8') + method + '()', ctx);
    assert.equal(result.rows[0].cost, 40);
    assert.equal(result.rows[0].seller, undefined, '制作交换表不可沿用抓取时的固定收购价');
    assert.match(result.tools, /data-value="all" aria-pressed="true"/);
    assert.match(result.tools, /data-value="ready"/);
    assert.match(result.tools, /data-value="reachable"/);
    assert.match(result.tools, /data-act="recipe-sort"/);
    assert.equal(result.rows[0].missingCount, 2);
    assert.equal(result.rows[0].buyCost, null);
    const cell = key => result.columns.find(c => c.key === key).cell(result.rows[0]);
    for (const [column, count] of [['reward', 1], ['mats', 2]]) {
      assert.equal(cell(column).match(/data-act="item-detail"/g).length, count);
      assert.equal(cell(column).match(/data-act="copy-name"/g).length, count);
      assert.match(cell(column), /材料&lt;一&gt;/);
    }
    assert.match(cell('reward'), /data-act="item-detail" data-id="product"/);
    assert.match(cell('mats'), /data-act="item-detail" data-id="part"/);
    assert.match(cell('mats'), /data-act="item-detail" data-id="tool"/);
    assert.match(cell('mats'), /库存未录，按 0 估算/);
    assert.match(cell('mats'), /工具，不消耗/);
    assert.match(cell('mats'), /跳蚤需 PMC Lv 30/);
    state.recipeAccess = 'reachable';
    ctx[method]();
    assert.equal(result.rows.length, 0);
    assert.match(result.tools, /data-act="only-unlocked" checked disabled/);
    state.offerContext.playerStatus.pmcLevel = 30;
    ctx[method]();
    assert.equal(result.rows.length, 1, '产物禁售不妨碍购齐材料');
    assert.equal(result.rows[0].buyCost, 60, '补购包含工具，消耗成本不含工具');
    assert.match(cell('profit'), /补购 40.*另购工具 20/);
    assert.match(cell('mats'), /class="recipe-tool"[^>]+不计入材料成本/);
    assert.match(cell('mats'), /data-item-copy="材料&lt;一&gt;"/);
    items.tool.types = ['noFlea'];
    ctx[method]();
    assert.equal(result.rows.length, 0, '真正禁售的工具不能拿历史报价补购');
    state.offerContext.recipeStock = {tool:{total:1}};
    ctx[method]();
    assert.equal(result.rows[0].buyCost, 40);
    assert.match(cell('mats'), /✓ 齐备/);
    state.recipeAccess = 'ready';
    ctx[method]();
    assert.equal(result.rows.length, 0);
    state.offerContext.recipeStock.part = {total:2};
    ctx[method]();
    assert.equal(result.rows[0].ready, true);
    assert.match(cell('profit'), /库存齐备/);
    recipe.taskUnlock = 'not-finished';
    ctx[method]();
    assert.equal(result.rows.length, 0, '库存齐备但未完成前置任务不能开工');
    recipe.taskUnlock = null;
    state.recipeAccess = 'reachable';
    state.offerContext.recipeStock = {tool:{total:1}};
    state.mode = 'pve';
    ctx[method]();
    assert.equal(result.rows.length, 0);
    state.recipeAccess = 'all';
    state.offerContext.recipeStock = null;
    ctx[method]();
    assert.match(cell('profit'), /库存未知/);
    assert.match(cell('mats'), /库存读取失败/);
    if (key === 'barters') {
      assert.doesNotMatch(result.tools + cell('unlock'), /favorite-craft/);
      return;
    }
    assert.match(cell('unlock'), /data-act="favorite-craft"[^>]+aria-pressed="false"/);
    const { createLibraryFilterStore } = require('../renderer/common/library-filters');
    const writes = [];
    const store = createLibraryFilterStore({}, patch => writes.push(patch));
    state.tab = 'craft';
    ctx.SunMapCraftFavorites = require('../renderer/common/craft-favorites');
    ctx.currentFilters = () => store(state.mode);
    ctx.renderKeepCollectionScroll = () => {
      Object.assign(state, ctx.currentFilters().filters);
      ctx.renderCraft();
    };
    const target = { mode:'pve', index:'0', id:recipe.id };
    ctx.toggleFavoriteCraft({ ...target, mode:'regular' });
    ctx.toggleFavoriteCraft({ ...target, id:'stale' });
    assert.equal(writes.length, 0);
    ctx.toggleFavoriteCraft(target);
    assert.equal(writes[0].libraryFilters.pve.favoriteCrafts.length, 1);
    assert.match(cell('unlock'), /data-act="favorite-craft"[^>]+aria-pressed="true"/);
    state.data.market.crafts.push({ ...recipe, id:'other', require:[] });
    state.favoriteCraftsOnly = true;
    ctx.renderCraft();
    assert.match(result.tools, /data-act="favorite-crafts-only" aria-pressed="true"/);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].recipeId, recipe.id);
    ctx.toggleFavoriteCraft(target);
    assert.equal(result.rows.length, 0);
    assert.equal(writes.at(-1).libraryFilters.pve.favoriteCrafts.length, 0);
    assert.match(result.emptyText, /取消「只看收藏」/);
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
  const ctx = { state: { collection, data:{market:{}} }, ...await helpers, ...await import('../renderer/common/hideout-goal.js'),
    stockProgress:require('../renderer/common/stock-progress'), itemIconHtml:()=>'<img>', lsGet:()=>'0', recipeMode:m=>m,christmasTreeStationId:()=>null, ...await import('../renderer/common/flea-search.js'),
    hideoutModules: () => [{ normalizedName: 'module' }], unfinishedLevels: () => [{ level: 2, requirements: [req] }],
    collectionLevels: () => ({}), hideoutName: () => '设施', hideoutIcon: () => '', hideoutModuleRemaining: () => 20,
    hideoutLevelCost: () => 20, priceById: () => 4, itemById: () => sample, showDetail: value => { html = value; } };
  vm.runInNewContext(format + section('function fleaBadge(', 'function materialTools(') +
    section('function planUpgrade(', 'function renderHideout(') + section('function copyNameButton(', 'function recipeItems(') +
    section('function acquisitionLine(', "document.addEventListener('change',e=>") + "showHideoutDetail('module')", ctx);
  assert.match(html, /2 \/ 5.*还缺 3/);
  assert.match(html, /跳蚤需 PMC Lv 25/);
  assert.match(html, /材料&lt;一&gt;/);
  assert.match(html, /data-act="copy-name"/);
  assert.match(html, /data-act="material-preview"/);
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
