'use strict';

// 在后台线程里按模式建索引。估计目标物品时始终留出自己的当前挂单，避免用答案预测答案。
const { blockedOnFlea, fleaDiscount, trustedSource, snapshotOffer, listingOutcome, fleaProfit, vendorParity, priorScans } = require('../renderer/common/flea-market');
const { traderName } = require('../renderer/common/display-names');
const { bestTraderOffer } = require('../renderer/common/trader-payout');
const { facilities, operatingUse, ritualCount, ritualLabel } = require('../renderer/common/market-demand');
const { hideoutName } = require('./hideout-names');
const { priceReport } = require('./price-report');
const {stableEstimator} = require('./stable-price');
const {indexTaskMaterials} = require('./task-materials');
const {indexKeyEconomy} = require('./key-economy');
const { rankSupply,checkRecipes } = require('./price-brief');
const EMPTY = Object.freeze([]);
const positive = n => Number.isSafeInteger(n) && n > 0;
const rub = n => Math.round(n).toLocaleString('zh-CN') + ' ₽';
const day = t => (t || '').slice(0, 10);
const sum = a => a.reduce((x,y) => x + y, 0);
const percent = ratio => (ratio >= 1 ? '+' : '') + ((ratio - 1) * 100).toFixed(1) + '%';
function quantile(values, fraction) {
  const a = [...values].sort((x,y) => x-y);
  const pos = (a.length - 1) * fraction, lo = Math.floor(pos);
  return a[lo] + ((a[lo+1] ?? a[lo]) - a[lo]) * (pos-lo);
}

// 同商人同产物可能有多个互斥的报价单。逐个输入取最高单次用量，绝不把不同方案相加。
function recipeGroups(rows) {
  const groups = new Map();
  for (const [kind, vendor, level, output, units, materials, taskUnlock, recipeId, duration] of rows) {
    if (!output || !positive(units)) continue;
    const key = JSON.stringify([kind, vendor, level, output, units]);
    if (!groups.has(key)) groups.set(key, { kind, vendor, level, output, units, inputs:new Map(), variants:new Map(), unlocks:new Map(), offers:new Map() });
    const group = groups.get(key), amounts = new Map();
    for (const [id,count] of materials) {
      // 集水器生产纯净水按滤芯耐久扣除，允许不足一件的消耗。
      if (id && Number.isFinite(count) && count > 0 && count <= Number.MAX_SAFE_INTEGER) amounts.set(id, (amounts.get(id) || 0) + count);
    }
    if (!amounts.size) continue;
    const signature = JSON.stringify([...amounts].sort());
    group.variants.set(signature, amounts);
    if (!group.offers.has(signature)) group.offers.set(signature, []);
    group.offers.get(signature).push({recipeId, taskUnlock, duration});
    if (!group.unlocks.has(signature) || taskUnlock === null) group.unlocks.set(signature,taskUnlock);
    for (const [id,n] of amounts) group.inputs.set(id, Math.max(n, group.inputs.get(id) || 0));
  }
  return groups;
}

const { christmasTreeStationId, christmasGate } = require('../renderer/common/christmas-rules');

function currentRecipes(market, mode) {
  const rows = [];
  const tree = christmasTreeStationId(market, mode);
  for (const [type,key] of [['trade','barters'], ['craft','crafts']]) {
    for (const r of market?.[key] || []) {
      if (r.mode !== mode || r.reward?.length !== 1) continue;
      const task = tree && r.stationId === tree ? christmasGate(r, mode).taskUnlock : r.taskUnlock;
      rows.push([type, r.traderId || r.stationId, r.level, r.reward[0].item, r.reward[0].count,
        (r.require || []).filter(n => !n.tool).map(n => [n.item, n.count]),task,r.id,r.duration]);
    }
  }
  return rows;
}

function vendorInfo(p, status, mode, traders) {
  const best = bestTraderOffer(p, status, mode, traders);
  return { sell:best?.p || 0, buyer:best?.t, buyerLevel:best?.level, buy:!!p?.buy?.some(r => positive(r.p)) };
}

