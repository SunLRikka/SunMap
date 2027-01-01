'use strict';

/**
 * 查价浮窗：没有成交价就写「无」，不许拿基准价冒充跳蚤价。
 *
 * 用户原话："如果只有基准价，没有 24h 均价的话，ocr 内的信息窗口就显示为无，
 * 不要写基准价格会骗人，因为这种一天都没的一般来说是跳蚤市场无法上架"。
 *
 * 背景：`priceSummary()` 原来三级兜底 `last -> avg -> base`。前两级是跳蚤成交价，
 * 第三级 `base` 是**物品手册价**（NPC 参考价），跟上架能不能卖掉没关系。
 * 一件东西如果连 24h 均价都没有，通常就是任务物品/禁止交易，跳蚤上架不了；
 * 这时候显示一个基准价，玩家会以为"能卖这个数"，比空着更误导。
 *
 * 这里不只做源码正则，还把浮窗里那段 `<script>` 抽出来**真跑一遍**（喂个假 DOM），
 * 因为模板字符串一改就容易拼错 —— 拼错了整个浮窗白屏，正则看不出来。
 *
 * 顺带钉住两个容易被改回去的点：
 *   1. 认到物品但没价 → 「跳蚤价 无」这一行**要占位**（高度估算也得算上，
 *      否则第一帧卡片底部会被裁，见 ocr-popup-size.test.js）；
 *   2. 只有**没认到物品**时才显示「未匹配到物品」—— 认到了却没价不算"没匹配"。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');
const main = read('main.js');

/** priceSummary 函数体（从函数头到下一个顶层 function） */
function priceSummaryBody() {
  const start = main.indexOf('function priceSummary');
  assert.ok(start > 0, '找不到 priceSummary');
  const end = main.indexOf('\nfunction traderName', start);
  assert.ok(end > start, 'priceSummary 后面找不到 traderName（切片边界变了）');
  return main.slice(start, end);
}

/**
 * 把浮窗 HTML 里那段脚本抽出来，用假 DOM 跑起来。
 * 返回 { emit } —— emit 就是主进程 `ocr:result` 那条通道（preload 里的 onOcrResult 回调）。
 */
test('F3 默认均价优先，独立显示和等级警告，任务与藏身处按原始行跳转', () => {
  const popup = loadPopup();
  const p = { name:'口粮', match:{ flea:30, avg24:42 }, needs:{
    flea:{ buy:15, list:20, protect:true }, rows:[
      {kind:'task', category:'pool', text:'任选', questId:'a'},
      {kind:'task', category:'plain', text:'埋藏', questId:'b'},
      {kind:'hideout', text:'水站', moduleId:'water'},
    ] }, display:{ pool:false } };
  popup.emit(p);
  assert.ok(popup.rows().indexOf('₽ 42') < popup.rows().indexOf('₽ 30'));
  assert.match(popup.rows(), />Lv 15.*跳蚤未解.*>自留</);
  assert.doesNotMatch(popup.rows(), /购买 Lv|上架 Lv/);
  assert.doesNotMatch(popup.rows(), /任选/);
  for(const jump of ['1','2']) popup.el('rows').onclick({ target:{ closest:()=>({ dataset:{jump} }) } });
  assert.deepEqual(popup.jumps, [1,2]);
  popup.emit({ ...p, display:{ primary:'bag', avg24:false }, bagPrice:56 });
  assert.match(popup.rows(), /背包估值.*₽ 56/);
  assert.doesNotMatch(popup.rows(), /₽ 42/);
  popup.emit({ ...p, display:{ primary:'stable' }, priceReasons:false, stablePrice:48 });
  assert.match(popup.rows(), /稳定估值.*₽ 48.*₽ 30/);
  popup.emit({ ...p, display:{ primary:'stable' } });
  assert.doesNotMatch(popup.rows(), /稳定估值/);
  assert.ok(popup.rows().indexOf('₽ 42') < popup.rows().indexOf('₽ 30'));
});

test('F3 带√需求不显示自留，超出三项默认折叠并保留跳转索引', () => {
  const popup = loadPopup();
  popup.emit({ name: '物品', needs: { flea: { buy: 15, protect: true },
    rows: Array.from({ length: 5 }, (_, index) => ({ kind: 'task', count: 2,
      fir: index === 0, minRemainingPrereqs: index, text: '项目' + index, questId: '' + index })) } });
  assert.match(popup.rows(), />带√<.*<details id="more-needs"><summary>其余 2 项需求<\/summary>.*data-jump="4"/);
  assert.match(popup.rows(), />差1前置</);
  assert.doesNotMatch(popup.rows(), />自留</);
});

