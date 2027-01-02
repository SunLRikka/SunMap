'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const src = fs.readFileSync('renderer/library.js', 'utf8');
const helpers = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const escapeHtml = vm.runInNewContext(helpers('function escapeHtml(', 'function toNum(') + 'escapeHtml');

test('物品和账本共用简短说明，展开后提供区间、用途、日期和依据，所有外部文本转义', async () => {
  const { priceReasonHtml } = await import('../renderer/common/price-reason.js');
  const render = data => priceReasonHtml(data, escapeHtml);
  assert.equal(render(null), '');
  assert.equal(render({ summary: '  ' }), '');
  const data = {
    summary: '可换 <THICC>', details: ['需要 50 & 60', '<img>'], low: 10000, mid: 15000, high: 20000,
    currency: 'RUB', date: '2026-12-30', basis: '<参考>',
  };
  const html = render(data);
  assert.match(html, /^<details class="price-reason"><summary>可换 &lt;THICC&gt;<\/summary>/);
  assert.match(html, /需求基线.*15,000 ₽.*10,000 ₽.*20,000 ₽/);
  const vendor = { sell:88000, parity:105740, difference:-26998 };
  assert.match(render({ ...data, vendor }),/商人多得 26,998 ₽.*商人回收 88,000 ₽.*105,740 ₽ 首次追平/);
  assert.match(render({ ...data, vendor:{...vendor,difference:20} }),/跳蚤多得 20 ₽/);
  assert.doesNotMatch(render({ ...data, vendor:{...vendor,sell:'<img>'} }),/price-reason-vendor|<img>/);
  assert.match(render({ ...data, caution: '仅 2 件 <参照>' }), /price-reason-caution.*仅 2 件 &lt;参照&gt;.*需求基线/);
  assert.match(html, /需要 50 &amp; 60.*&lt;img&gt;.*&lt;参考&gt;.*2026-12-30/);
  for (const partial of [{ currency: null }, { low: null }, { mid: Number.NaN }, { high: 5000 }]) {
    const text = render({ ...data, ...partial });
    assert.doesNotMatch(text, /₽|基线|NaN|null/);
    assert.match(text, /可换/);
  }
  assert.doesNotMatch(render({ summary: '只有用途' }), /details|summary/);
});

const fuel = { title:'俄商 II · 兑换金属燃料桶', input:'伏特加', output:'金属燃料桶', count:6, units:1, rest:0,
  price:39000, marketPrice:280000, vendor:{ source:'耶格直购', price:238944 }, condition:'俄商 2 级', note:'发电机燃料' };

function trialHost() {
  const field = () => ({ selectedIndex:0, value:'', validity:{badInput:false},
    get valueAsNumber() { return this.value ? Number(this.value) : NaN; },
    addEventListener(type, fn) { this[type] = fn; } });
  const fields = { price:field(), market:field(), route:field(), desc:{}, result:{} };
  const box = { querySelector:sel => fields[sel.match(/data-recipe-(\w+)/)[1]] };
  return { ...fields, querySelector:sel => sel === '.price-recipe' && box };
}

test('用途试算只出现在物品详情，保留综合报告，区间依据、用途和报价来源均转义', async () => {
  const { priceReasonHtml, bindRecipeTrial } = await import('../renderer/common/price-reason.js');
  const routes = [{...fuel, title:'<img> & 换桶', vendor:{...fuel.vendor, source:'<script>'}}, fuel];
  const report = { headline:'理论区间', budget:'价格依据', rangeNote:'<门槛>', demand:'消耗', sale:'卖出建议', routes };
  const data = { summary:'行情', report };
  assert.doesNotMatch(priceReasonHtml(data, escapeHtml), /price-recipe/);
  const html = priceReasonHtml(data, escapeHtml, true);
  assert.match(html, /理论区间.*用途试算.*<dialog.*价格依据.*&lt;门槛&gt;.*消耗.*卖出建议/);
  assert.match(html, /&lt;img&gt; &amp; 换桶/);
  assert.doesNotMatch(html, /<img>|<门槛>/);
  assert.equal(html.match(/<option /g).length, 2);
  assert.equal(html.match(/data-recipe-result/g).length, 1);
  const host = trialHost();
  bindRecipeTrial(host, routes, escapeHtml);
  assert.match(host.result.innerHTML, /&lt;script&gt;/);
  assert.doesNotMatch(host.result.innerHTML, /<script>/);
  assert.doesNotMatch(priceReasonHtml({...data, report:{...report,routes:[]}},escapeHtml,true), /price-recipe/);
});

