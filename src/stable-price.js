'use strict';

// 当前、历史和同类挂价都留在行情对照中。固定成本和用途先统一计算，再应用玩家给当前模式的涨幅。
const { blockedOnFlea, trustedSource, openTraderPrice } = require('../renderer/common/flea-market');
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

function handbook(item,mode) {
  const price = item?.p?.[mode];
  // 弹药盒的 base 通常只含包装，feeBase 已按盒内发数和同模式子弹手册价补足。
  return item?.types?.includes('ammoBox') && valid(price?.feeBase) ? price.feeBase : price?.base;
}

// 制作和兑换成本只能由商人、完整配方或手册基价推出。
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
  // 回收价是卖出收入。用它代替买入成本会把 Kite 的 HP 子弹从每发 66 ₽ 低估到 22 ₽。
  const purchase = id => {
    const fixed = index.upper.get(id);
    const other = model.rows.get(id);
    const cash = fixed && !fixed.ids.has(row.id) ? Math.ceil(fixed.price) : null;
    const price = cash || handbook(other?.item,model.mode);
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
    const cost = costs(edge), price = out?.sell;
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
  const base = handbook(row.item,model.mode);
  // 只有回收报价时只报保底。手册基价还需有产出、用途或配方证据，避免给空壳物品编出价格。
  const ammo = row.item.types?.includes('ammoBox') && valid(row.item.p[model.mode].feeBase);
  const evidence = ammo || loot || openingTasks || row.spawn || row.direct || row.indirect || row.facilities || row.operating || uses.length || sources.length;
  const anchor = center || quote || (evidence && valid(base) ? base : floor);
  if (!anchor) return null;
  const residual = center ? .2 : 1;
  const factor = Math.exp(clamp(demand - supply,-.7,.7) * residual);
  let value = anchor * factor;
  const alternative = Math.min(quote || Infinity,...sources.map(e=>costs(e)/e.group.units || Infinity));
  // 工作台有排队成本，限时生产一批的材料价无法给随买随用的现货封顶。
  const timed = sources.some(e=>e.group.kind==='craft' && costs(e)/e.group.units===alternative &&
    e.group.offers.get(e.signature)?.every(o=>o.duration>0));
  // 原有大宗兑换被移除时，不能继续按旧需求叠加稀缺溢价。计时制作仍有排队成本，
  // 对保留原用途的商品只作软约束，以免把火药直接折成廉价子弹的价格。
  const decline = Math.max(0,1-Math.exp(row.growth || 0));
  const readilyAvailable = openTraderPrice(sales);
  if (value > alternative) {
    // 用量越接近归零，越应回到实际配方成本，不能继续借排队时间放大已经消失的需求。
    const bound = timed ? .08 + (1-.08) * decline : center ? .25 : .5;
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
    loose:row.spawn?.loose, container:row.spawn?.container, rank:row.supplyRank, quote,
    timed,loot,readilyAvailable,decline,alternative:Number.isFinite(alternative) ? Math.round(alternative) : null};
}

function stableEstimator(model) {
  const {mode, economy, rows} = model;
  const premium = Number.isFinite(model.stablePremium) && model.stablePremium > 0 ? model.stablePremium : 0;
  const adjust = value => Math.round(value * (1 + premium/100));
  const prices = new Map();
  const enabled = ['regular','pve'].includes(mode) && trustedSource(economy.source);
  let ritualTotals;
  const meds = [...rows.values()].filter(r => medicine(r.item));
  function comparison(row,index) {
    const own = medicine(row.item);
    if (!own) return [];
    const list = [];
    for (const other of meds) {
      const info = medicine(other.item);
      const fixed = index.upper.get(other.id);
      const vendor = fixed && !fixed.ids.has(row.id) ? Math.ceil(fixed.price) : null;
      const price = other === row ? null : vendor;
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
    const center = doses.length ? quantile(doses,.5) : null;
    if (center) add('等时长止痛',center);
    if (ceiling) add('固定采购',ceiling);
    if (uses.length) add('用途预算',uses[0].price);
    const structure = structuralValue(model,row,index,floor,center);
    if (!structure) return null;
    if (structure.loot?.kind === 'sample') {
      anchors.length = 0;
      add('开门搜刮参考',structure.loot.total);
    }
    // 没有其他用途的献祭材料才受替代成本约束。重要的制作产物（如除颤器）不可按祭品打折。
    if (row.ritual && !ritualTotals) {
      ritualTotals = [...rows.values()].filter(r=>r.ritual && !blockedOnFlea(r.item) && index.upper.has(r.id))
        .map(r=>({ids:index.upper.get(r.id).ids,cost:index.upper.get(r.id).price*r.ritual})).sort((a,b)=>a.cost-b.cost);
    }
    if (row.ritual && ritualTotals.length >= 6 && row.item.types?.includes('barter') && !row.direct && !row.indirect &&
        !row.facilities && !row.operating && !row.supply && !structure.craft && !structure.trade) {
      const others = ritualTotals.filter(r => !r.ids.has(row.id)).slice(0,5);
      const ritual = others.length === 5 && Math.ceil(others[2].cost / row.ritual);
      if (valid(ritual) && structure.amount > ritual) {
        structure.amount = Math.max(floor || 1,Math.round(Math.sqrt(structure.amount * ritual)));
        structure.ritual = ritual;
        add('仪式圈替代成本',ritual);
      }
    }
    if (structure.alternative && structure.alternative !== ceiling) add('替代成本',structure.alternative);
    add('静态供需估值',structure.amount);
    const unadjusted = structure.amount;
    const mid = adjust(unadjusted);
    const band = [unadjusted,...doses,structure.alternative].filter(valid);
    const sample = structure.loot?.kind === 'sample';
    const low = adjust(sample ? floor || 1 : Math.max(floor || 1,Math.min(unadjusted,quantile(band,.25))));
    const high = adjust(sample ? unadjusted : Math.max(unadjusted,quantile(band,.75)));
    if (![low,mid,high].every(valid)) return null;
    return {low,mid,high,anchors,medical,structure,unadjusted,premium,mode,
      basis:(sample ? structure.loot.note : '依据商人报价、手册基价、固定配方、任务及搜刮供给估算，商人回收价托底。') +
        '同模式统一加价 '+premium+'%。当前与历史挂价只供对照。'};
  }
  return row => {
    if (!row) return null;
    if (!prices.has(row.id)) prices.set(row.id,calculate(row));
    return prices.get(row.id);
  };
}

module.exports = {stableEstimator};
