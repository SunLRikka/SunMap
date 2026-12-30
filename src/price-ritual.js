'use strict';

const { MAX_ITEMS, normalizeThreshold, ritualValue, planRitual } = require('../renderer/common/ritual-plan');
const { facilities } = require('../renderer/common/market-demand');

const threshold = normalizeThreshold();
const indexes = new WeakMap();
const rub = n => n.toLocaleString('zh-CN') + ' ₽';
const positive = n => Number.isSafeInteger(n) && n > 0;

// 每件占一次投入机会。若另一件更便宜且基准价不低，任何组合都能直接替换。
// 先排除本品再筛，避免把本品挤掉的次优材料也从替代方案里丢掉。
function frontier(candidates, exclude) {
  const items = [];
  let cheapest = Infinity;
  for (const { item, cost } of candidates) {
    if (item.id === exclude || cost >= cheapest) continue;
    // 价格报告在查价时即时生成。异常行情若出现过多互不占优的材料，
    // 放弃该项估算，避免穷举五件组合或把截断样本当成最优解。
    if (items.length >= 96) return [];
    items.push(item);
    cheapest = cost;
  }
  return items;
}

function plan(items, mode, amount, limit) {
  if (!items.length || items[0].p[mode].base * limit < amount) return null;
  // 市场整体按全部解锁比较，不读取查价者的等级和库存。
  return planRitual({ items, mode, threshold:amount, limit, pmcLevel:Number.MAX_SAFE_INTEGER });
}

function indexFor(model) {
  if (indexes.has(model)) return indexes.get(model);
  const candidates = [], { mode } = model;
  for (const { item, q } of model.rows.values()) {
    // q 已经过价格模型的来源、模式和时效检查。与仪式圈配单一样优先用均价，
    // 并在筛掉被支配项之前排除低挂单量、异常廉价及不能通过跳蚤补买的物品。
    if (!q || !(q.offers >= 5) || (q.currency && q.currency !== 'RUB') ||
        !Number.isInteger(item.minFlea) || item.minFlea < 0 || item.fleaAllowed === false ||
        item.types?.includes('noFlea')) continue;
    const { base } = ritualValue(item, mode);
    const cost = positive(q.avg) ? q.avg : q.last;
    if (base && positive(cost) && cost >= base * .1) candidates.push({item, base, cost});
  }
  candidates.sort((a,b) => b.base - a.base || a.cost - b.cost);
  const items = frontier(candidates);
  const index = { candidates, items, ids:new Set(items.map(i=>i.id)), rest:new Map(),
    full:plan(items,mode,threshold,MAX_ITEMS) };
  indexes.set(model,index);
  return index;
}

function ritualInsight(model, row) {
  const { mode } = model;
  if (!['regular','pve'].includes(mode) || !row?.item || !positive(row.q?.last) ||
      !facilities(model.market).stations.has('cultist-circle')) return '';
  const { base } = ritualValue(row.item, mode);
  if (!base) return '';
  const index = indexFor(model);
  if (!index.full) return '';
  const excluded = index.ids.has(row.id);
  const items = excluded ? frontier(index.candidates,row.id) : index.items;
  const full = index.full.items.some(i=>i.id === row.id) ? plan(items,mode,threshold,MAX_ITEMS) : index.full;
  if (!full) return '';
  let rest;
  if (base < threshold) {
    const key = excluded ? row.id : base;
    if (!index.rest.has(key)) index.rest.set(key, plan(items,mode,threshold-base,MAX_ITEMS-1));
    rest = index.rest.get(key);
    if (!rest) return '';
  }
  const saved = full.costSum - (rest?.costSum || 0);
  // 高价装备理论上也能投，但只有在确实比另买一套便宜时才可能带来购买需求。
  if (saved <= 0 || (saved < row.q.last && !row.item.types?.some(t=>['barter','provisions','meds'].includes(t)))) return '';
  const list = p => p.items.map(i => (model.rows.get(i.id)?.item.short || i.name) +
    (i.count > 1 ? '×'+i.count : '')).join('、');
  const average = [...full.items, ...(rest?.items || [])].every(i=>positive(model.rows.get(i.id)?.q?.avg));
  const basis = average ? '按跳蚤均价' : '按跳蚤均价，缺失时取最低挂价';
  const use = rest ? '混投 1 件可补 '+rub(base)+' 基准价。'+basis+'，另配'+list(rest)+'约 '+rub(rest.costSum)+'。改用' :
    '本品基准价 '+rub(base)+'，单件即可达档。'+basis+'，改用';
  const why = row.q.last > saved ? '，专买来凑档更贵' : row.q.last < saved ? '，买入仍可节省' : '';
  return rub(threshold)+' 档（最多 '+MAX_ITEMS+' 件）。'+use+
    list(full)+'约 '+rub(full.costSum)+'。这件可抵 '+rub(saved)+' 材料费，现挂 '+rub(row.q.last)+why+'。奖励随机。';
}

module.exports = { ritualInsight };