test('伏特加 6 换 1 同时比较耶格与跳蚤，改两种单价只影响当次试算', async () => {
  const { bindRecipeTrial } = await import('../renderer/common/price-reason.js');
  const host = trialHost();
  bindRecipeTrial(host, [Object.freeze({...fuel})], escapeHtml);
  assert.match(host.desc.textContent, /伏特加 ×6 → 金属燃料桶 ×1.*俄商 2 级.*发电机燃料/);
  assert.equal(host.price.value, '39000');
  assert.equal(host.market.value, '280000');
  host.price.value = '35000';
  host.price.input();
  assert.match(host.result.innerHTML, /本批成本 210,000 ₽.*耶格直购 238,944 ₽.*39,824 ₽.*省 28,944 ₽.*跳蚤 280,000 ₽.*46,666 ₽.*省 70,000 ₽/);
  host.market.value = '180000';
  host.market.input();
  assert.match(host.result.innerHTML, /跳蚤 180,000 ₽.*30,000 ₽.*多花 30,000 ₽.*耶格直购/);
  host.market.value = '';
  host.market.input();
  assert.doesNotMatch(host.result.innerHTML, /跳蚤|NaN/);
  host.price.value = '3.5';
  host.price.input();
  assert.match(host.result.textContent, /正整数/);
  bindRecipeTrial(host, [fuel], escapeHtml);
  assert.equal(host.price.value, '39000');
  assert.equal(host.market.value, '280000');
});

test('切用途保留本品报价，重置产物报价，按整批扣除其他材料，锁定渠道仅作条件参照', async () => {
  const { bindRecipeTrial } = await import('../renderer/common/price-reason.js');
  const next = { ...fuel, output:'新产物', units:2, rest:20000, count:1, marketPrice:31000, marketLocked:true,
    vendor:null, alternative:68000, alternativeSource:'另一配方' };
  const host = trialHost();
  bindRecipeTrial(host, [fuel, next, {...fuel, locked:true}], escapeHtml);
  host.price.value = '48000';
  host.route.selectedIndex = 1;
  host.route.change();
  assert.equal(host.price.value, '48000');
  assert.equal(host.market.value, '31000');
  assert.match(host.desc.textContent, /其他材料 20,000 ₽.*新产物 ×2/);
  assert.match(host.result.innerHTML, /全服理论上限 .*42,000 ₽.*跳蚤 62,000 ₽（本人未解锁）.*42,000 ₽.*另一配方 68,000 ₽.*48,000 ₽.*持平/);
  assert.doesNotMatch(host.result.innerHTML, /耶格直购/);
  host.route.selectedIndex = 2;
  host.route.change();
  assert.match(host.desc.textContent, /本人未解锁此用途，仅供条件参照/);
  assert.doesNotMatch(host.result.innerHTML, /本人未解锁/);
});

test('同一用途全服理论上限不随渠道解锁变动，个人当前可选渠道继续按实际条件筛选', async () => {
  const { recipeValue } = require('../renderer/common/flea-market');
  const { bindRecipeTrial } = await import('../renderer/common/price-reason.js');
  for (const locked of [true, false]) {
    const route = { ...fuel, vendor:{...fuel.vendor,locked} };
    const value = recipeValue(route);
    assert.equal(value.theoreticalBest.ceiling,39824);
    assert.equal(value.best.ceiling,locked ? 46666 : 39824);
    const host = trialHost();
    bindRecipeTrial(host,[route],escapeHtml);
    assert.match(host.result.innerHTML,/data-theoretical-ceiling>39,824 ₽\/件.*耶格直购.*跳蚤/);
    assert.equal(host.result.innerHTML.includes('本人未解锁'),locked);
    host.market.value = '180000';
    host.market.input();
    assert.match(host.result.innerHTML, /data-theoretical-ceiling>30,000 ₽\/件.*跳蚤.*耶格直购/);
  }
  const allLocked = recipeValue({ ...fuel, vendor:{...fuel.vendor,locked:true}, marketLocked:true,
    alternative:150000, alternativeLocked:true });
  assert.equal(allLocked.best,undefined);
  assert.equal(allLocked.theoreticalBest.ceiling,25000);
});