function loadPopup(api = {}) {
  const at = main.indexOf('function ocrPriceHtml');
  assert.ok(at > 0, '找不到 ocrPriceHtml（浮窗模板）');
  const src = main.slice(at);
  const open = src.indexOf('<script>');
  const close = src.indexOf('</script>', open);
  assert.ok(open > 0 && close > open, '浮窗里找不到 <script> 段');
  const code = src.slice(open + '<script>'.length, close)
    .replace('${stockProgress.toString()}', require('../renderer/common/stock-progress').toString());

  const els = Object.create(null);
  const el = (id) => {
    if (!els[id]) {
      els[id] = {
        id, innerHTML: '', textContent: '', disabled: false, style: {}, querySelectorAll() { return []; },
        addEventListener(type, fn) { this['on' + type] = fn; }, getBoundingClientRect: () => ({ height: 120 }),
      };
    }
    return els[id];
  };
  const document = {
    getElementById: el,
    querySelector: () => el('card'),
  };
  let onResult = null;
  const jumps = [];
  const window = {
    api: { ocrJump: i => jumps.push(i), ocrResize() {}, openLibrary() {}, onOcrResult(fn) { onResult = fn; }, ...api },
  };
  // new Function 只编译不执行顶层副作用以外的代码；这里真跑一遍，语法错会直接抛
  const factory = new Function('document', 'window', `${code}\nreturn { render: render };`);
  factory(document, window);
  assert.ok(onResult, '浮窗没注册 onOcrResult（主进程推过来的结果没人接）');
  return { jumps, rows: () => el('rows').innerHTML, emit: (p) => onResult(p), el };
}

test('F3 复用窗口时按最新设置决定显示、解释开关与首帧高度', () => {
  const source = main.slice(main.indexOf('function ocrPriceHeight'), main.indexOf('function ocrPriceHtml'));
  const ctx = {
    settings: {}, ocrRunSeq: 1, ocrPricePayload: null, econById: null,
    cancelOverlayIdle() {}, pendingStoryUses: () => [],
    ocrPriceWin: { isDestroyed: () => false, setSize: (_, h) => { ctx.height = h; },
      webContents: { send: (_, p) => { ctx.sent = p; } } },
  };
  const show = require('node:vm').runInNewContext(source + '\nshowOcrPriceWin', ctx);
  show({ name: '物品', itemId: 'a', mode: 'pve', match: { avg24: 100, sell: [{}], buy: [{}], offers: 1 } });
  assert.ok(ctx.sent.display.compact && ctx.sent.priceReasons);
  const compactHeight = ctx.height;
  ctx.height = 440;
  show(ctx.sent);
  assert.equal(ctx.height, 440, '同一轮更新库存时保留展开后的高度');
  ctx.ocrRunSeq++;
  ctx.settings = { f3Display: { compact: false }, priceReasons: false };
  show(ctx.sent);
  assert.equal(ctx.sent.ocrRun, 2);
  assert.equal(ctx.sent.display.compact, false);
  assert.equal(ctx.sent.priceReasons, false);
  assert.ok(ctx.height > compactHeight);
});

test('F3 背包价首帧和后台估值使用同一模式的商人收购价，低估值不能覆盖高等级报价', async () => {
  const { jaeger } = require('../renderer/common/player-state').TRADER_IDS;
  const quote = { base: 200000, offers: 2, last: 80000, sell: [{ t: jaeger, p: 88000 }] };
  const item = { id: 'a', p: { pve: quote, regular: quote } };
  const source = main.slice(main.indexOf('function ocrPriceHeight'), main.indexOf('function ocrPriceHtml'));
  const sent = [];
  let estimate = 90000;
  const ctx = {
    settings: { f3Display: { primary: 'bag' }, playerStatusByMode: { pve: { traders: { [jaeger]: { level: 2 } } } } },
    ocrRunSeq: 1, ocrPricePayload: null, econById: new Map([[item.id, item]]), econTraders: {},
    cancelOverlayIdle() {}, pendingStoryUses: () => [], bestBackpackPrice: require('../src/backpack-value').bestBackpackPrice,
    priceInsights: { prices: async () => ({ a: estimate }) },
    ocrPriceWin: { isDestroyed: () => false, setSize() {}, webContents: { send: (_, p) => sent.push(p.bagPrice) } },
  };
  const show = require('node:vm').runInNewContext(source + '\nshowOcrPriceWin', ctx);
  async function prices(mode) {
    show({ itemId: 'a', name: '样品', mode, match: {} });
    await new Promise(resolve => setImmediate(resolve));
    return sent.splice(0);
  }
  assert.deepStrictEqual(await prices('pve'), [92000]);
  assert.deepStrictEqual(await prices('regular'), [88000, 90000]);
  estimate = 95000;
  assert.deepStrictEqual(await prices('pve'), [92000, 95000]);
  ctx.econTraders[jaeger] = { payRates: { pve: [44, 48, 49, 50] } };
  assert.deepStrictEqual(await prices('pve'), [96000]);
});

