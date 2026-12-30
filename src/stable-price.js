'use strict';

// 模型和批量估值共用同一快照。自己的最低挂单只用于比较卖出收益，不参与估价。
const { priorScans, blockedOnFlea, trustedSource } = require('../renderer/common/flea-market');
const { seasonalIndex } = require('./season-price');
const { priceConstraints, valueBounds } = require('./price-constraints');
// json.tarkov.dev 的 ItemPropertiesPainkiller。旧版刷新包只保留了类型，按模板补足用量。
const fallback = require('./painkillers.json');
const valid = n => Number.isSafeInteger(n) && n > 0;
const medicine = item => {
  const info = item.painkiller || fallback[item.id];
  return valid(info?.uses) && valid(info?.seconds) ? info : null;
};

function quantile(samples, fraction) {
  const a = samples.slice().sort((x,y) => x-y);
  const i = (a.length-1)*fraction, j = Math.floor(i);
  return Math.round(a[j] + ((a[j+1] ?? a[j])-a[j])*(i-j));
}

function stableEstimator(model) {
  const {mode, economy, rows, baseline} = model;
  const prices = new Map(), history = new Map();
  const enabled = ['regular','pve'].includes(mode) && trustedSource(economy.source);
  const time = Date.parse(economy.fetchedAt);
  const forecast = model.calibration && model.comparable ? seasonalIndex(rows) : null;
  const ritualTotals = [...rows.values()].filter(r => r.ritual && valid(r.reference) && r.item.minFlea < 99)
    .map(r => ({ id:r.id, cost:r.reference*r.ritual })).sort((a,b)=>a.cost-b.cost);
  function ritualSubstitute(row) {
    if (!row.ritual || ritualTotals.length < 6) return null;
    // 取若干低价完整组合的中位成本，避免用孤立的错单决定全部献祭材料的价值。
    const others = ritualTotals.filter(r => r.id !== row.id).slice(0,5);
    return Math.ceil(others[2].cost / row.ritual);
  }
  const meds = [...rows.values()].filter(r => medicine(r.item));
  function previous(row) {
    if (history.has(row.id)) return history.get(row.id);
    const p = row.item.p?.[mode], end = Date.parse(p?.scan);
    const scans = end <= time && time-end <= 48*3600000 ?
      priorScans(model.calibration ? p.scanHistory : [model.historic && baseline?.history?.[mode]?.[row.id], ...(Array.isArray(p.scanHistory) ? p.scanHistory : [])],p.base,end) : [];
    const values = scans.map(r => r[1]);
    history.set(row.id, values);
    return values;
  }
  // 结构估值只用固定参照物的价格。当前最低价仍单列，便于看实际挂价与估值的差距。
  const reference = other => model.calibration ? other.reference : other.q?.avg;
  function comparison(row) {
    const own = medicine(row.item);
    if (!own) return [];
    const list = [];
    for (const other of meds) {
      const info = medicine(other.item);
      if (!(valid(info.uses) && valid(info.seconds))) continue;
      const samples = previous(other);
      const price = other === row ? row.q?.last : samples.length >= (model.calibration ? 3 : 1) ? quantile(samples,.5) : reference(other);
      // 一次性抗生素还有其他专门用途，列入对照，但不把其溢价套给多次装。
      const comparable = other.id !== row.id && info.uses > 1 && valid(price);
      const equivalent = comparable ? Math.round(price * own.uses * own.seconds / (info.uses * info.seconds)) : null;
      list.push({id:other.id,name:model.short(other.id),...info,price:price || null,equivalent,own:other===row});
    }
    return list.sort((a,b)=>Number(b.own)-Number(a.own) || (a.equivalent || Infinity)-(b.equivalent || Infinity));
  }
  // 用同模式的历史中位价或均价核算同一批材料。不用本品现价，也不从消耗它的配方反推产物价。
  function recipeAnchors(row,index) {
    function independent(id) {
      const other = rows.get(id);
      if (!other || id === row.id) return null;
      const fixed = index.upper.get(id);
      const samples = previous(other);
      const market = samples.length >= (model.calibration ? 3 : 1) ? quantile(samples,.5) : reference(other);
      const buy = fixed && !fixed.ids.has(row.id) ? Math.ceil(fixed.price) : null;
      return valid(market) ? Math.min(market,buy || Infinity) : buy;
    }
    function rest(edge) {
      let cost = 0;
      for (const [id,count] of edge.materials) {
        if (id === row.id) continue;
        const unit = independent(id);
        if (!unit) return null;
        cost += unit*count;
      }
      return cost;
    }
    const supplies = [], budgets = [];
    for (const edge of index.incoming.get(row.id) || []) {
      const total = rest(edge);
      if (total) supplies.push(Math.ceil(total/edge.group.units));
    }
    for (const edge of index.outgoing.get(row.id) || []) {
      const cost = rest(edge), price = independent(edge.group.output);
      if (cost == null || !price) continue;
      const count = edge.group.variants.get(edge.signature).get(row.id);
      const limit = Math.floor((price*edge.group.units-cost)/count);
      if (valid(limit)) budgets.push(limit);
    }
    return {supply:Math.min(...supplies), use:Math.max(...budgets)};
  }
  function calculate(row) {
    const p = row.item.p?.[mode];
    if (!enabled || !p || p.currency && p.currency !== 'RUB' || blockedOnFlea(row.item)) return null;
    const scans = previous(row);
    const medical = comparison(row);
    const doses = medical.map(x=>x.equivalent).filter(valid);
    const index = priceConstraints(model);
    const {floor,ceiling} = valueBounds(index,row);
    const {supply,use} = recipeAnchors(row,index);
    const purchase = Math.min(ceiling || Infinity,supply);
    const anchors = [], samples = [];
    const add = (label,value) => { if (valid(value)) anchors.push({label,value}); };
    // 季初价单独参与跨季推算，不能冒充当前窗口的第三次扫描。
    const pair = model.calibration && scans.length === 2 && Math.max(...scans) <= Math.min(...scans)*1.25;
    const repeat = scans.length >= 3 || pair;
    const recent = scans.length ? quantile(scans,.5) : null;
    // 一次旧挂单可能是尖峰，不能与多种替代品的中位数等权。
    const peers = !doses.length && (!repeat || model.calibration) ? model.baselineFor(row) : null;
    if (recent && (repeat || !model.calibration)) add('近 7 天中位价',recent);
    if (doses.length) {
      samples.push(...doses);
      add('等时长止痛',quantile(doses,.5));
    } else {
      if (peers) {
        samples.push(...[peers.peerLow ?? peers.low,peers.peerMid,peers.peerHigh ?? peers.high].filter(valid));
        add(model.calibration ? 'S' + (model.season - 1) + ' → S' + model.season + (peers.linked ? ' 同单材料' : ' 同类折算') : '同类折算',peers.peerMid);
      }
      // 直购、兑换和制作会受进度与限购约束。把可替代价格作为观测，不能强行截平整段行情。
      if (valid(purchase)) {
        samples.push(purchase);
        add(purchase===ceiling ? '固定采购' : '配方取得成本',purchase);
      }
      if (valid(use)) {
        samples.push(use);
        add('用途预算',use);
      }
    }
    // 小时扫描高度相关，最多作为一组信号；单次异常、刷新频率和采样窗口滚动不能覆盖跨季参照。
    if (model.calibration) {
      if (repeat && (doses.length || peers)) samples.push(recent);
      else if (repeat) samples.push(...scans);
    } else if (!doses.length || repeat) samples.push(...scans);
    if (samples.length < 2) return null;
    const center = doses.length ? quantile(doses,.5) : null;
    const trend = peers && forecast?.(row);
    let limited = false;
    let independent = center || (model.calibration && peers?.peerMid);
    if (trend && independent) {
      // 大部分权重保留给同用途的参照品。全市场供需模型占对数权重的五分之一。
      independent = Math.round(independent * Math.pow(trend.amount/independent, .2));
      add('跨季供需折算',trend.amount);
    }
    const opening = baseline?.history?.[mode]?.[row.id];
    // 季初样本提供独立的时间对照。换基准价、整张订单变动或超出同类价格带时不沿用原溢价。
    if (peers && independent && !peers.linked && valid(opening?.[1]) && opening[2] === p.base &&
        opening[0] <= Date.parse(baseline.early?.economyAt) && opening[0] < Date.parse(baseline.s2?.economyAt)) {
      const early = Math.min(peers.peerHigh*2,Math.max(peers.peerLow/2,opening[1]));
      independent = Math.round(Math.sqrt(early * independent));
      add('季初独立扫描',opening[1]);
    }
    // 大宗用途消失后，原来为那张订单支付的溢价不再成立。可重复获得的替代渠道也要参与估值。
    if (model.calibration && !center && independent) {
      const replacement = ritualSubstitute(row);
      const inputOnly = !row.direct && !row.indirect && !row.facilities && !row.operating && row.item.types?.includes('barter');
      if (inputOnly && valid(use) && valid(replacement)) {
        const budget = Math.max(replacement, use, floor || 0);
        limited = independent > budget;
        independent = Math.min(independent, budget);
        samples.push(replacement);
        add('仪式圈替代成本',replacement);
      }
      if (peers.linked && row.growth < 0 && valid(purchase)) independent = Math.min(independent,purchase);
    }
    // 有本品实测时，优先估计玩家实际看到的价格中心。市场已持续偏离同类时，
    // 只允许结构估计在本品中间一半之内修正。即使一笔高价翻百倍也不能拉高中心。
    if (model.calibration && repeat) {
      const q1 = quantile(scans,.25), q3 = quantile(scans,.75);
      const bounded = Math.max(q1,Math.min(q3,independent || recent));
      const weight = pair ? 0.5 : 1/(scans.length+1);
      const mid = Math.max(floor || 1, Math.round(recent * Math.pow(bounded/recent,weight)));
      const low = Math.max(floor || 1,Math.min(mid,q1)), high = Math.max(mid,q3);
      return {low,mid,high,anchors,medical,scans:scans.length,
        basis:(pair ? '两次历史价接近，样本较少。' : '近 7 天 '+scans.length+' 个小时样本。')+
          '以本品历史中位价为主，参考区间取中间一半。'+
          (independent ? '同类和用途估算仅在区间内修正。' : '')+'下沿不低于可回收价。'};
    }
    const adjusted = model.calibration ? Math.max(quantile(samples,.25),Math.min(recent,quantile(samples,.75))) : recent;
    const target = !independent ? quantile(samples,.5) : !repeat ? independent :
      Math.round(Math.sqrt(independent * adjusted));
    const mid = Math.max(floor || 1,target);
    // 已被可替代成本限制的商品不再沿用上季投机高价作为上沿。
    const low = Math.max(floor || 1,Math.min(Math.round(mid*(trend?.low || 1)),quantile(samples,.25),...doses));
    const high = Math.max(Math.round(mid*(trend?.high || 1)),limited ? mid : quantile(samples,.75));
    if (![low,mid,high].every(valid)) return null;
    const basis = model.calibration && independent ?
      (center ? '按等时长止痛替代价中位数折算。' : '按固定参照品的跨季变化折算。') +
      '历史不足三次且未形成稳定报价，单次挂价不影响中值。' +
      (trend ? '区间参考同类价与跨季拟合误差的中间一半。' : '区间参考同类和替代价。') + '下沿不低于商人回收价。' : (center ? (repeat ? '历史中位价与等时长替代价取几何平均。' : '历史不足 3 次，用等时长止痛替代价中位数。') :
      '历史扫描和独立参考价取中位数。')+'区间取样本中间一半'+(center ? '，下沿也考虑便宜的止痛替代品' : '')+
      '，不低于可回收价。';
    return {low,mid,high,anchors,medical,scans:scans.length,basis};
  }
  return row => {
    if (!row) return null;
    if (!prices.has(row.id)) prices.set(row.id,calculate(row));
    return prices.get(row.id);
  };
}

module.exports = {stableEstimator};