test('默认收合的价格报告逐条保留配方、个人条件、任务和物品跳转，ID 可核对且外部文本转义', async () => {
  const { priceReasonHtml } = await import('../renderer/common/price-reason.js');
  const item = 'a'.repeat(24), task = 'b'.repeat(24), other = 'c'.repeat(24);
  const evidence = [
    { title:'兑换 <原料>', detail:'A & B', status:'缺 <任务>', recipeId:'配方-1', itemId:item, taskIds:[task,other,task] },
    { title:'制作', detail:'材料 ×3', status:'已解锁', recipeId:'配方-2', itemId:item, taskIds:[] },
    { title:'未知', recipeId:'<img>', itemId:'" onclick="bad', taskIds:['<script>'] },
  ];
  const report = {headline:'最低 10 ₽ · 最高 20 ₽', ritual:'价值 <参考>', evidence};
  const html = priceReasonHtml({ report },escapeHtml,true,{item:()=>'<物品>',task:()=>'任务 & 前置'});
  assert.match(html,/^<details class="price-reason"><summary>最低 10 ₽ · 最高 20 ₽<\/summary>/);
  assert.match(html,/price-ritual.*价值 &lt;参考&gt;.*兑换 &lt;原料&gt;.*A &amp; B.*缺 &lt;任务&gt;/);
  assert.equal(html.match(/<li>/g).length,3);
  assert.equal(html.match(/<details class="price-evidence-ids">/g).length,3);
  assert.equal(html.match(/data-act="map-detail" data-kind="task"/g).length,2);
  assert.equal(html.match(/data-act="item-detail"/g).length,2);
  assert.match(html,/&lt;物品&gt;.*任务 &amp; 前置.*配方-1.*配方-2.*&lt;img&gt;/);
  assert.doesNotMatch(html, /<img>|<script>|" onclick="|undefined/);
  assert.doesNotMatch(priceReasonHtml({report:{headline:'无明细'}},escapeHtml), /price-evidence|核对 ID|price-ritual/);
});

test('切物品、换服、刷新和来回开关均丢弃迟到回复，配置广播不重复查价', async () => {
  const { priceReasonHtml } = await import('../renderer/common/price-reason.js');
  const pending = [];
  const api = { priceInsight: ({ mode, itemId }) => new Promise(resolve => pending.push({ mode, itemId, resolve })) };
  const state = { mode: 'regular', tab: 'items', priceReasons: true, data: { economy: {} } };
  const slot = { dataset: { mode: 'regular', priceItem: 'a' }, isConnected: true, replaceChildren() { this.innerHTML = ''; } };
  const { updatePriceReason, collectionStateChanged } = vm.runInNewContext(
    helpers('let priceReasonSeq', 'function hideDetail(') +
    helpers('function collectionStateChanged(', 'function invalidateCollection(') +
    '({ updatePriceReason, collectionStateChanged })', {
      api, state, priceReasonHtml, escapeHtml, $: () => slot, syncAppearance() {},
      mascotActive:()=>false, syncTraderCostume() {}, mountedPlayerEditor:null,
      ritualUI: { observe() {} }, document: { body: { classList: { toggle() {} } } },
    });
  const previous = updatePriceReason();
  slot.dataset.priceItem = 'b';
  const current = updatePriceReason();
  assert.deepEqual(pending.map(x => [x.mode, x.itemId]), [['regular', 'a'], ['regular', 'b']]);
  pending[1].resolve({ summary: '新物品' });
  await current;
  pending[0].resolve({ summary: '旧物品' });
  await previous;
  assert.match(slot.innerHTML, /新物品/);
  const oldMode = updatePriceReason();
  state.mode = slot.dataset.mode = 'pve';
  pending[2].resolve({ summary: '旧模式' });
  await oldMode;
  assert.equal(slot.innerHTML, '');
  const oldSnapshot = updatePriceReason();
  state.data.economy = {};
  pending[3].resolve({ summary: '过期' });
  await oldSnapshot;
  assert.equal(slot.innerHTML, '');
  const oldSetting = updatePriceReason();
  const toggle = priceReasons => collectionStateChanged({ config: { priceReasons } });
  toggle(false);
  await updatePriceReason();
  assert.equal(pending.length, 5);
  toggle(true);
  toggle(true);
  assert.equal(pending.length, 6);
  pending[5].resolve({ summary: '新快照' });
  pending[4].resolve({ summary: '先前请求' });
  await oldSetting;
  assert.match(slot.innerHTML, /新快照/);
  toggle(false);
  assert.equal(slot.innerHTML, '');
});

