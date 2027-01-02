'use strict';

// 模型和批量估值共用同一快照。自己的最低挂单只用于比较卖出收益，不参与估价。
const { blockedOnFlea, trustedSource, openTraderPrice } = require('../renderer/common/flea-market');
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

// 先用固定快照算出供需基线。收益比较只用固定材料价，不能把本次挂价递归喂回成本。
// 各项是有上限的模型权重，不把 SPT 权重或报价偏差解释为正式服的实际带出率。
function structuralValue(model, row, index, floor, center) {
  const loot = row.key?.loot;
  if (loot?.kind === 'sample') {
    return { amount:Math.max(floor || 1,loot.total),anchor:loot.total,loot,
      factor:1,residual:0,demand:0,supply:0,craft:0,trade:0,produced:0 };
  }
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const openingTasks = row.key?.tasks.filter(t=>!t.alternative).length || 0;
  const sales = row.item.p[model.mode].buy?.filter(o => valid(o.p) && (!o.currency || o.currency === 'RUB')) || [];
  const quote = sales.length ? Math.min(...sales.map(o => o.p)) : null;
  const uses = index.outgoing.get(row.id) || [], sources = index.incoming.get(row.id) || [];
  if (!center && !floor && !loot && !row.spawn && !openingTasks && !row.direct && !row.indirect && !row.facilities && !row.operating && !quote && !uses.length && !sources.length) return null;
  // 回收价是卖出收入。用它代替买入成本会把 Kite 的 HP 子弹从每发 66 ₽ 低估到 22 ₽。
  const purchase = id => {
    const fixed = index.upper.get(id);
    const other = model.rows.get(id);
    const cash = fixed && !fixed.ids.has(row.id) ? Math.ceil(fixed.price) : null;
    // 无历史训练集时，先用商人或完整配方成本。仍未知的材料使用手册基价，不能退回本次扫描。
    const ref = model.calibration && other?.reference;
    const price = ref || cash ? Math.min(ref || Infinity,cash || Infinity) : other?.item.p?.[model.mode]?.base;
    return valid(price) ? price : null;
  };
  const costs = edge => {
    let cost = 0;
    for (const [id,count] of edge.materials) {
      const price = purchase(id);
      if (!valid(price)) return null;
      cost += price * count;
    }
    return cost;
  };
  const profitable = edge => {
    const out = model.rows.get(edge.group.output);
    const cost = costs(edge), price = (model.calibration && out?.reference) || out?.sell;
    return cost && price && price * edge.group.units > cost;
  };
  const consumable = edge => {
    const out = model.rows.get(edge.group.output);
    if (!out?.item.types?.includes('ammo') || edge.group.kind !== 'craft') return false;
    const cash = purchase(out.id), cost = costs(edge);
    return cash && cost ? cash * edge.group.units >= cost : blockedOnFlea(out.item) && !out.buy;
  };
  const useful = uses.filter(e=>profitable(e) || model.rows.get(e.group.output)?.operating || consumable(e));
  const outputs = sources.filter(profitable);
  const craft = useful.filter(e=>e.group.kind==='craft').length;
  const trade = useful.length - craft;
  // 任务交付和设施升级通常只做一次，不能按持续消耗计价。
  const demand = .08*Math.log1p(row.direct + row.facilities + openingTasks) + .05*Math.log1p(row.indirect) +
    .17*Math.log1p(craft + trade) + (row.operating ? .20 : 0);
  const supply = .25*(row.supplyRank || 0) + .14*Math.log1p(outputs.length) +
    .05*Math.log1p(sources.length - outputs.length) + (quote ? .16 : 0);
  const base = row.item.p[model.mode].base;
  let anchor = center || quote || row.sell || (valid(base) ? base : 0);
  if (!anchor) return null;
  // 跨季同类折算已包含本品上季挂价。收藏品用其他海报的历史中位数剥离溢价，避免算两次。
  let collectible = null;
  // Killa 与 Tagilla 海报在各语言下共用模板 ID。
  if (row.id === '675a04fdb8913ff13e0496bb' && row.old) {
    const others = [...model.rows.values()].filter(r=>r!==row && r.item.types?.includes('poster') && valid(r.old)).map(r=>r.old);
    if (others.length >= 5) {
      const median = quantile(others,.5);
      const premium = Math.max(0,row.old - median);
      const ordinary = Math.max(floor || 1, median);
      // 历史差额还混有实用价值和稀缺性，按一半计入收藏需求，不能把差额全归给画风。
      const extra = Math.round(premium * .5);
      collectible = { median, old:row.old, extra, season:model.season-1 };
      anchor = ordinary;
    }
  }
  // 同类参照已经包含相近用途和供给，额外供需只做残差修正。缺少同类时由供需直接调节回收基准。
  const residual = center && !collectible ? .2 : 1;
  const factor = Math.exp(clamp(demand - supply,-.7,.7) * residual);
  let value = anchor * factor + (collectible?.extra || 0);
  const alternative = Math.min(quote || Infinity,...sources.map(e=>costs(e)/e.group.units || Infinity));
  // 工作台有排队成本，限时生产一批的材料价无法给随买随用的现货封顶。
  const timed = sources.some(e=>e.group.kind==='craft' && costs(e)/e.group.units===alternative &&
    e.group.offers.get(e.signature)?.every(o=>o.duration>0));
  // 原有大宗兑换被移除时，不能继续按旧需求叠加稀缺溢价。计时制作仍有排队成本，
  // 对保留原用途的商品只作软约束，以免把火药直接折成廉价子弹的价格。
  const decline = Math.max(0,1-Math.exp(row.growth || 0));
  const readilyAvailable = openTraderPrice(sales);
  if (value > alternative) {
    const bound = timed ? .08 + .72 * decline : center ? .25 : .5;
    value *= Math.pow(alternative/value,bound);
  } else if (timed && row.operating) {
    // 有持续消耗的设施投入品在用途变化后仍需补货，用制作成本约束过低的跨季推断。
    value *= Math.pow(Math.min(2,alternative/value),.5*decline);
  }
  if (readilyAvailable && value > readilyAvailable) value = Math.sqrt(value*readilyAvailable);
  // 多次用途的钥匙按同类锚点和开箱潜力折中。40 次全部带出只是收益试算，不能直接当成钥匙市价。
  if (loot) value *= Math.pow(clamp(loot.total/value,.25,4),.2);
  const amount = Math.max(floor || 1,Math.round(value));
  if (!valid(amount)) return null;
  return {amount, anchor, factor, residual, demand, supply, craft, trade, produced:outputs.length,
    loose:row.spawn?.loose, container:row.spawn?.container, rank:row.supplyRank, quote, collectible,
    timed,loot,readilyAvailable,decline,alternative:Number.isFinite(alternative) ? Math.round(alternative) : null};
}

