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
  assert.match(html, /理论区间.*价格依据.*&lt;门槛&gt;.*消耗.*卖出建议.*用途试算/);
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

test('列表用小图，详情找本地大图，丢失时依次退回缩略图和占位图', () => {
  const { itemIconHtml, wireImages } = vm.runInNewContext(
    helpers('const LIBRARY_PLACEHOLDER', 'function storyBadge(') +
    helpers('function wireImages(', 'function statGrid(') + '({ itemIconHtml, wireImages })',
    { escapeHtml, itemById: () => ({ icon: 'small.webp', grid: 'full.webp' }) });
  const item = { id: 'gear' };
  assert.match(itemIconHtml(item), /src="app:\/\/data\/item-icons\/small.webp"/);
  assert.doesNotMatch(itemIconHtml(item), /full.webp/);
  assert.match(itemIconHtml(item, 'big'), /src="app:\/\/data\/item-icons\/full.webp" data-fallback="app:\/\/data\/item-icons\/small.webp"/);
  assert.doesNotMatch(itemIconHtml({ grid: '../other', icon: 'i.webp' }, 'big'), /other/);
  const img = {
    src: 'full.webp', dataset: { fallback: 'small.webp' }, getAttribute(key) { return this[key]; },
    addEventListener(type, fn) { this[type] = fn; },
  };
  wireImages({ querySelectorAll: () => [img] });
  img.error();
  assert.equal(img.src, 'small.webp');
  img.error();
  assert.match(img.src, /item-placeholder.svg/);
});

async function feeTools(state) {
  const { comparisonRows } = await import('../renderer/common/price-analysis.js');
  return vm.runInNewContext(
    helpers('function toNum(', 'function offersCell(') +
    helpers('function intelligenceLevel(', 'const LIBRARY_PLACEHOLDER') +
    helpers('let chartWindow', "$('#detail').addEventListener") +
    '({ fleaBlockHtml, sellTableHtml, wireFeeCalculator })', {
      ...require('../renderer/common/flea-market'), state, escapeHtml, comparisonRows, traderName: String,
      cannotBuyOnFlea: item => item.blocked, priceAnalysis: () => null, chartHtml: () => '',
      fmtTime: () => '', changeHtml: () => '',
    });
}

test('阿波罗香烟高挂费大于售价，情报中心减免改变净到手，赛季和禁售物品隐藏卢布试算', async () => {
  const levels = {};
  const state = { mode: 'regular', playerContexts: new Map([['regular', { hideoutLevels: levels }]]) };
  const { fleaBlockHtml, sellTableHtml } = await feeTools(state);
  const q = { base: 2500, last: 400000, offers: 3, sell: [{ t: '商人', p: 1250 }] };
  const item = { id: 'apollo', p: { regular: q, pvps: q } };
  assert.match(fleaBlockHtml(item), /<details class="market-fee"[^>]*><summary>手续费试算.*亏 118,392/);
  assert.match(sellTableHtml(item), /跳蚤净卖价.*-118,392.*手续费 518,392/);
  levels['5d484fdf654e7600691aadf8'] = 3;
  assert.match(fleaBlockHtml(item), /情报中心 3 级，已减免 30%/);
  assert.match(sellTableHtml(item), /跳蚤净卖价.*37,125.*手续费 362,875/);
  levels['intelligence-center'] = 1;
  assert.match(fleaBlockHtml(item), /情报中心 1 级，未减免/);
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

test('单件手续费试算可填入最高净到手挂价，额外减免按百分比输入，异常输入不沿用旧结果', async () => {
  const { wireFeeCalculator } = await feeTools({});
  const price = { defaultValue: '400000', value: '400000', get valueAsNumber() { return Number(this.value); } };
  const discount = { valueAsNumber: 0 };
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
  assert.match(output.innerHTML, /518,392.*-118,392.*亏损.*128,818.*52,070/);
  assert.match(loss.textContent, /亏 118,392/);
  discount.valueAsNumber = 30;
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /362,875.*37,125/);
  assert.equal(loss.textContent, '');
  discount.valueAsNumber = 10;
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /466,553.*-66,553.*150,136.*60,803/);
  button.dispatchEvent(new Event('click'));
  assert.equal(price.value, '150136');
  assert.match(loss.textContent, /按最低价成交仍亏 66,553/);
  assert.match(output.innerHTML, /89,333.*60,803/);
  assert.doesNotMatch(output.innerHTML, /亏损/);
  price.value = '1.5';
  box.dispatchEvent(new Event('input'));
  assert.match(output.innerHTML, /正整数挂价/);
  assert.doesNotMatch(output.innerHTML, /fee-totals/);
  discount.valueAsNumber = 100;
  box.dispatchEvent(new Event('input'));
  assert.equal(button.disabled, true);
  assert.match(output.textContent, /减免百分比/);
  assert.equal(loss.textContent, '');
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