test('同一件物品重取价格说明时保留现有内容，未变化不重写，晚到结果不回滚', async () => {
  const pending = [], writes = [];
  const state = { mode:'pve', priceReasons:true, data:{economy:{}} };
  const slot = {dataset:{mode:'pve', priceItem:'a'}, isConnected:true, querySelector:()=>null,
    set innerHTML(value) {writes.push(value);}, replaceChildren(){writes.push('');}};
  const update = vm.runInNewContext(helpers('let priceReasonSeq', 'function hideDetail(') + 'updatePriceReason', {
    state, $:()=>slot, escapeHtml, priceReasonHtml:value=>value.summary,
    api:{ priceInsight:()=>new Promise(resolve=>pending.push(resolve)) },
  });
  const first = update();
  pending.shift()({summary:'旧报告'});
  await first;
  const old = update(true), same = update(true);
  assert.deepEqual(writes, ['', '旧报告']);
  pending.pop()({summary:'旧报告'});
  await same;
  assert.deepEqual(writes, ['', '旧报告']);
  const next = update(true);
  pending.pop()({summary:'新报告'});
  await next;
  pending.shift()({summary:'延迟的旧报告'});
  await old;
  assert.deepEqual(writes, ['', '旧报告','新报告']);
});

test('资料库列表与详情优先无字原图，旧图按占格回退，缺图使用占位图', async () => {
  const { itemArt } = await import('../renderer/common/item-art.js');
  const { itemIconHtml, wireImages } = vm.runInNewContext(
    helpers('const LIBRARY_PLACEHOLDER', 'function storyBadge(') +
    helpers('function wireImages(', 'function statGrid(') + '({ itemIconHtml, wireImages })',
    { escapeHtml, itemArt, itemById: () => ({ icon: 'small.webp', grid: 'full.webp',w:2,h:1 }) });
  const item = { id: 'gear' };
  assert.match(itemIconHtml(item), /src="app:\/\/data\/item-icons\/small.webp"/);
  assert.match(itemIconHtml(item), /data-fallback="app:\/\/data\/item-icons\/full.webp"/);
  assert.match(itemIconHtml(item, 'big'), /src="app:\/\/data\/item-icons\/full.webp" data-fallback="app:\/\/data\/item-icons\/small.webp"/);
  assert.doesNotMatch(itemIconHtml({ grid: '../other', icon: 'i.webp' }, 'big'), /other/);
  const sausage = require('../data/economy-dump.json').items.find(i=>i.name.includes('咸狗'));
  for (const cls of ['', 'big']) {
    const html = itemIconHtml(sausage,cls);
    assert.ok(html.includes('src="app://data/item-art/'+sausage.id+'.webp"'));
    assert.ok(html.includes(sausage.icon) && html.includes(sausage.grid));
  }
  const img = {
    src: 'full.webp', dataset: { fallback: 'small.webp' }, getAttribute(key) { return this[key]; },
    addEventListener(type, fn) { this[type] = fn; },
  };
  wireImages({ querySelectorAll: () => [img] });
  img.error();
  assert.equal(img.src, 'small.webp');
  img.error();
  assert.match(img.src, /item-placeholder.svg/);
  img.dataset={fallback:'grid.webp',last:'small.webp'};
  img.error(); assert.equal(img.src,'grid.webp');
  img.error(); assert.equal(img.src,'small.webp');
  img.error(); assert.match(img.src,/item-placeholder.svg/);
});

test('异步任务用料路径优先本地图标，缺图用大图或公共占位，保留点击目标', async () => {
  const { priceReasonHtml } = await import('../renderer/common/price-reason.js');
  const item = {id:'0123456789abcdef01234567', icon:'small.webp', grid:'large.webp'};
  const { priceReasonContext, fallbackPathImage, placeholder } = vm.runInNewContext(
    helpers('const LIBRARY_PLACEHOLDER', 'function storyBadge(') +
    helpers('function priceReasonContext(', 'async function updatePriceReason(') +
    helpers('function fallbackImage(', 'function statGrid(') +
    '({priceReasonContext,fallbackPathImage,placeholder:LIBRARY_PLACEHOLDER})', {state:{data:{}},itemById:id=>id===item.id?item:null});
  const names = priceReasonContext('pve');
  const paths = [{task:'安放',steps:[{id:item.id,label:'刀',count:3}]}];
  const html = priceReasonHtml({report:{headline:'参考',paths}},escapeHtml,false,names);
  assert.match(html,/price-chain.*price-item.*data-id="0123456789abcdef01234567".*small\.webp.*刀 ×3/);
  const step = {dataset:{id:item.id}};
  const img = {tagName:'IMG', src:names.image(item.id),dataset:{},getAttribute(k){return this[k];},
    closest:s=>s==='.price-chain .price-item'?step:null};
  const fire = target=>fallbackPathImage({target});
  assert.match(src,/addEventListener\('error', fallbackPathImage, true\)/);
  fire(img);
  assert.equal(img.src,'app://data/item-icons/large.webp');
  fire(img);
  fire(img);
  assert.equal(img.src,placeholder);
  assert.equal(step.dataset.id,item.id);
  delete item.icon;
  assert.equal(names.image(item.id),'app://data/item-icons/large.webp');
  const unrelated = {...img,src:'other.webp',closest:()=>null};
  fire(unrelated);
  assert.equal(unrelated.src,'other.webp');
});