test('F3 默认精简，同一次查价调整库存保留展开，新查价和模式切换收起', () => {
  const heights = [];
  const { emit, el } = loadPopup({ ocrResize: h => heights.push(h) });
  const data = { name: '零件', itemId: 'a', mode: 'pve', ocrRun: 1,
    needs: { inventory: { total: 2, totalRequired: 4, remaining: 2 } } };
  const toggle = el('price-details'), controls = el('inventory-controls');
  emit(data);
  assert.equal(el('card').className, 'card compact');
  assert.equal(controls.style.display, 'none');
  toggle.onclick();
  assert.equal(el('card').className, 'card');
  assert.equal(controls.style.display, 'flex');
  assert.equal(heights.length, 2);
  emit(data);
  assert.equal(toggle.textContent, '收起');
  emit({ ...data, ocrRun: 2 });
  assert.equal(toggle.textContent, '详情');
  toggle.onclick();
  emit({ ...data, ocrRun: 2, mode: 'regular' });
  assert.equal(toggle.textContent, '详情');
  emit({ ...data, display: { compact: false } });
  assert.ok(toggle.hidden);
  assert.equal(controls.style.display, 'flex');
  emit({ text: '<b>无法匹配</b>' });
  assert.ok(toggle.hidden);
  assert.match(el('rows').innerHTML, /&lt;b&gt;无法匹配/);
});

test('F3 一键报告按识别物品跳转，保留原文搜索，复用浮窗不沿用上次物品和模式', () => {
  const opened = [];
  const { emit, el } = loadPopup({ openLibrary: args => opened.push(args) });
  const target = { name: '盐水溶液', itemId: 'saline', text: '盐水容液', mode: 'pve',
    display: { compact: true, brief: { reason: false } } };
  emit(target);
  const report = el('price-report');
  assert.equal(report.hidden, false);
  assert.equal(report.disabled, false);
  report.onclick();
  el('lib').onclick();
  emit({ ...target, itemId: 'key', isKey: true, mode: 'regular' });
  report.onclick();
  el('lib').onclick();
  assert.deepEqual(opened, [
    { tab: 'items', id: 'saline', mode: 'pve', priceReport: true },
    { q: '盐水容液', mode: 'pve' },
    { tab: 'keys', id: 'key', mode: 'regular', priceReport: true },
    { tab: 'keys', id: 'key', q: '盐水容液', mode: 'regular' },
  ]);
  for (const invalid of [{ priceReasons: false }, { notice: '暂停' }, { itemId: null }, { name: '' }, { mode: '' }]) {
    emit({ ...target, ...invalid });
    assert.equal(report.hidden, true);
    assert.equal(report.onclick, null);
  }
});

test('F3 说明随模式和物品取数，迟到、关闭、提示和未命中不回填旧文案', async () => {
  const pending = [], heights = [];
  const { emit, el } = loadPopup({
    priceInsight: args => new Promise(resolve => pending.push({ args, resolve })),
    ocrResize: h => heights.push(h),
  });
  const item = { name: '电线', itemId: 'a', mode: 'regular' };
  const reason = el('price-reason');
  emit(item);
  emit({ ...item, mode: 'pve' });
  assert.deepEqual(pending.map(x => x.args), [{ mode: 'regular', itemId: 'a' }, { mode: 'pve', itemId: 'a' }]);
  pending[1].resolve({ summary: '<维修> 需要电线' });
  pending[0].resolve({ summary: '旧模式' });
  await Promise.resolve();
  assert.equal(reason.textContent, '<维修> 需要电线');
  assert.equal(reason.innerHTML, '');
  assert.equal(reason.hidden, false);
  assert.equal(heights.length, 3);
  for (const next of [{ ...item, priceReasons: false }, { notice: '识别中' }, { text: '无匹配' }]) {
    emit(item);
    const count = pending.length;
    emit(next);
    assert.equal(pending.length, count);
    pending.at(-1).resolve({ summary: '旧请求' });
    await Promise.resolve();
    assert.ok(reason.hidden);
    assert.equal(reason.textContent, '');
  }
  emit(item);
  pending.at(-1).resolve(null);
  await Promise.resolve();
  assert.ok(reason.hidden);
});