// 不同商人的忠诚度可能改变出价顺序。精简时仍要保留各家原始报价，不能先选一级最高价。
function compactEconomy({ source, fetchedAt, traders, items, keys }) {
  function price(p) {
    if (!p) return p;
    const { base, last, avg, offers, scan, low24, high24, currency, scanHistory, buy, sell } = p;
    return { base, ...(p.feeBase && {feeBase:p.feeBase}), last, avg, offers, scan, low24, high24, currency, scanHistory, buy, sell,
      ...(p.wikiFlea?.offers != null ? { wikiFlea:{ offers:p.wikiFlea.offers } } : {}) };
  }
  const compact = { source, fetchedAt, traders, keys:keys?.map(({id,uses})=>({id,uses})), items:items.map(item => {
    const { id, name, short, nameEn, types, cat, propsType, canSacrifice, minFlea, fleaAllowed, p } = item;
    return { id, name, short, nameEn, types, cat, propsType, painkiller:item.painkiller, canSacrifice, minFlea, fleaAllowed,
      p:{ regular:price(p?.regular), pve:price(p?.pve), pvps:price(p?.pvps) } };
  }) };
  require('../renderer/common/ammo-pack-bases').applyAmmoPackBases(compact.items);
  return compact;
}

function buildPriceModel({economy, market, requirements, baseline, supply}, mode, status, stablePremium = 0) {
  const rows = new Map();
  const name = id => rows.get(id)?.item.name || '未收录物品';
  const short = id => {
    const s = rows.get(id)?.item.short;
    return s && /[\u3400-\u9fff]/.test(s) ? s : name(id);
  };
  const sourceOK = trustedSource(economy.source);
  const rubles = sourceOK && ['regular','pve'].includes(mode);
  const historic = rubles && baseline?.schema === 1 && baseline.source === 'json.tarkov.dev'
    && Date.parse(economy.fetchedAt) >= Date.parse(baseline.s2?.economyAt);
  const calibration = historic && baseline.reference?.[mode];
  const season = Number.isInteger(baseline?.season) ? baseline.season : 2;
  const current = recipeGroups(currentRecipes(market, mode));
  const comparable = historic && trustedSource(market?.source) && Array.isArray(baseline.inputs?.[mode]) &&
    Date.parse(market?.fetchedAt) >= Date.parse(baseline.s2?.marketAt) &&
    ['barters','crafts'].every(k => market?.[k]?.some(r => r.mode === mode));
  const prior = recipeGroups(comparable ? baseline.inputs[mode] : []);
  const building = facilities(market);
  const taskTable = requirements?.modes?.[mode];
  for (const item of economy.items) {
    const id = item.id, p = item.p?.[mode];
    const q = sourceOK && snapshotOffer(item,mode,economy.fetchedAt) ? p : null;
    const old = historic && baseline.prices?.[id]?.[mode === 'regular' ? 0 : 1];
    const vendor = vendorInfo(p,status,mode,economy.traders);
    const tasks = taskTable?.[id]?.filter(r => positive(r.count)) || EMPTY;
    const upgrades = building.upgrades.get(id) || EMPTY;
    const direct = tasks.reduce((n,r) => r.foundInRaid ? n : n + r.count, 0);
    const construction = upgrades.reduce((n,r) => r.fir ? n : n + r.count, 0);
    // 每次重算都用同一批参照品。商品本身仍要从同类、同单和用途预算里排除。
    const frozen = calibration?.[id];
    const reference = calibration ? (positive(frozen?.[0]) && positive(frozen?.[1]) &&
      frozen[1] === p?.base && !blockedOnFlea(item) && (!p.currency || p.currency === 'RUB') ? frozen[0] : null) : q?.last;
    rows.set(id, { id, item, q, reference, old:positive(old) ? old : null, ...vendor,
      actions:EMPTY, sources:[], trade:0, craft:0, supply:0, tasks, direct, facilities:construction, upgrades,
      operating:operatingUse(id, mode, building), ritual:ritualCount(item, mode, building) });
  }
  indexKeyEconomy(rows,economy.keys,mode,rubles);
  if (rubles) { rankSupply(rows,supply); checkRecipes(rows,mode,current); }
  for (const key of new Set([...prior.keys(),...current.keys()])) {
    const before = prior.get(key), after = current.get(key), group = after || before;
    if (after && rows.has(group.output)) {
      const product = rows.get(group.output);
      product.supply++;
      product.sources.push(after);
    }
    const inputs = new Set([...(before?.inputs.keys() || []), ...(after?.inputs.keys() || [])]);
    for (const id of inputs) {
      const row = rows.get(id);
      if (!row) continue;
      const a = comparable ? (before?.inputs.get(id) || 0) : null, b = after?.inputs.get(id) || 0;
      const uncertain = !after || (row.dispute?.product === group.output && row.dispute.vendor === group.vendor);
      row[group.kind] += b;
      if (!row.actions.length) row.actions = [];
      row.actions.push({ group, before, after, a, b, uncertain, change:a == null || uncertain ? 0 : b-a });
    }
  }
  indexTaskMaterials(rows);
  const pool = [];
  for (const r of rows.values()) {
    if (r.actions.length > 1) r.actions.sort((x,y) => Math.abs(y.change)-Math.abs(x.change) || y.b-x.b);
    if (!rubles || blockedOnFlea(r.item)) continue;
    r.previous = r.actions.reduce((n,x) => n + (x.uncertain ? x.b : x.a || 0), 0);
    r.growth = comparable ? Math.log1p(r.trade+r.craft) - Math.log1p(r.previous) : 0;
    // 同样的售价，基准价越低越容易被手续费吃掉。用历史挂价衡量这个差异，留出本品现价。
    const base = r.item.p?.[mode]?.base;
    r.premium = r.old && positive(base) ? Math.log(r.old/base) : null;
    // 设施运行只区分有无，献祭以同种凑档所需件数的倒数衡量可替代性。都不虚构使用次数或加价。
    r.features = [Math.log1p(r.trade), Math.log1p(r.craft), Math.log1p(r.direct), Math.log1p(r.facilities),
      Math.log1p(r.supply), r.growth, Math.log1p(r.indirect), Number(!!r.operating), r.ritual ? 1 / r.ritual : 0];
    if (r.q) pool.push(r);
  }

  // 比较跨季整体变化时，排除基准价改变、配方改变、买卖稀疏的交换物。仅用于解释行情。
  const basket = comparable ? pool.filter(r => r.old && positive(r.q.base) && r.q.offers >= 5 &&
    r.item.types?.includes('barter') && baseline.basket?.[mode]?.[r.id] === r.q.base &&
    !baseline.recipes?.[mode]?.changes?.[r.id] && !r.actions.some(a => a.change)) : [];
  basket.sort((a,b) => a.q.last/a.old - b.q.last/b.old);
  function marketIndex(excludeId) {
    const skip = basket.findIndex(r => r.id === excludeId);
    const count = basket.length - Number(skip >= 0);
    if (count < 20) return null;
    const at = i => {
      const row = basket[i + Number(skip >= 0 && i >= skip)];
      return row.q.last/row.old;
    };
    return { count, ratio:(at((count-1) >> 1) + at(count >> 1))/2 };
  }

  // 同类先建倒排索引。只保留当前最近的 15 件，距离相同用原始快照顺序打破平局。
  const categories = new Map(), types = new Map();
  function index(map, key, row) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  let order = 0;
  for (const row of rows.values()) {
    if (!row.reference || !row.features) continue;
    row.order = order++;
    if (row.item.cat) index(categories, row.item.cat, row);
    for (const t of row.item.types || EMPTY) if (t !== 'noFlea') index(types, t, row);
  }

  function nearest(row, anchor, useHistory) {
    const seen = new Set(), nearest = [];
    function consider(group) {
      for (const p of group || EMPTY) {
        const base = useHistory ? p.old : p.sell;
        if (!base || p.id === row.id || base > anchor*5 || base < anchor/5 || seen.has(p)) continue;
        seen.add(p);
        const category = row.item.cat && row.item.cat === p.item.cat;
        const premium = row.premium != null && p.premium != null ? Math.abs(row.premium - p.premium) : 0;
        const vendor = useHistory && row.sell && p.sell ? Math.abs(Math.log(row.sell/p.sell)) : 0;
        let features = 0;
        for (let i = 0; i < row.features.length; i++) features += Math.abs(row.features[i]-p.features[i]);
        const d = premium + vendor + Math.abs(Math.log(base/anchor)) + (category ? 0 : 1) + Number(row.buy !== p.buy) + features;
        let pos = nearest.length;
        while (pos && (nearest[pos-1].d > d || (nearest[pos-1].d === d && nearest[pos-1].p.order > p.order))) pos--;
        if (pos >= 15) continue;
        nearest.splice(pos, 0, { p, d });
        if (nearest.length > 15) nearest.pop();
      }
    }
    consider(categories.get(row.item.cat));
    for (const t of row.item.types || EMPTY) consider(types.get(t));
    return nearest.map(x => x.p);
  }

  // 用其他同种凑档方案给出替代预算。只在说明中对比行情，不参与预测或假设奖励。
  const alternatives = pool.filter(r => r.ritual && r.q.offers >= 5 && r.q.last >= r.q.base * .1 &&
    Number.isInteger(r.item.minFlea) && r.item.minFlea >= 0 && r.item.minFlea < 99)
    .sort((a,b) => a.ritual*a.q.last - b.ritual*b.q.last).slice(0,2);
  const alternativeFor = id => alternatives.find(r => r.id !== id);

  // 同一报价单里一并增加或减少的材料，往往承受相近的需求变化。不能混入另一种替代配方。
  function companions(row, action) {
    // 需求分散在十几种兑换时，最大的一张单不能代表整件物品。
    if (!row.old || !action?.change || Math.abs(action.change)*2 < sum(row.actions.map(x => Math.abs(x.change)))) return [];
    const found = new Map(), { before, after, change } = action;
    const side = change > 0 ? after : before;
    for (const materials of side.variants.values()) {
      if (materials.get(row.id) !== side.inputs.get(row.id)) continue;
      for (const id of materials.keys()) {
        const other = rows.get(id);
        if (id === row.id || !other?.reference || !other.old) continue;
        const diff = (after?.inputs.get(id) || 0) - (before?.inputs.get(id) || 0);
        if (diff * change > 0) found.set(id, other);
      }
    }
    return [...found.values()];
  }

  function baselineFor(row, fixed = false) {
    const p = row.item.p?.[mode];
    if (!rubles || blockedOnFlea(row.item) || p?.currency && p.currency !== 'RUB') return null;
    const links = companions(row, row.actions[0]);
    const linked = links.length >= 2;
    const useHistory = !!row.old;
    const anchor = useHistory ? row.old : row.sell;
    if (!anchor) return null;
    let peers = links;
    if (!linked) {
      // 同类样本优先，按价格量级、批量消耗、一次性交付和获取渠道筛选最相近的 15 件。
      peers = nearest(row, anchor, useHistory);
      if (peers.length < 5) return null;
    }
    const scale = p => anchor / (useHistory ? p.old : p.sell);
    const values = peers.map(p => p.reference*scale(p));
    // 只扩大到可核对的 24h 挂单范围，不把两种市场样本的四分位当成统计置信度。
    const band = side => peers.map(p => {
      if (calibration) return p.reference * scale(p);
      const q = p.q;
      return (positive(q.low24) && positive(q.high24) && q.low24 <= q.high24 ? q[side] : q.last) * scale(p);
    });
    const peerMid = Math.round(quantile(values,.5));
    // 同单材料的结构性变动优先。其他商品在对数价格上给同类与近期历史各一半权重。
    // 截止时间不能由本品现价决定，剔除本次及未来扫描，图表的 updated 时间无效。
    const end = Date.parse(p?.scan);
    const scans = !fixed && !linked && end <= Date.parse(economy.fetchedAt) && end >= Date.parse(economy.fetchedAt)-48*3600000
      ? priorScans([historic && baseline.history?.[mode]?.[row.id], ...(Array.isArray(p.scanHistory) ? p.scanHistory : [])], p.base, end)
      : [];
    const recent = scans.length ? quantile(scans.map(s => s[1]),.5) : null;
    const mid = recent ? Math.round(Math.sqrt(peerMid * recent)) : peerMid;
    const low = Math.max(1,Math.round(Math.min(quantile(values,.25),quantile(band('low24'),.25))));
    const high = Math.round(Math.max(quantile(values,.75),quantile(band('high24'),.75)));
    if (!positive(peerMid) || !positive(mid) || !positive(high)) return null;
    const note = linked ? (peers.length < 5 ? '样本较少，' : '') + '同一方案用量同向变化的材料 ' + peers.map(p => short(p.id) + ' ' + percent(p.reference/p.old)).join('、')
      : '同类 ' + peers.length + ' 件，按消耗量、供给渠道、回收价' +
        (row.premium == null ? '匹配' : '和历史挂价相对基准价的倍数匹配');
    return {low:Math.min(low,mid),mid,high:Math.max(high,mid),peerLow:low,peerHigh:high,peerMid,recent,scans:scans.length,currency:'RUB', note, peers:peers.length, linked,
      basis: (useHistory ? 'S'+(season-1)+' 挂单 × 参照品跨季价格比中位数' : '回收价 × 参照品挂单与回收价比值中位数') +
        (recent ? '，得 ' + rub(peerMid) + '。再与近 7 天 ' + scans.length + ' 次历史扫描的中位价 ' + rub(recent) + ' 取几何平均' : '') +
        (calibration ? '。按本季固定参照品的中间一半取区间，未用本品当前价。' : '。区间参考中间一半样本与 24 小时波动，未用本品当前价。')};
  }
  const model = {rows, baselineFor, marketIndex, alternativeFor, name, short, comparable, historic, mode, economy, market, baseline, season, calibration, supply, stablePremium};
  model.stableFor = stableEstimator(model);
  return model;
}