async function feeTools(state) {
  const { comparisonRows, priceAnalysis, chartHtml } = await import('../renderer/common/price-analysis.js');
  const { traderOffers } = require('../renderer/common/trader-payout.js');
  return vm.runInNewContext(
    helpers('function toNum(', 'function offersCell(') +
    helpers('function priceRec(', '// 统一"用哪个价"') +
    helpers('function bestSell(', 'const traderSlugsById') +
    helpers('const ITEM_ROW_CACHE =', 'const ITEM_COLUMNS =') +
    helpers('function intelligenceLevel(', 'const LIBRARY_PLACEHOLDER') +
    helpers('let chartWindow', "$('#detail').addEventListener") +
    '({ fleaBlockHtml, sellTableHtml, wireFeeCalculator, itemRow, sellCell })', {
      ...require('../renderer/common/flea-market'), state, escapeHtml, comparisonRows, traderOffers,
      traderName: id => state.data?.economy?.traders[id]?.name || id,
      cannotBuyOnFlea: item => item.blocked, priceAnalysis, chartHtml,
      fmtTime: () => '', changeHtml: () => '',
    });
}

test('资料库收购价列表和详情跟随本模式商人等级，切换模式或更新进度后不复用旧报价', async () => {
  const economy = require('../data/economy-dump.json');
  const { jaeger, skier } = require('../renderer/common/player-state').TRADER_IDS;
  const state = { mode: 'pve', data: { economy }, playerContexts: new Map() };
  const { itemRow, sellCell, sellTableHtml } = await feeTools(state);
  const liquor = economy.items.find(i => i.short === '私酒'), fruit = economy.items.find(i => i.name === '橘子');
  assert.equal(itemRow(liquor).best, 88000);
  assert.match(sellCell(itemRow(liquor)), /88,000.*猎人/);
  const traders = { [jaeger]: { level: 2 }, [skier]: { level: 2 } };
  state.playerContexts.set('pve', { playerStatus: { traders } });
  assert.equal(itemRow(liquor).best, 92000);
  assert.equal(itemRow(fruit).best, 58474);
  assert.match(sellCell(itemRow(liquor)), /92,000.*猎人/);
  assert.match(sellTableHtml(liquor), /猎人.*92,000/);
  assert.match(sellTableHtml(fruit), /滑雪者.*58,474/);
  assert.equal(itemRow({ p: { regular: liquor.p.regular } }).best, null);
  state.mode = 'regular';
  assert.equal(itemRow(liquor).best, 88000);
  assert.match(sellTableHtml(liquor), /猎人.*88,000/);
  assert.equal(liquor.p.pve.sell.find(s => s.t === jaeger).p, 88000);
});

