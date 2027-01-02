import * as flea from './flea-market.js';
import { cashOfferSnapshotFor, cashOffersFor, offerMissingUnlocks, traderIdFor } from './offer-unlocks.js';
import { RUB_ID } from './library-collection.js';

const { blockedOnFlea, fleaBuyLevel, openTraderPrice, hasFleaQuote, fleaListingFee } = flea.default || globalThis.AquaFleaMarket;
const positive = value => Number.isSafeInteger(value) && value > 0;

// 商人、等级、解锁任务和兑换材料属于报价，不能先按物品取最低价再筛选。
export function resaleOffers({economy, market, cashUnlocks}, mode, context, discount = {}) {
  const rows = [], traders = new Set();
  const skipped = { market:0, cost:0, profit:0 };
  if (!['regular','pve'].includes(mode)) return { rows, traders, skipped };
  const items = new Map(economy.items.map(it=>[it.id,it]));
  const snapshot = cashOfferSnapshotFor(cashUnlocks,economy,mode);
  const quotes = new Map();
  for (const it of items.values()) {
    const p = it.p?.[mode];
    const offers = cashOffersFor(it,p?.buy,snapshot) || [];
    const competition = openTraderPrice(offers);
    const direct = competition && p?.last >= competition ? competition : null;
    quotes.set(it.id,{ offers,direct });
  }
  function add(it, offer, kind, count, cost, key, estimated = false) {
    const traderId = traderIdFor(kind==='cash' ? offer.t : offer.traderId || offer.trader);
    if (!traderId) return;
    traders.add(traderId);
    const p = it?.p?.[mode];
    if (blockedOnFlea(it) || !hasFleaQuote(p) || !positive(p.last)) { skipped.market++; return; }
    if (!positive(count) || !positive(cost)) { skipped.cost++; return; }
    // 一批多件只在最后取整一次，避免按单件扣费后再乘数量产生误差。
    const fee = fleaListingFee(p.feeBase ?? p.base,p.last,count,discount.level,discount.extra);
    if (fee == null) { skipped.market++; return; }
    const profit = count*p.last - fee - cost;
    if (profit <= 0) { skipped.profit++; return; }
    const missing = offerMissingUnlocks(kind,kind==='cash' ? {...offer,itemId:it.id} : offer,context);
    const sellLevel = it.minFleaSell || fleaBuyLevel(it);
    if (sellLevel && !(context?.playerStatus?.pmcLevel >= sellLevel)) missing.push({type:'pmc',level:sellLevel});
    rows.push({key,it,name:it.name,traderId,level:offer.level,kind,count,buy:cost,flea:p.last,fee,profit,
      margin:100*profit/cost,missing,sellLevel,direct:quotes.get(it.id).direct,estimated,
      recipe:kind==='barter' ? offer : null});
  }
  for (const [id,{offers}] of quotes) {
    for (const [i,offer] of offers.entries()) {
      if (offer) add(items.get(id),offer,'cash',1,offer.p,id+'|'+offer.t+'|'+i);
    }
  }
  for (const recipe of market?.barters || []) {
    if (recipe.mode !== mode) continue;
    // 不把全批成本重复分摊给几种不同产物。当前快照所有兑换都只有一种产物。
    if (recipe.reward?.length !== 1) { skipped.cost++; continue; }
    const product = recipe.reward[0];
    let cost = 0, estimated = false;
    for (const mat of recipe.require || []) {
      if (mat.tool) continue;
      const item = items.get(mat.item), price = item?.p?.[mode];
      const unit = mat.item === RUB_ID ? 1 : price?.last ?? price?.avg ?? price?.base;
      if (!positive(unit) || !positive(mat.count)) { cost = 0; break; }
      if (mat.item !== RUB_ID && (blockedOnFlea(item) || !hasFleaQuote(price) || !positive(price.last))) estimated = true;
      cost += unit*mat.count;
    }
    add(items.get(product.item),recipe,'barter',product.count,cost,'barter|'+recipe.id,estimated);
  }
  return { rows, traders, skipped, fetchedAt:snapshot?.fetchedAt };
}

export function filterResale(rows, filters, unlocked) {
  const ids = filters.resaleTraders && new Set(filters.resaleTraders);
  return rows.filter(row=>(!ids || ids.has(row.traderId)) &&
    (!filters.resaleLevel || String(row.level) === filters.resaleLevel) &&
    (!filters.resaleKind || row.kind === filters.resaleKind) &&
    (!unlocked || !row.missing.length) &&
    (!filters.resaleHideDirect || !row.direct) &&
    (!filters.resalePriced || !row.estimated));
}
