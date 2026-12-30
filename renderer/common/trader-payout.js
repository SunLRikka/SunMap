'use strict';
(() => {
// 旧包只有一级回收价。2026-12-31 的三模式 traders.levels.payRate 相同，表内为百分数。
// 随行情下发的逐档系数优先，角色等级或声望不能替代商人忠诚度。
const fallback = {
  '54cb50c76803fa8b248b4571': [41, 43, 45, 47],
  '54cb57776803fa99248b456e': [44, 46, 48, 50],
  '58330581ace78e27b8b10cee': [44, 46, 48, 50],
  '5935c25fb3acc3127c3d8cd9': [41, 43, 45, 47],
  '5a7c2eca46aef81a7ca2145d': [44, 46, 48, 50],
  '5ac3b934156ae10c4430e83c': [44, 46, 48, 50],
  '5c0647fdd443bc2504c2d371': [44, 46, 48, 50],
  '6617beeaa9cfa777ca915b7c': [40, 45, 45, 50],
};

function traderOffers(quote, status, mode, traders) {
  // 快照的 p 已折算成卢布。带其他币种的原价不能直接和 RUB 比，排序也不改原快照。
  const offers = (Array.isArray(quote?.sell) ? quote.sell : []).filter(offer =>
    typeof offer?.t === 'string' && offer.t.trim() && Number.isSafeInteger(offer.p) && offer.p > 0 &&
    (offer.currency == null || offer.currency === 'RUB'));
  const adjusted = !status?.traders || !['pve','regular','pvps'].includes(mode) ? offers : offers.map(offer => {
    const level = status.traders[offer?.t]?.level;
    if (!Number.isInteger(level) || level < 1 || level > 4) return offer;
    const rates = traders?.[offer.t]?.payRates?.[mode] ?? fallback[offer.t];
    const baseRate = rates?.[0], rate = rates?.[level - 1];
    if (![baseRate,rate].every(n => Number.isInteger(n) && n > 0 && n <= 100)) return offer;
    // 枪械、组合装等回收价可能扣除了配件，不能直接拿整件基础价乘系数。
    const base = quote.base;
    if (!Number.isSafeInteger(base) || base <= 0 || Math.abs(offer.p - base * baseRate / 100) > 1) return offer;
    const p = rate === baseRate ? offer.p : Math.floor(base * rate / 100);
    if (!Number.isSafeInteger(p) || p <= 0) return offer;
    return { ...offer, p, level, payRate:rate, originalPrice:offer.p };
  });
  return adjusted.sort((a,b) => b.p - a.p);
}

function bestTraderOffer(quote, status, mode, traders) {
  return traderOffers(quote, status, mode, traders)[0] || null;
}

const api = { traderOffers, bestTraderOffer };
if (typeof module !== 'undefined') module.exports = api;
else globalThis.SunMapTraderPayout = api;
})();