test('资料库倒卖按上架等级筛选，只保留扣费后盈利的商品，费用与详情一致', async () => {
  globalThis.AquaPlayerState = require('../renderer/common/player-state');
  const quote = { base:10000, last:10000, offers:5, buy:[{t:'merchant',p:9400,level:2,taskUnlock:null}] };
  const item = { id:'test', minFlea:15, minFleaSell:25, p:{ regular:quote, pvps:quote } };
  const context = { hideoutLevels:{ 'intelligence-center':3 }, playerStatus:{ pmcLevel:24, traders:{merchant:{level:2}}, skills:{ HideoutManagement:{level:50} } } };
  const state = { mode:'regular', data:{economy:{items:[item]}}, playerContexts:new Map([['regular',context]]),
    onlyUnlocked:true, offerContext:context };
  const { sellTableHtml, fleaBlockHtml, itemRow } = await feeTools(state);
  let result;
  const render = vm.runInNewContext(helpers('function intelligenceLevel(', 'function feeLossLabel(') +
    helpers('function renderResale(', 'function renderBoss(') + 'renderResale', {
      ...require('../renderer/common/flea-market'), ...await import('../renderer/common/library-resale.js'),
      state, queryTokens:()=>null, traderName:String, resaleTools:()=>'', resaleCard:()=>'', ZH_COLLATOR:new Intl.Collator('zh-CN'),
      num:String, offerTools:()=>'', modeLabel:()=>state.mode, escapeHtml, hideDetail:()=>{}, renderList:value=>{result=value;},
    });
  render();
  assert.equal(result.rows.length,0);
  context.playerStatus.pmcLevel = 25;
  render();
  assert.equal(result.rows[0].profit,50);
  assert.match(result.summary,/利润已扣跳蚤手续费/);
  assert.match(sellTableHtml(item),/跳蚤净卖价.*9,450.*手续费 550.*藏身处管理/);
  assert.match(fleaBlockHtml(item),/data-fee-discount[^>]*max="45"[^>]*value="45"/);
  context.playerStatus.skills.HideoutManagement.level = 0;
  render();
  assert.equal(result.rows.length,0);
  context.playerStatus.skills.HideoutManagement.level = 50;
  for (const patch of [{offers:0}, {currency:'USD'}, {wikiFlea:{offers:0}}]) {
    const hidden = { ...item, p:{ regular:{...quote,...patch} } };
    state.data.economy.items = [hidden];
    render();
    assert.equal(result.rows.length,0);
    assert.equal(itemRow(hidden).flea,null);
    assert.doesNotMatch(sellTableHtml(hidden),/跳蚤净卖价/);
  }
  state.data.economy.items = [item];
  state.mode = 'pvps';
  render();
  assert.equal(result.rows.length,0);
  assert.match(result.emptyText,/欧元/);
});

test('行情图的接近回收价提示随商人等级更新，保留原跳蚤区间', async () => {
  const { jaeger } = require('../renderer/common/player-state').TRADER_IDS;
  const state = { mode: 'pve', playerContexts: new Map() };
  const { fleaBlockHtml } = await feeTools(state);
  const item = { id: 'sample', p: { pve: { last: 97000, low24: 80000, high24: 110000,
    offers: 2, base: 200000, sell: [{ t: jaeger, p: 88000 }] } } };
  assert.match(fleaBlockHtml(item), /处于区间中段/);
  state.playerContexts.set('pve', { playerStatus: { traders: { [jaeger]: { level: 2 } } } });
  assert.match(fleaBlockHtml(item), /接近商人回收价.*80,000.*110,000/);
});

test('阿波罗香烟高挂费大于售价，情报中心减免改变净到手，赛季和禁售物品隐藏卢布试算', async () => {
  const levels = {};
  const state = { mode: 'regular', playerContexts: new Map([['regular', { hideoutLevels: levels }]]) };
  const { fleaBlockHtml, sellTableHtml } = await feeTools(state);
  const q = { base: 2500, last: 400000, offers: 3, sell: [{ t: '商人', p: 1250 }] };
  const item = { id: 'apollo', p: { regular: q, pvps: q } };
  assert.match(fleaBlockHtml(item), /<details class="market-fee"[^>]*><summary>手续费试算.*亏 118,392/);
  assert.match(sellTableHtml(item), /跳蚤净卖价.*-118,392.*手续费 518,392/);
  levels['5d484fdf654e7600691aadf8'] = 3;
  assert.match(fleaBlockHtml(item), /情报中心 3 级<b>减免 30%/);
  assert.match(sellTableHtml(item), /跳蚤净卖价.*37,125.*手续费 362,875/);
  levels['intelligence-center'] = 1;
  assert.match(fleaBlockHtml(item), /情报中心 1 级<b>未减免/);
  q.offers = 0;
  assert.match(fleaBlockHtml(item), /data-fee-price[^>]*value=""/);
  assert.doesNotMatch(sellTableHtml(item), /跳蚤净卖价/);
  q.offers = 3;
  for (const mode of ['regular', 'pvps']) {
    state.mode = mode;
    item.blocked = mode === 'regular';
    assert.doesNotMatch(fleaBlockHtml(item), /market-fee|手续费试算/);
    assert.doesNotMatch(sellTableHtml(item), /跳蚤净卖价|手续费/);
    assert.match(sellTableHtml(item), /商人.*1,250/);
  }
});