function describePrice(model, itemId, community = true, intelligence = 0, management = 0, access) {
  const { rows, baselineFor, name, short, mode, economy, market, baseline } = model;
  const row = rows.get(itemId);
  if (!row) return null;
  const seller = group => group.kind === 'craft' ? '制作' : traderName(group.vendor, economy.traders?.[group.vendor]?.name || '商人', community);
  const label = g => seller(g) + (g.level ? ' Lv.' + g.level : '') + ' · ' + name(g.output);
  const details = [], estimate = baselineFor(row);
  const top = row.actions[0];
  const add = (str) => details.push(str);
  let summary;
  if (top) {
    const {group, a, b, change} = top;
    const title = name(group.output);
    const reason = seller(group) + (group.kind === 'craft' ? '' : '换 ') + (title.length > 16 ? title.slice(0,15) + '…' : title);
    summary = top.uncertain ? reason + '，' + (row.dispute ? '材料待核实' : '本期快照未收录')
      : change ? reason + '，快照用量 ' + a + ' → ' + b
      : reason + '，每次需 ' + b + ' 件';
    const trades = row.actions.filter(x => x.group.kind === 'trade');
    const previous = trades.filter(x => x.a > 0).length, active = trades.filter(x => x.b > 0).length;
    if (model.comparable && previous !== active && !top.uncertain) {
      const count = '兑换用途 ' + previous + ' → ' + active + ' 项';
      if (Math.abs(change)*2 < sum(trades.map(t => Math.abs(t.change)))) summary = count + (active > previous ? '，更多配方需要它' : '，本期收录较少');
      add(count + '。同商人、同等级、同产物的方案取单次最高用量。');
    }
    for (const x of row.actions.slice(0,3)) {
      add(label(x.group) + (x.uncertain ? (row.dispute ? '，材料待核实' : '，本期快照未收录') : x.change ? '，S' + (model.season-1) + ' ×' + x.a + ' → S' + model.season + ' ×' + x.b : '，每次最多用 ' + x.b + ' 件'));
    }
    if (change < 0 && top.after?.variants.size) {
      const alternatives = [...top.after.variants.values()].filter(m => !m.has(itemId))
        .map(m => [...m].map(([id,n]) => short(id) + ' ×' + n).join(' + '));
      if (alternatives.length) add('当前其他方案（任选一组）　' + alternatives.slice(0,3).join(' 或 '));
    }
  } else if (row.key?.loot) summary = row.key.loot.room+' · 单次搜刮参考 '+rub(row.key.loot.perUse);
  else if (row.key?.tasks.length) summary = '开门关联 '+row.key.tasks.length+' 个任务';
  else if (row.key) summary = row.key.unlimited ? '不限开启次数' :
    row.key.uses ? '满耐久可用 '+row.key.uses+' 次' : '开门次数未收录';
  else if (row.operating) summary = row.operating + '（SPT 参考）';
  else if (row.direct || row.facilities) {
    summary = [row.direct && '任务消耗 ×' + row.direct, row.facilities && '设施升级消耗 ×' + row.facilities].filter(Boolean).join('，');
  } else if (row.tasks.length || row.upgrades.length) {
    summary = '任务或升级须战局中找到，跳蚤购入无法满足';
  } else if (row.supply || row.buy) {
    const seller = row.item.p?.[mode]?.buy?.filter(o=>positive(o.p) && (!o.currency || o.currency === 'RUB')).sort((a,b)=>a.p-b.p)[0];
    summary = [seller && traderName(seller.t,economy.traders?.[seller.t]?.name || '商人',community) +
      (seller.level ? ' ' + seller.level + ' 级' : '') + ' · ' + rub(seller.p), row.supply && '有 ' + row.supply + ' 种制作或兑换来源'].filter(Boolean).join('，');
  } else if (blockedOnFlea(row.item)) summary = '不可上跳蚤，参考商人回收价';
  else if (row.ritual) summary = ritualLabel(row.ritual);
  else if (row.sell && row.q && Math.abs(row.q.last / row.sell - 1) <= .1) summary = '挂单接近商人回收价';
  else if (row.q) summary = '快照有 ' + row.q.offers + ' 个挂单，未收录集中消耗用途';
  else if (row.sell) summary = '缺少可比挂单，可参考商人回收价';
  else if (model.stableFor(row)) summary = '参考同类物品与供需';
  else return null;
  const { level:rate, extra } = fleaDiscount(intelligence, management);
  const report = priceReport(model,row,estimate,community,rate,extra,access);
  const listing = row.q && listingOutcome(row.q.feeBase ?? row.q.base,row.q.last,rate,extra);
  const parity = listing && vendorParity(row.q.feeBase ?? row.q.base,row.sell,rate,extra);
  const advantage = listing && row.sell ? listing.net - row.sell : null;
  const vendor = parity ? { parity, sell:row.sell, net:listing.net, difference:advantage, level:rate } : null;
  const highFee = listing && listing.fee >= listing.price*.25;
  if (highFee) {
    const peak = fleaProfit(row.q.feeBase ?? row.q.base,row.sell,intelligence,management);
    const discount = rate ? '情报中心 3 级减免 30%' : '无情报中心减免';
    if (peak) {
      const trend = row.actions.filter(x => x.group.kind === 'trade');
      const a = trend.filter(x => x.a > 0).length, b = trend.filter(x => x.b > 0).length;
      const hint = model.comparable && a !== b ? '兑换 ' + a + '→' + b + ' 项' : '基准价 ' + rub(row.q.feeBase ?? row.q.base);
      summary = hint + (listing.net < 0 ? '，最低挂价成交也亏 ' + rub(-listing.net)
        : listing.price > peak.price ? '，最低挂价已过净到手峰值' : '，手续费占最低挂价 ' + Math.round(100*listing.fee/listing.price) + '%');
      const multiple = listing.price / (row.q.feeBase ?? row.q.base);
      const ratio = multiple >= 2 ? '，最低挂价是基准价的 ' + (+multiple.toFixed(1)) + ' 倍' : '';
      details.unshift('基准价 ' + rub(row.q.feeBase ?? row.q.base) + ratio + '。假设成交，挂 ' + rub(listing.price) + ' 扣费 ' + rub(listing.fee) +
        '，到手 ' + rub(listing.net) + '。', '约挂 ' + rub(peak.price) + ' 时单件到手最高 ' + rub(peak.net) +
        '，再涨价反而少赚。按中文 Wiki 公式估算，' + discount + (extra ? '，含管理技能加成 ' + +(100*extra).toFixed(2) + '%。' : '，未计管理技能。'));
    }
  } else if (advantage < 0 && !top?.change) {
    summary = '按最低挂价成交，卖商人多得 ' + rub(-advantage);
  }
  if (row.operating) add(row.operating + '。按 SPT 规则参考，不预设使用频率。');
  for (const fir of [false, true]) {
    const tasks = row.tasks.filter(t => !!t.foundInRaid === fir);
    const levels = row.upgrades.filter(r => r.fir === fir);
    const limit = fir ? '，须战局中找到，未计入购买量。' : '，不限战局来源。';
    if (tasks.length) {
      const n = sum(tasks.map(t => t.count));
      const task = tasks[0];
      add('任务交付或放置共 ' + n + ' 件，包括「' + task.name + '」' + (task.placement ? '放置' : '交付') + ' ×' + task.count + limit);
    }
    if (levels.length) {
      const n = sum(levels.map(r => r.count));
      const examples = levels.slice(0,2).map(r => hideoutName(r.station.normalizedName) + ' Lv.' + r.level + ' ×' + r.count);
      add('藏身处建造与升级共 ' + n + ' 件（' + examples.join('、') + (levels.length > 2 ? '等' : '') + '）' + limit);
    }
  }
  if (row.ritual) {
    const other = model.alternativeFor(itemId);
    const comparison = other && row.q ? '。按最低挂价估算，合计 ' + rub(row.q.last * row.ritual) +
      '，换用' + name(other.id) + ' ×' + other.ritual + ' 约 ' + rub(other.q.last * other.ritual) : '';
    add(ritualLabel(row.ritual) + comparison + '。材料可替换，不保证奖励。');
  }
  if (vendor) {
    const buyer = traderName(row.buyer,economy.traders?.[row.buyer]?.name || '商人',community);
    const net = highFee ? '' : '基准价 ' + rub(row.q.feeBase ?? row.q.base) + '，挂 ' + rub(listing.price) + ' 扣费 ' +
      rub(listing.fee) + '，到手 ' + rub(listing.net) + '（' + (rate ? '已计情报中心 3 级减免' : '未计减免') + '）。';
    const level = row.buyerLevel ? ' ' + row.buyerLevel + ' 级' : '';
    add(net + buyer + level + '回收 ' + rub(row.sell) + '，需满足解锁和品相要求。');
  } else if (row.sell && mode !== 'pvps') add('商人最高回收 ' + rub(row.sell) + '，实际取决于解锁情况。');
  if (estimate) add(estimate.note + '。');
  if (row.q && row.old) add('最低挂单　S' + (model.season-1) + ' ' + rub(row.old) + ' → 当前 ' + rub(row.q.last) +
    '（' + percent(row.q.last/row.old) + '）。两次快照不能单独证明涨跌原因。');
  const index = row.q && row.old && model.marketIndex(itemId);
  if (index) add('以 S' + (model.season-1) + ' 为 100，其他 ' + index.count + ' 种基准价和配方用量未变的交换物挂价指数为 ' +
    (index.ratio*100).toFixed(1) + '。本品相对这组物品' + (row.q.last/row.old >= index.ratio ? '走强 ' : '走弱 ') +
    (Math.abs(row.q.last/row.old/index.ratio-1)*100).toFixed(1) + '%。');
  if (mode === 'pvps') add('赛季服缺少 S' + (model.season-1) + ' 兑换表和可比的欧元报价，只列本期用途。');
  else if (!estimate && !report.stable) add(blockedOnFlea(row.item) ? '不可在跳蚤市场交易。' : '同模式可比样本不足，暂不估价。');
  const dates = [...new Set([row.old || top?.change ? day(baseline?.s1?.marketAt) : null,day(market?.fetchedAt),day(economy.fetchedAt)].filter(Boolean))];
  // 用本品挂单核对估计偏差，不把它混入估算样本。挂单少或同单参照少时尤其容易误读中位数。
  if (row.dispute) summary = traderName(row.dispute.vendor,'Jaeger',community)+' '+row.dispute.level+' 级兑换 · 材料待核实';
  const cautions = [];
  // 历史行情只能对照供需模型。缺少固定证据时不能拿同类挂价回填稳定估值。
  const reference = report.stable;
  if (reference) {
    if (estimate?.peers < 5 && !report.stable?.medical?.length) cautions.push('仅 ' + estimate.peers + ' 件参照品');
    if (!row.q) cautions.push('缺少近期可比挂单');
    else {
      if (row.q.offers <= 3) cautions.push('仅 ' + row.q.offers + ' 个挂单');
      if (row.q.last < reference.low || row.q.last > reference.high) {
        cautions.push('最低挂价 ' + rub(row.q.last) + (row.q.last < reference.low ? ' 低于' : ' 高于') + '参考区间');
      }
    }
  }
  return {summary,details,report,vendor,caution:cautions.join(' · '),low:reference?.low ?? null,mid:reference?.mid ?? null,high:reference?.high ?? null,
    currency:reference ? 'RUB' : null, date:dates.join(' / '),basis:reference?.basis || '资料库快照'};
}

module.exports = { buildPriceModel, describePrice, recipeGroups, compactEconomy };
