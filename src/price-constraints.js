'use strict';

// 每条单产物配方给出 q·V(产物) ≤ Σ n·V(原料)。
// 从直购/回收两个方向传播，保持完整的替代配方和证据链，不拼接不同方案的最低材料数。
const { unlockOnStart } = require('../renderer/common/player-state');
const { traderName } = require('../renderer/common/display-names');
const { hideoutName } = require('./hideout-names');
const positive = n => Number.isSafeInteger(n) && n > 0;
const indexes = new WeakMap();

function cashQuotes(row, model, community, access) {
  return (row?.item.p?.[model.mode]?.buy || []).filter(o =>
    positive(o.p) && (!o.currency || o.currency === 'RUB')).map(o => {
    const gate = eligibility(o.t,o.level,o.taskUnlock,access,row.id);
    const source = traderName(o.t,model.economy.traders?.[o.t]?.name || '商人',community) +
      (o.level ? ' ' + o.level + ' 级' : '') + '直购' + (o.taskUnlock ? '（任务解锁）' : '');
    return { price:o.p, source, locked:gate.locked, unknown:gate.unknown, vendor:o.t, itemId:row.id, level:o.level, taskUnlock:o.taskUnlock };
  }).sort((a,b) => a.price-b.price);
}

function eligibility(trader,level,task,access,itemId) {
  const actual = access?.traders?.[trader];
  const missingTask = Array.isArray(access?.done) && [task].flat().some(t => t && !access.done.includes(t) && !(unlockOnStart(t,itemId,trader,level) && access.checked?.includes(t)));
  return { locked:Boolean(actual != null && level && actual < level || missingTask),
    unknown:actual == null || !level || task === undefined || (!!task && !Array.isArray(access?.done)) };
}

function channel(model,g,community) {
  const station = g.kind === 'craft' && model.market?.hideout?.modules?.find(h=>h.id===g.vendor);
  const who = g.kind === 'craft' ? (station ? hideoutName(station.normalizedName) : '制作') :
    traderName(g.vendor, model.economy.traders?.[g.vendor]?.name || '商人', community);
  return who + (g.level ? ' ' + g.level + ' 级' : '');
}