test('单件理论最高到手在试算中按当前模式等级显示，缺挂单仍能计算，禁售和外币不展示', async () => {
  const context = { hideoutLevels: { 'intelligence-center': 3 },
    playerStatus: { skills: { HideoutManagement: { level: 10 } } } };
  const state = { mode: 'pve', playerContexts: new Map([['pve', context]]) };
  const { fleaBlockHtml } = await feeTools(state);
  const q = { base: 2500, offers: 0 };
  const item = { id: 'test', p: { regular: q, pve: q, pvps: q } };
  const full = fleaBlockHtml(item);
  const visible = full.slice(0, full.indexOf('<details class="market-fee"'));
  assert.doesNotMatch(visible, /单件理论最高到手/);
  assert.match(full, /<summary>手续费试算.*单件理论最高到手.*93,637.*对应挂价 230,093.*手续费 136,456.*减免 33%.*<\/details>/);
  assert.match(full, /hideout-icons.*情报中心 3 级<b>减免 30%.*HideoutManagement.webp.*藏身处管理 10 级<b>减免 3%/);
  assert.match(full,/data-act="open-unlock" data-kind="station" data-module="intelligence-center".*data-act="skill" data-skill-id="HideoutManagement"/);
  assert.match(full, /假设单件按此价成交，未计成本和流拍损失/);
  assert.doesNotMatch(visible, /建议价|建议挂价/);
  assert.match(full, /data-fee-discount[^>]*value="33"/);
  assert.match(fleaBlockHtml({ ...item, p:{pve:{base:1000,feeBase:43600}} }), /data-base="43600".*含弹计费基价 43,600/);
  context.playerStatus.skills.HideoutManagement.level = 11;
  assert.match(fleaBlockHtml(item), /94,251.*减免 33\.3%/);
  state.mode = 'regular';
  assert.match(fleaBlockHtml(item), /单件理论最高到手.*52,070.*对应挂价 128,818.*减免 0%/);
  for (const [mode, blocked, patch] of [['pvps', false, {}], ['regular', true, {}],
    ['pve', false, { currency: 'EUR' }], ['regular', false, { base: 0 }]]) {
    state.mode = mode;
    const html = fleaBlockHtml({ ...item, blocked, p: { [mode]: { ...q, ...patch } } });
    assert.doesNotMatch(html, /理论最高到手|手续费试算/);
  }
});

test('禁售物品保留最高回收与基准，隐藏行情、挂单、手续费和账本入口',async()=>{
  const context={mode:'regular',playerContexts:new Map()};
  const {fleaBlockHtml}=await feeTools(context);
  const html=fleaBlockHtml({id:'x',blocked:true,p:{regular:{base:10000,last:60000,offers:12,
    sell:[{t:'a',p:1200},{t:'b',p:4000}]}}});
  assert.match(html,/不可在跳蚤上架.*最高回收.*4,000.*基准价.*10,000.*data-price-item/);
  assert.doesNotMatch(html,/60,000|手续费|挂单|48h|data-chart|ledger-item/);
});

test('倒卖核对所有一级免任务报价，未知锁、任务锁和较高等级不会被当作免费解锁',()=>{
  const {openTraderPrice}=require('../renderer/common/flea-market');
  const sale={t:'a',p:5000,level:1,taskUnlock:null};
  assert.equal(openTraderPrice([{...sale,p:2000,level:3},sale,{...sale,p:4500,taskUnlock:[]}]),4500);
  for(const patch of [{level:2},{taskUnlock:undefined},{taskUnlock:'quest'},{taskUnlock:['q']},{p:0}])
    assert.equal(openTraderPrice([{...sale,...patch}]),null);
});

test('单件手续费试算可填入最高净到手挂价，总减免按百分比输入，异常输入不沿用旧结果', async () => {
  const { wireFeeCalculator } = await feeTools({});
  const price = { defaultValue: '400000', value: '400000', get valueAsNumber() { return Number(this.value); } };
  const discount = { defaultValue: '0', valueAsNumber: 0 };
  const output = {};
  const loss = {};
  const button = new EventTarget();
  const nodes = { '[data-fee-price]': price, '[data-fee-discount]': discount,
    '[data-fee-result]': output, '[data-fee-best]': button, 'summary .fee-loss': loss };
  const box = Object.assign(new EventTarget(), {
    open: true, dataset: { base: '2500', level: '0' }, querySelector: key => nodes[key],
  });
  wireFeeCalculator(box);
  box.dispatchEvent(new Event('toggle'));
  assert.match(output.innerHTML, /518,392.*-118,392.*亏损/);
  assert.doesNotMatch(output.innerHTML, /fee-peak/);
  assert.match(loss.textContent, /亏 118,392/);
  discount.valueAsNumber = 30;
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /362,875.*37,125/);
  assert.equal(loss.textContent, '');
  discount.valueAsNumber = 10;
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /466,553.*-66,553.*按试算减免.*150,136.*60,803/);
  button.dispatchEvent(new Event('click'));
  assert.equal(price.value, '150136');
  assert.match(loss.textContent, /按最低价成交仍亏 66,553/);
  assert.match(output.innerHTML, /89,333.*60,803/);
  assert.doesNotMatch(output.innerHTML, /亏损/);
  price.value = '1.5';
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /正整数挂价/);
  assert.doesNotMatch(output.innerHTML, /fee-totals/);
  discount.valueAsNumber = 45.1;
  box.dispatchEvent(new Event('input'));
  assert.equal(button.disabled, true);
  assert.match(output.textContent, /减免百分比/);
  assert.equal(loss.textContent, '');
});

