import { hideoutStock, materialFleaReason } from './library-collection.js';
import { cashOffersFor, selectCashOffer, traderIdFor } from './offer-unlocks.js';
import * as flea from './flea-market.js';

const { hasFleaQuote } = flea.default || globalThis.AquaFleaMarket;

// 同个兑换里可能分两行收取 Kite 火药。工具不消耗，但开工时也得有，不能再抵扣一遍库存。
function combine(mats) {
  const rows = new Map();
  for (const mat of mats) {
    const key = (mat.tool ? 'tool:' : 'item:') + mat.id;
    const old = rows.get(key);
    if (old) old.count += mat.count;
    else rows.set(key, { ...mat });
  }
  return [...rows.values()];
}

function purchase(mat, mode, context, snapshot) {
  const item = mat.item;
  const record = item?.p?.[mode];
  const cash = item && selectCashOffer(cashOffersFor(item, record?.buy, snapshot), context, true, item.id)?.offer;
  let reason = materialFleaReason(item, mode, context?.playerStatus?.pmcLevel);
  // 单价估值可能回退到均价或基准价，不能据此认定跳蚤在售。
  if (!reason && (!hasFleaQuote(record) || !Number.isSafeInteger(record.last))) reason = '跳蚤暂无在售报价';
  if (cash && (reason || cash.p <= record.last)) {
    mat.source = 'trader';
    mat.traderId = traderIdFor(cash.t);
    mat.buyUnit = cash.p;
  } else if (!reason) {
    mat.source = 'flea';
    mat.buyUnit = record.last;
  } else mat.reason = reason;
}

// 单批独立核算。库存读取失败时不推算缺口，成功读取但未记录的物品按 0 件估算。
export function recipeAccess(mats, mode, context, cashSnapshot) {
  if (context?.mode && context.mode !== mode) context = null;
  const stock = context?.recipeStock;
  const collection = { mode, inventory:{ byMode:{ [mode]:stock } }, stashBalances:context?.stashBalances };
  const rows = combine(mats);
  const remaining = new Map(), missing = new Set();
  let buyCost = 0, toolBuyCost = 0, unknown = false;
  for (const row of rows) {
    const { id, count } = row;
    Object.assign(row, { held:null, gap:null, recorded:false, source:'missing', traderId:null, buyUnit:null, reason:'' });
    const available = hideoutStock({item:id, count}, collection);
    if ((!stock && !(available.currency && available.recorded)) || !Number.isFinite(count) || count <= 0) {
      row.reason = !stock ? '库存读取失败' : '材料数量未知';
      unknown = true;
      continue;
    }
    if (available.currency && available.held == null) {
      row.reason = '余额未记录';
      unknown = true;
      continue;
    }
    row.recorded = available.recorded;
    row.held = remaining.get(id) ?? available.held ?? 0;
    // 滤水器一次只消耗 0.66 件，但缺货时仍需整件买入。
    const need = Math.ceil(count);
    remaining.set(id, Math.max(0, row.held - need));
    row.gap = Math.max(0, need - row.held);
    if (!row.gap) {
      row.source = 'stock';
      continue;
    }
    missing.add(id);
    purchase(row, mode, context, cashSnapshot);
    if (row.buyUnit != null) {
      buyCost += row.buyUnit * row.gap;
      if (row.tool) toolBuyCost += row.buyUnit * row.gap;
    }
  }
  const reachable = rows.every(r => r.source !== 'missing');
  // 购置工具只在第一次缺少时发生。保留备齐一批的总金额，日常制作按耗材单独估算。
  const priced = reachable && Number.isFinite(buyCost);
  return { mats:rows, ready:reachable && !missing.size, reachable, missingCount:unknown ? null : missing.size,
    buyCost:priced ? buyCost : null, materialBuyCost:priced ? buyCost - toolBuyCost : null, toolBuyCost:priced ? toolBuyCost : null };
}