function stableEstimator(model) {
  const {mode, economy, rows, baseline} = model;
  const prices = new Map();
  const enabled = ['regular','pve'].includes(mode) && trustedSource(economy.source);
  const forecast = model.calibration && model.comparable ? seasonalIndex(rows) : null;
  const ritualTotals = model.calibration ? [...rows.values()].filter(r => r.ritual && valid(r.reference) && r.item.minFlea < 99)
    .map(r => ({ id:r.id, cost:r.reference*r.ritual })).sort((a,b)=>a.cost-b.cost) : [];
  const meds = [...rows.values()].filter(r => medicine(r.item));
  function comparison(row,index) {
    const own = medicine(row.item);
    if (!own) return [];
    const list = [];
    for (const other of meds) {
      const info = medicine(other.item);
      const fixed = index.upper.get(other.id);
      const vendor = fixed && !fixed.ids.has(row.id) ? Math.ceil(fixed.price) : null;
      const price = other === row ? row.q?.last : (model.calibration && other.reference) || vendor;
      // 一次性抗生素还有其他专门用途，列入对照，但不把其溢价套给多次装。
      const comparable = other.id !== row.id && own.uses > 1 && info.uses > 1 && valid(price);
      const equivalent = comparable ? Math.round(price * own.uses * own.seconds / (info.uses * info.seconds)) : null;
      list.push({id:other.id,name:model.short(other.id),...info,price:price || null,equivalent,own:other===row});
    }
    return list.sort((a,b)=>Number(b.own)-Number(a.own) || (a.equivalent || Infinity)-(b.equivalent || Infinity));
  }

  function calculate(row) {
    const p = row.item.p?.[mode];
    if (!enabled || !p || p.currency && p.currency !== 'RUB' || blockedOnFlea(row.item)) return null;
    const index = priceConstraints(model);
    const {floor,ceiling,uses} = valueBounds(index,row);
    const medical = comparison(row,index);
    const doses = medical.map(x=>x.equivalent).filter(valid);
    const anchors = [];
    const add = (label,value) => { if (valid(value)) anchors.push({label,value}); };
    const peers = !doses.length && model.calibration && model.baselineFor(row,true);
    const trend = !doses.length && forecast?.(row);
    const early = baseline?.history?.[mode]?.[row.id];
    const opening = model.calibration && valid(early?.[1]) && early[2] === p.base &&
      early[0] <= Date.parse(baseline.early?.economyAt) && early[0] < Date.parse(baseline.s2?.economyAt) ? early[1] : null;
    let center = doses.length ? quantile(doses,.5) : peers?.peerMid || trend?.amount;
    if (doses.length) add('等时长止痛',center);
    if (peers) add('S' + (model.season - 1) + ' → S' + model.season + (peers.linked ? ' 同单材料' : ' 同类折算'),peers.peerMid);
    if (trend) {
      // 同单材料可能只有两件，甚至只剩异常高价的藏品。先在对数空间限制偏离，
      // 小样本主要参考整组留出的跨季回归，防止某件砍刀按几百万卢布估算。
      const ratio = Math.max(.4, Math.min(2.5,center / trend.amount));
      const weight = peers ? Math.min(.5,peers.peers / 10) : 0;
      center = Math.round(trend.amount * Math.pow(ratio,weight));
      add('跨季供需折算',trend.amount);
    }
    if (!doses.length && opening && !peers?.linked && center) {
      // 仅使用训练集的季初截面。配方需求大幅变化时，降低原溢价的影响。
      const weight = .5 / (1+Math.abs(row.growth || 0));
      center = Math.round(center * Math.pow(Math.max(.25,Math.min(4,opening/center)),weight));
      add('季初训练样本',opening);
    }
    if (ceiling) add('固定采购',ceiling);
    if (uses.length) add('用途预算',uses[0].price);
    const structure = structuralValue(model,row,index,floor,center);
    if (!structure) return null;
    if (structure.loot?.kind === 'sample') {
      anchors.length = 0;
      add('开门搜刮参考',structure.loot.total);
      return {low:floor || 1,mid:structure.amount,high:structure.amount,anchors,medical,structure,basis:structure.loot.note};
    }
    // 没有其他用途的献祭材料才受替代成本约束。重要的制作产物（如除颤器）不可按祭品打折。
    if (row.ritual && ritualTotals.length >= 6 && row.item.types?.includes('barter') && !row.direct && !row.indirect &&
        !row.facilities && !row.operating && !row.supply && !structure.craft && !structure.trade && !structure.collectible) {
      const others = ritualTotals.filter(r => r.id !== row.id).slice(0,5);
      const ritual = Math.ceil(others[2].cost / row.ritual);
      if (valid(ritual) && structure.amount > ritual) {
        structure.amount = Math.max(floor || 1,Math.round(Math.sqrt(structure.amount * ritual)));
        structure.ritual = ritual;
        add('仪式圈替代成本',ritual);
      }
    }
    if (structure.alternative && structure.alternative !== ceiling) add('替代成本',structure.alternative);
    add('静态供需估值',structure.amount);
    const mid = structure.amount;
    const band = [mid,...doses,peers?.peerLow,peers?.peerHigh,structure.alternative].filter(valid);
    const low = Math.max(floor || 1, Math.min(mid,quantile(band,.25),Math.round(mid * (trend?.low || 1))));
    const high = Math.max(mid,quantile(band,.75),Math.round(mid * (trend?.high || 1)));
    if (![low,mid,high].every(valid)) return null;
    return {low,mid,high,anchors,medical,structure,
      basis:(center ? '根据固定训练集的同类、跨季或等时长替代价估算。' : '按固定采购、回收或手册基价估算。') +
        '按任务消耗、制作与兑换、搜刮供给修正，回收价托底。区间反映替代成本和模型差异。本地挂价与扫描记录不参与稳定估值。'};
  }
  return row => {
    if (!row) return null;
    if (!prices.has(row.id)) prices.set(row.id,calculate(row));
    return prices.get(row.id);
  };
}

module.exports = {stableEstimator};