function buildIndex(model,community) {
  const groups = new Set(), edges = [], upper = new Map(), lower = new Map();
  const anchor = (price,source,id,offer) => ({ price,source,id,offer,ids:new Set([id]) });
  for (const row of model.rows.values()) {
    const offer = cashQuotes(row,model,community)[0];
    if (offer) upper.set(row.id,anchor(offer.price,offer.source,row.id,offer));
    if (positive(row.sell)) lower.set(row.id,anchor(row.sell,
      traderName(row.buyer,model.economy.traders?.[row.buyer]?.name || '商人',community)+'回收',row.id));
    for (const group of row.sources) groups.add(group);
    for (const action of row.actions) if (action.after) groups.add(action.after);
  }
  const incoming = new Map(), outgoing = new Map();
  for (const group of groups) {
    for (const [signature,recipe] of group.variants) {
      // 同一模板以不同耐久进出时，快照没有足够信息为损耗估值。
      if (recipe.has(group.output)) continue;
      const materials = [...recipe];
      const label = channel(model,group,community);
      const input = materials.map(([id,n])=>model.short(id)+' ×'+n).join(' + ');
      const edge = { group, materials, signature, label, input };
      edges.push(edge);
      if (!incoming.has(group.output)) incoming.set(group.output,[]);
      incoming.get(group.output).push(edge);
      for (const [id] of materials) {
        if (!outgoing.has(id)) outgoing.set(id,[]);
        outgoing.get(id).push(edge);
      }
    }
  }
  const relax = (map,id,value,source,refs,up,edge) => {
    const current = map.get(id)?.price ?? (up ? Infinity : 0);
    if (!Number.isFinite(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER ||
        (up ? value >= current - 1e-7 : value <= current + 1e-7) || refs.some(p=>p.ids.has(id))) return false;
    const ids = new Set([id]);
    for (const ref of refs) for (const dep of ref.ids) ids.add(dep);
    map.set(id,{price:value,source,ids,id,edge,refs});
    return true;
  };
  function forward(costs,without) {
    let changed;
    do {
      changed = false;
      for (const edge of edges) {
        const {group:g,materials,label,input} = edge;
        if (without && materials.some(([id])=>id===without)) continue;
        let sum = 0;
        const refs = [];
        for (const [id,n] of materials) {
          const ref = costs.get(id);
          if (!ref) break;
          sum += ref.price*n;
          refs.push(ref);
        }
        if (refs.length !== materials.length) continue;
        const source = label+' · '+input+' → '+model.short(g.output)+' ×'+g.units;
        if (relax(costs,g.output,sum/g.units,source,refs,true,edge)) changed = true;
      }
    } while (changed);
    return costs;
  }
  forward(upper);
  // 反推单件保底需要能按上限买齐其余材料。不能用产物采购价代替产物回收额。
  let changed;
  do {
    changed = false;
    for (const edge of edges) {
      const {group:g,materials,label} = edge;
      const out = lower.get(g.output);
      if (!out) continue;
      for (const [target,count] of materials) {
        let rest = 0;
        const refs = [out];
        for (const [id,n] of materials) {
          if (id === target) continue;
          const ref = upper.get(id);
          if (!ref) break;
          rest += ref.price*n;
          refs.push(ref);
        }
        if (refs.length !== materials.length) continue;
        const source = label+' · '+model.short(target)+' ×'+count+' → '+model.short(g.output)+' ×'+g.units+' → '+out.source;
        if (relax(lower,target,(out.price*g.units-rest)/count,source,refs,false,edge)) changed = true;
      }
    }
  } while (changed);
  // 试算自用替代方案时可买其他物品，排除本品自身的所有挂单和消耗它的路径。
  // 只有按今日挂价试算用途才读取行情。批量稳定估值连这份索引也不构建。
  let quotes, market;
  function independent(id) {
    if (!market) {
      quotes = new Map();
      for (const row of model.rows.values()) {
        const direct = cashQuotes(row,model,community)[0];
        if (direct) quotes.set(row.id,anchor(direct.price,direct.source,row.id,direct));
        if (positive(row.q?.last) && (!direct || row.q.last < direct.price)) {
          quotes.set(row.id,anchor(row.q.last,'跳蚤',row.id));
        }
      }
      market = forward(new Map(quotes));
    }
    const needs = new Set();
    for (const {group:g,materials} of [...(incoming.get(id)||[]), ...(outgoing.get(id)||[])]) {
      needs.add(g.output);
      for (const [key] of materials) if (key !== id) needs.add(key);
      for (const alt of incoming.get(g.output)||[]) {
        for (const [key] of alt.materials) if (key !== id) needs.add(key);
      }
    }
    // 只在最便宜的路径经过本品时重算。读原方案会让伏特加先换成桶，再用桶价证明伏特加的价格。
    if (![...needs].some(key=>market.get(key)?.ids.has(id))) return market;
    const local = new Map(quotes);
    local.delete(id);
    return forward(local,id);
  }
  return {upper,lower,edges,independent,incoming,outgoing};
}

function priceConstraints(model,community=true) {
  // 生产索引的生命周期与后台报价快照相同，未完成的临时模型不缓存。
  if (typeof model.baselineFor !== 'function') return buildIndex(model,community);
  if (!indexes.has(model)) indexes.set(model,new Map());
  const entries = indexes.get(model);
  if (!entries.has(community)) entries.set(community,buildIndex(model,community));
  return entries.get(community);
}
// 自用上限分别按产物算。只在其余材料和替代产物均有独立固定报价时纳入，
// 取最高可解释用途作参考，不把任意一条配方的投入预算当作全市场硬上限。
function valueBounds(index,row) {
  const low = index?.lower.get(row.id), high = index?.upper.get(row.id);
  const floor = positive(row.sell) && index ? row.sell : low ? Math.floor(low.price) || null : null;
  const ceiling = high ? Math.ceil(high.price) : null;
  const uses = [];
  for (const edge of index?.outgoing.get(row.id) || []) {
    const {group,materials,signature} = edge;
    const output = index.upper.get(group.output);
    if (!output || output.ids.has(row.id)) continue;
    const refs = [], count = group.variants.get(signature).get(row.id);
    let rest = 0;
    for (const [id,n] of materials) {
      if (id === row.id) continue;
      const cost = index.upper.get(id);
      if (!cost || cost.ids.has(row.id) || cost.ids.has(group.output)) break;
      rest += cost.price*n;
      refs.push(cost);
    }
    if (refs.length !== materials.length-1) continue;
    const price = Math.floor((output.price*group.units-rest)/count + 1e-7);
    if (positive(price)) uses.push({price,edge,output,refs,count,rest});
  }
  uses.sort((a,b)=>b.price-a.price);
  return {low,high,floor,ceiling,uses};
}
module.exports = { priceConstraints, cashQuotes, eligibility, channel, valueBounds };