test('跳蚤账本原位刷新当前商人报价，其他模式和迟到的旧等级不覆盖当前说明', async () => {
  const { createLedger } = await import('../renderer/common/market-insights-ui.js');
  const pending = [];
  const ledger = createLedger(async () => null, req => new Promise(resolve => pending.push({ req, resolve })));
  ledger.reset('liquor');
  const reason = { replaceChildren() { this.innerHTML = ''; } };
  const host = { firstElementChild: { dataset: { mode: 'pve' }, querySelector: () => reason, scrollTop: 150 } };
  const state = { tab: 'ledger', mode: 'pve', playerContexts: new Map(), priceReasons: true };
  const invalidate = vm.runInNewContext(
    helpers('const OFFER_TABS', 'function collectionTab()') +
    helpers('function invalidateCollection(', 'function collectionTools(') + 'invalidateCollection', {
      state, ledger, escapeHtml, priceReasonContext: () => ({}), collectionTab: () => false, $: () => host,
    });
  invalidate('regular');
  assert.equal(pending.length, 0);
  invalidate();
  invalidate('pve');
  assert.equal(pending.length, 2);
  assert.deepEqual(pending[1].req, { mode: 'pve', itemId: 'liquor' });
  const quote = sell => ({ summary: '回收价', vendor: { sell, parity: 120000, difference: 0 } });
  pending[1].resolve(quote(92000));
  await new Promise(resolve => setImmediate(resolve));
  pending[0].resolve(quote(88000));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(reason.innerHTML, /商人回收 92,000/);
  assert.equal(host.firstElementChild.scrollTop, 150);
  state.priceReasons = false;
  invalidate();
  assert.equal(pending.length, 2);
});

test('角色进度作废时，四个行情页都重新取进度，保留当前列表和详情滚动位置', async () => {
  const state = { mode: 'pve', data: { economy: {} }, playerContexts: new Map() };
  const scroll = { scrollTop: 180, scrollLeft: 8 };
  let detail = { scrollTop: 36 };
  const invalidate = vm.runInNewContext(
    helpers('const OFFER_TABS', 'function collectionTab()') +
    helpers('function invalidateCollection(', 'function collectionTools(') + 'invalidateCollection', {
      state, collectionTab: () => false,
      $: selector => selector === '#list-host' ? { querySelector: () => scroll } : detail,
      async render() {
        if (!state.playerContexts.has(state.mode)) {
          state.playerContexts.set(state.mode, { hideoutLevels: { 'intelligence-center': 3 } });
        }
        scroll.scrollTop = scroll.scrollLeft = 0;
        detail = { scrollTop: 0 };
      },
    });
  for (const tab of ['items', 'gear', 'ammo', 'keys']) {
    state.tab = tab;
    state.playerContexts.set('pve', { hideoutLevels: {} });
    invalidate();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.playerContexts.get('pve')?.hideoutLevels['intelligence-center'], 3);
    assert.deepEqual(scroll, { scrollTop: 180, scrollLeft: 8 });
    assert.equal(detail.scrollTop, 36);
  }
});

test('同一任务的可选用料集中说明，标出交付成品与数量，空路径不会破坏详情',async()=>{
  const { priceReasonHtml }=await import('../renderer/common/price-reason.js');
  const paths=['肥皂','洗发水'].map(label=>({task:'挑衅',steps:[{label:'碱',count:1},{label,count:2}]}));
  const html=priceReasonHtml({summary:'行情',report:{headline:'估值', paths:[...paths,{steps:[]}]}},escapeHtml,true);
  assert.match(html,/挑衅 · 2 条可选路线/);
  assert.match(html,/需要 肥皂 ×2/);
  assert.match(html,/可选路线　碱 → 洗发水/);
  assert.match(html,/替代路径不叠加/);
});