function loadPriceSummary(playerStatusByMode = {}, levels = {}, f3Display = {}) {
  const market = require('../renderer/common/flea-market');
  const purchase = require('../src/backpack-purchase');
  const economy = require('../data/economy-dump.json');
  return new Function('require', 'market', 'purchase', 'econFetchedAt', 'ritualValue', 'traderName', 'ensureQuestCatalog',
    'settings', 'econTraders', 'traderOffers', 'allEffectiveLevels', 'appLog',
    'const {blockedOnFlea, fleaQuote, fleaDisplayPrice, fleaProfit}=market, {cashOffers,purchaseConditions}=purchase;' +
    main.slice(main.indexOf('function stashPricing(mode)'), main.indexOf('async function libraryCollectionState')) +
    priceSummaryBody() + '\nreturn priceSummary;')(
      () => require('../data/cash-offer-unlocks.json'), market, purchase, economy.fetchedAt,
      require('../renderer/common/ritual-plan').ritualValue,
      id => economy.traders[id]?.name || id, () => ({ find: () => ({ name: '任务<一>' }) }),
      { playerStatusByMode, f3Display }, economy.traders, require('../renderer/common/trader-payout').traderOffers, () => levels, () => {});
}

test('F3 最高到手仅扣单件手续费，随本模式设施和技能变化，缺挂单也不替代主价', () => {
  const { fleaProfit } = require('../renderer/common/flea-market');
  const levels = { pve:{'intelligence-center':2}, regular:{'5d484fdf654e7600691aadf8':3} };
  const status = { pve:{ skills:{HideoutManagement:{level:10}} } };
  const display = {}, summary = loadPriceSummary(status, levels, display);
  const p = { base:17000, offers:0 }, item = { id:'example', p:{pve:p, regular:p, pvps:p} };
  assert.equal(summary(item,'pve').fleaProfit.discount,0);
  assert.equal(summary(item,'regular').fleaProfit.discount,30);
  levels.pve['intelligence-center'] = 3;
  const match = summary(item,'pve'), expected = fleaProfit(p.base, null, 3, 10);
  assert.deepEqual(match.fleaProfit,expected);
  assert.equal(match.flea,null);
  assert.equal(match.referenceSell,null);
  const popup = loadPopup(), payload = {name:'物资',match,mode:'pve',display,count:5};
  popup.emit(payload);
  assert.match(popup.rows(), /单件理论最高到手（仅扣手续费）.*对应挂价（非建议价）.*手续费（减免 33%）/);
  for (const n of [expected.price,expected.fee,expected.net]) assert.ok(popup.rows().includes('₽ '+n.toLocaleString('en-US')));
  assert.equal(summary(item,'pvps').fleaProfit,undefined);
  assert.equal(summary({...item,types:['noFlea']},'pve').fleaProfit,undefined);
  for (const extra of [{currency:'EUR'},{currency:'USD'},{base:null},{base:0}]) {
    assert.equal(summary({...item,p:{pve:{...p,...extra}}},'pve').fleaProfit,undefined);
  }
  status.pve.skills.HideoutManagement.level = 0;
  assert.equal(summary(item,'pve').fleaProfit.discount,30);
  display.fleaProfit = false;
  assert.equal(summary(item,'pve').fleaProfit,undefined);
  popup.emit(payload);
  assert.doesNotMatch(popup.rows(), /理论最高到手|对应挂价/);
});

test('F3 设施存档无法读取时仍保留跳蚤行情', () => {
  const summary = loadPriceSummary({}, {get pve() {throw Error('Invalid hideout level store');}});
  const match = summary({id:'item',p:{pve:{base:17000,last:30000,offers:5}}},'pve');
  assert.equal(match.flea,30000);
  assert.equal(match.fleaProfit,undefined);
});

test('F3 收购价按当前模式和商人等级重排，未设置等级保留基础报价', () => {
  const { items } = require('../data/economy-dump.json');
  const { jaeger, skier, prapor } = require('../renderer/common/player-state').TRADER_IDS;
  const liquor = items.find(i => i.short === '私酒'), fruit = items.find(i => i.name === '橘子');
  const levels = { pve: { traders: { [jaeger]: { level: 2 }, [skier]: { level: 2 } } },
    regular: { traders: { [jaeger]: { level: 1 } } } };
  const summary = loadPriceSummary(levels), popup = loadPopup();
  function render(item, mode) {
    popup.emit({ name: item.name, mode, match: summary(item, mode) });
    return popup.rows();
  }
  assert.match(render(liquor, 'pve'), /收购价 · 猎人.*92,000/);
  assert.match(render(fruit, 'pve'), /收购价 · 滑雪者.*58,474/);
  assert.match(render(liquor, 'regular'), /收购价 · 猎人.*88,000/);
  assert.match(render(liquor, 'pvps'), /收购价 · 猎人.*88,000/);
  levels.pve = { traders: { [prapor]: { level: 4 } } };
  assert.match(render(liquor, 'pve'), /收购价 · 俄商.*94,000/);
  assert.equal(liquor.p.pve.sell.find(s => s.t === jaeger).p, 88000);
});

test('F3 在跳蚤价上提示少量挂单和过时扫描，资料更新时间不替代扫描时间', () => {
  const summary = loadPriceSummary();
  const popup = loadPopup();
  const fresh = new Date(Date.now() - 3600000).toISOString();
  const old = new Date(Date.now() - 60 * 3600000).toISOString();
  function render(pve) {
    const match = summary({id:'sample', p:{pve:{last:12500, offers:6, ...pve}}}, 'pve');
    popup.emit({name:'配件', match, priceClock:'12:30', display:{reference:false}});
    return popup.rows();
  }
  assert.match(render({scan:fresh, offers:1}), /12:30.*title="仅 1 个挂单[^"]*">₽ 12,500/);
  assert.match(render({scan:old, updated:fresh}), /title="距上次市场扫描已超过 48 小时/);
  assert.match(render({scan:null, updated:fresh}), /缺少有效的市场扫描时间/);
  assert.doesNotMatch(render({scan:fresh, updated:old}), /游戏内核对报价/);
  assert.doesNotMatch(render({scan:old, last:null, avg:9000}), /游戏内核对报价/);
});

test('F3 按当前模式单列仪式圈基准价，不受购买限制影响，不替代成交价', () => {
  const summary = loadPriceSummary();
  const popup = loadPopup();
  const item = { id: 'sample', name: '配件', minFlea: 35,
    p: { regular: { base: 51000 }, pve: { last: 12345, avg: 12500, base: 72000 } } };
  const emit = (mode, display = { ritual: true }, data = item) => {
    popup.emit({ name: data.name, match: summary(data, mode), mode, display });
    return popup.rows();
  };
  const regular = emit('regular', { ritual: true, fleaProfit: false });
  assert.match(regular, /跳蚤价<.*?>无<.*仪式圈基准价<.*₽ 51,000/);
  assert.equal(regular.match(/₽/g).length, 1);
  const primary = emit('pve', { ritual: true, primary: 'ritual' });
  assert.match(primary, /^<div class="row ritual primary">.*仪式圈基准价<.*₽ 72,000.*跳蚤价.*₽ 12,345/);
  assert.doesNotMatch(emit('pve', { ritual: false }), /仪式圈|72,000/);
  assert.doesNotMatch(emit('pve', {}), /仪式圈|72,000/);
  popup.emit({ name: item.name, match: summary(item, 'regular') });
  assert.doesNotMatch(popup.rows(), /仪式圈|51,000/);
  assert.match(emit('pvps'), /仪式圈基准价<.*>暂无</);
  for (const base of [0, -1, null, Infinity]) {
    assert.match(emit('pve', { ritual: true }, { ...item, p: { pve: { base } } }), /仪式圈基准价<.*>暂无</);
  }
  const key = emit('regular', { ritual: true, primary: 'ritual' }, { ...item, types: ['keys'] });
  assert.match(key, /仪式圈<.*不适用于普通献祭/);
  assert.doesNotMatch(key, /51,000|仪式圈基准价|ritual primary/);
  popup.emit({ name: '', match: summary(item, 'regular'), display: { ritual: true } });
  assert.doesNotMatch(popup.rows(), /仪式圈/);
});

test('布洛芬无需求仍标红，M856 展示 25 级和维和者信任度，任务条件随报价更新', () => {
  const { fleaAccess } = require('../src/item-demand');
  const purchase = require('../src/backpack-purchase');
  const economy = require('../data/economy-dump.json');
  const summary = loadPriceSummary();
  const popup = loadPopup();
  function render(item, pmcLevel) {
    popup.emit({ name: item.name, match: summary(item, 'regular'),
      needs: { rows: [], flea: fleaAccess(item, pmcLevel, false) } });
    return popup.rows();
  }
  const ibu = economy.items.find(x => x.short === '布洛芬');
  const locked = render(ibu, 17);
  assert.match(locked, /class="flea-locked">Lv 20 · 跳蚤未解锁/);
  assert.match(main, /\.flea-locked \{ color: #f87171/);
  assert.doesNotMatch(locked, /自留/);
  assert.doesNotMatch(render(ibu, 20), /flea-locked/);
  const ammo = economy.items.find(x => x.short === 'M856');
  const rows = render(ammo, 17);
  assert.match(rows, /Lv 25/);
  assert.match(rows, /维和者.*信任度 I/);
  assert.doesNotMatch(rows, /不可交易|无法上架/);
  assert.equal(fleaAccess({ ...ammo, fleaAllowed: false }, 30).blocked, true);
  const offer = { t: 'trader', level: 3, taskUnlock: 'task', p: 500 };
  assert.equal(purchase.purchaseConditions(offer, () => '前置'), '信任度 III · 完成「前置」');
  const bomber = economy.items.find(x => x.short === 'Bomber');
  assert.equal(summary(bomber, 'pve').buy[0].conditions, '信任度 II · 接取「任务<一>」');
});

test('F3 参考价、零报价和普通需求不显示带√数量', () => {
  const popup = loadPopup();
  popup.emit({ name: '物品', itemId: 'i', match: { offers: 0, referenceBuy: 100, referenceSell: 110 },
    needs: { inventory: { total: 3, fir: 1, totalRequired: 4, firRequired: 0, remaining: 1 } } });
  assert.match(popup.rows(), /报价 0.*₽ 100 \/ 110/);
  assert.match(popup.rows(), /收集 3 \/ 4.*还缺 1/);
  assert.doesNotMatch(popup.rows(), /√/);
  assert.equal(popup.el('inventory-fir').textContent, '');
});

test('价格口径：只用有效最低价或均价，禁售和零挂单不能拿残留报价兜底', () => {
  const summary = loadPriceSummary();
  const price = (p, extra = {}) => summary({ id:'item', p:{ pve:p }, ...extra }, 'pve');
  const q = { last:9000, avg:8000, base:3000 };
  assert.equal(price(q).flea, 9000);
  assert.equal(price({ ...q, last:-5 }).flea, 8000);
  assert.equal(price({ base:3000 }).flea, null);
  assert.equal(price({ ...q, offers:0 }).flea, null);
  assert.equal(price({ ...q, offers:0 }).avg24, 8000);
  assert.equal(price(q, { types:['noFlea'] }).flea, null);
  assert.equal(price(q, { types:['noFlea'] }).avg24, null);
  assert.equal(price(q, { types:['ammo','noFlea'], minFlea:25 }).flea, 9000);
  assert.equal(price({ ...q, currency:'USD' }).flea, null);
});

test('浮窗真跑：没有跳蚤报价和仪式圈数据时显示「无」，不出现任何 ₽ 数字', () => {
  const popup = loadPopup();
  popup.emit({
    text: '某任务物品', name: '某任务物品',
    match: { flea: null, avg24: null, sell: [], buy: [], mode: 'regular' },
    priceAt: null, priceClock: '',
  });
  const html = popup.rows();
  assert.match(html, /跳蚤价/, '认到物品却没有「跳蚤价」这一行');
  assert.match(html, />无<\/span>/, '没成交价时没写「无」');
  assert.ok(!html.includes('₽'), `不该出现任何价格数字，实际：${html}`);
  assert.ok(!html.includes('未匹配到物品'), '认到了物品却被说成"未匹配"');
});

test('浮窗真跑：有成交价时照常显示数字（别把正常情况也写成「无」）', () => {
  const popup = loadPopup();
  popup.emit({
    text: '显卡', name: '显卡',
    match: { flea: 12345, avg24: 12000, sell: [{ name: '跳蚤商人', p: 9000 }], buy: [{ name: 'Mechanic', p: 8000 }] },
    priceAt: '2026-11-03T05:40:00.000Z', priceClock: '13:40',
  });
  const html = popup.rows();
  assert.match(html, /₽ 12,345/, '跳蚤价没渲染');
  assert.ok(!html.includes('>无<'), '有价时不该出现「无」');
  assert.match(html, /收购价 · 跳蚤商人/, '商人收购那行没显示');
  assert.match(html, /24h均价/, '24h 均价没显示');
});

test('浮窗真跑：没认到物品 → 只显示「未匹配到物品」，不摆空的价格行', () => {
  const popup = loadPopup();
  popup.emit({ text: '一串乱码', name: '', match: {}, priceAt: null, priceClock: '' });
  const html = popup.rows();
  assert.match(html, /未匹配到物品：「一串乱码」/);
  assert.ok(!html.includes('跳蚤价'), '没认到物品却渲染了价格行');
});

test('「无」的样式：灰、比价格小一号，并说明原因', () => {
  const css = main.match(/\.row\.flea \.v\.none-v \{[^}]*\}/);
  assert.ok(css, '没有 .row.flea .v.none-v 样式');
  assert.match(css[0], /color:\s*#7c8595/, '「无」不是灰色（别跟金黄色价格混在一起）');
  assert.match(css[0], /font-size:\s*13px/, '「无」的字号应该比价格（15px）小一号');
  assert.match(main, /title="暂无跳蚤成交价，交易条件见下方等级/,
    '「无」没有说明原因（玩家会以为是数据没抓到）');
});

test('高度估算：跳蚤价那一行按"认到物品"算，不按有没有价算', () => {
  const fn = main.slice(main.indexOf('function ocrPriceHeight'), main.indexOf('function showOcrPriceWin'));
  const height = new Function(fn + '\nreturn ocrPriceHeight;')();
  const sample = { name: '配件', match: { avg24: 100, offers: 1, ritual: { base: 200 } } };
  assert.equal(height(sample), height({ ...sample, display: { ritual: false } }));
  assert.ok(height({ ...sample, display: { ritual: true } }) >= height(sample) + 22);
  assert.match(fn, /const matched = !!\(payload && payload\.name\);/, '高度估算没按是否认到物品判断');
  assert.match(fn, /if \(matched\) h \+= 24;/, '跳蚤价行（含"无"）没算 24px');
  assert.match(fn, /else h \+= 20;/, '没认到物品时没给"未匹配"那一行留高度');
  assert.ok(!/if \(!rows && m\.flea == null\)/.test(fn), '还留着旧的"没价才加一行"逻辑（会重复算）');
});

test('文案：最高卖价 → 收购价', () => {
  const popup = loadPopup();
  popup.emit({
    text: '显卡', name: '显卡',
    match: { flea: 100, sell: [{ name: 'Therapist', p: 5000 }] }, priceAt: null, priceClock: '',
  });
  assert.match(popup.rows(), /收购价 · Therapist/, '浮窗里没改成「收购价」');
  assert.ok(!/最高卖价/.test(main), 'main.js 里还有「最高卖价」残留');
  const html = read('renderer/map.html');
  assert.ok(!/最高卖价/.test(html), '设置页的快捷键说明里还有「最高卖价」');
  assert.match(html, /查跳蚤价 \/ 24h 均价 \/ 收购价 \/ 商人售价/, '设置页说明没同步成「收购价」');
});

test('行序：跳蚤价 → 24h均价 → 收购价 → 商人售价', () => {
  const popup = loadPopup();
  popup.emit({
    display: { primary: 'flea' },
    text: '显卡', name: '显卡',
    match: { flea: 12345, avg24: 12000, sell: [{ name: 'Therapist', p: 9000 }], buy: [{ name: 'Mechanic', p: 8000 }] },
    priceAt: null, priceClock: '',
  });
  const html = popup.rows();
  const at = (s) => {
    const i = html.indexOf(s);
    assert.ok(i >= 0, `浮窗里没有「${s}」`);
    return i;
  };
  const flea = at('跳蚤价');
  const avg = at('24h均价');
  const sell = at('收购价');
  const buy = at('商人售价');
  assert.match(html, /商人售价 · Mechanic<\/span><span class="v">₽ 8,000/);
  assert.ok(flea < avg, '跳蚤价应该在 24h均价 前面');
  assert.ok(avg < sell, '24h均价 应该排在 收购价 前面（两个口径挨着放，商人价靠后）');
  assert.ok(sell < buy, '收购价应该在 商人售价 前面');
});

test('双用途物品切换显示类别，开门提示不重复计入上交数量', () => {
  const popup = loadPopup();
  const payload = { name:'测试钥匙', needs:{rows:[{kind:'task',category:'plain',opensDoor:true,count:1,text:'双用途示例',questId:'q'}]} };
  popup.emit({ ...payload, display:{plain:false} });
  assert.match(popup.rows(), />任务开锁<.*双用途示例/);
  assert.doesNotMatch(popup.rows(), /双用途示例 ×/);
  popup.emit({ ...payload, display:{plain:false,key:false} });
  assert.doesNotMatch(popup.rows(), /双用途示例/);
  popup.emit({ ...payload, display:{key:false} });
  assert.match(popup.rows(), /双用途示例 ×1/);
});

test('F3 记忆需求排序时保留筛选和原始跳转，不重写缓存行', () => {
  const popup = loadPopup();
  const needs = {rows:[{kind:'task',category:'pool',questId:'p',text:'候选',count:5},
    {kind:'task',questId:'q',text:'任务乙',count:2},{kind:'hideout',moduleId:'water',text:'水站',count:3}]};
  popup.emit({name:'物品',needs,display:{order:'count', pool:false}});
  assert.match(popup.rows(), /data-jump="2".*水站.*data-jump="1".*任务乙/);
  assert.doesNotMatch(popup.rows(), /候选/);
  assert.equal(needs.rows[0].questId,'p');
});

test('F3 单独显示队友藏身处，区分已核对缺口和未知库存，并转义昵称', () => {
  const popup = loadPopup();
  const payload = {name:'零件',match:{flea:10},needs:{rows:[
    {kind:'hideout',text:'本人仓库',moduleId:'stash'},
    ...[true,false].map(known=>({kind:'hideout',category:'peerHideout',peer:true,known,count:2,text:'<乙> · 安保 Lv2',moduleId:'security'})),
  ]}};
  popup.emit({...payload,display:{hideout:false,peerHideout:true,peers:false}});
  assert.match(popup.rows(),/队友设施/);
  assert.match(popup.rows(),/缺 ×2/);
  assert.match(popup.rows(),/需 ×2/);
  assert.doesNotMatch(popup.rows(),/本人仓库|<乙>/);
  popup.emit({...payload,display:{peerHideout:false}});
  assert.match(popup.rows(),/本人仓库/);
  assert.doesNotMatch(popup.rows(),/队友设施/);
});

test('开锁库存只标明已有，关闭提示后不残留需求，双用途仍提示上交', () => {
  const popup = loadPopup();
  const payload = {name:'钥匙',needs:{rows:[{kind:'task',text:'开门任务',questId:'q',category:'key',count:1,
    doorStatus:{owned:true,label:'仓库已有'}}]}};
  popup.emit(payload);
  assert.match(popup.rows(),/任务开锁.*开门任务.*仓库已有/);
  assert.doesNotMatch(popup.rows(),/建议留|开门任务 ×/);
  popup.emit({...payload,display:{key:false}});
  assert.doesNotMatch(popup.rows(),/仓库已有|开门任务/);
});

test('收集条优先填带勾段，多余带勾可用于不限段，不以普通库存补勾',()=>{
  const popup = loadPopup();
  function draw(total, fir) {
    const remaining = Math.max(0,5-total,2-fir);
    popup.emit({ name:'物品', itemId:'i', match:{sell:[{name:'医生',level:3,payRate:55,p:3000}]},
      needs:{inventory:{total,fir,totalRequired:5,firRequired:2,remaining}} });
    return popup.rows();
  }
  assert.match(draw(2,1),/收集 2 \/ 5.*还缺 3.*flex:2.*width:50%.*flex:3.*带√ 1 \/ 2.*不限 1 \/ 3/);
  assert.match(draw(8,0),/收集 3 \/ 5.*还缺 2.*带√ 0 \/ 2.*不限 3 \/ 3/);
  assert.match(draw(5,5),/已集齐.*带√ 2 \/ 2.*不限 3 \/ 3/);
  assert.doesNotMatch(popup.rows(),/基础报价|55%|3 级|共需/);
});

test('F3 精简首行先显示本人需求，数量与带勾等排序仅在同一组内生效，跳转仍指向原行', () => {
  const popup = loadPopup();
  const needs = { inventory: { totalRequired:1, total:0, fir:0, remaining:1 }, rows: [
    {kind:'task',peer:true,category:'peers',text:'队友收集',count:10,questId:'other',fir:true},
    {kind:'hideout',peer:true,category:'peerHideout',text:'队友设施',count:8,moduleId:'stash'},
    {kind:'task',text:'自己收集',count:1,questId:'me'},
  ] };
  for (const order of [undefined,'count','fir','task','hideout']) {
    popup.emit({name:'物品',needs,display:{compact:true,brief:{needs:1},order,peers:true,peerHideout:true}});
    assert.match(popup.rows(), /data-jump="2"[^>]*>.*自己收集.*data-jump="[01]"/);
    assert.equal(needs.rows[0].peer,true);
  }
});
