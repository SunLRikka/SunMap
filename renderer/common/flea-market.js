'use strict';

// 主进程和资料库都要处理同一批旧快照，不能只在下次抓取时纠正。
(() => {
  const positive = n => Number.isSafeInteger(n) && n > 0;
  function blockedOnFlea(item) {
    if (!item || item.fleaAllowed === false) return true;
    // 弹药（如 M856）同时带 noFlea 和具体解锁等级。0 和 99 不能证明可交易。
    const gatedAmmo = item.types?.includes('ammo') && positive(item.minFlea) && item.minFlea < 99;
    return !!item.types?.includes('noFlea') && !gatedAmmo;
  }

  // 账本、历史索引与需求模型共用同一批可信挂单。资料更新时间不能代替市场扫描时间。
  function snapshotOffer(item, mode, fetchedAt, blocked = blockedOnFlea(item)) {
    if (blocked || !['regular', 'pve'].includes(mode)) return null;
    const q = item?.p?.[mode];
    if (!positive(q?.last) || !positive(q.offers) || q.currency && q.currency !== 'RUB') return null;
    const age = Date.parse(fetchedAt) - Date.parse(q.scan);
    if (!(age >= 0 && age <= 48 * 3600000)) return null;
    if (mode === 'pve' && JSON.stringify(q) === JSON.stringify(item.p.regular)) return null;
    return q.last;
  }

  function fleaQuote(record) {
    const wiki = record?.wikiFlea;
    const fallback = [record?.avg, record?.last].find(positive) ?? null;
    const offers = wiki?.offers ?? record?.offers;
    return {
      offers: Number.isSafeInteger(offers) && offers >= 0 ? offers : null,
      referenceBuy: positive(wiki?.buy) ? wiki.buy : fallback,
      referenceSell: positive(wiki?.sell) ? wiki.sell : fallback,
    };
  }
  // 2026-12-30 中文 Wiki 物品页计算器。两项费率均为 5%，合计折扣后取整。
  // 角色进度中没有藏身处管理技能等级，仅自动带入情报中心。手动试算可另传额外减免比例。
  function rawFee(base, quote, intelligenceLevel, extraDiscount) {
    const ratio = Math.log10(quote / base);
    const power = n => n > 0 ? n ** 1.08 : n;
    const reduction = Math.min(.95, (intelligenceLevel >= 3 ? .3 : 0) + extraDiscount);
    return .05 * (base * 4 ** power(-ratio) + quote * 4 ** power(ratio)) * (1 - reduction);
  }

  function fleaListingFee(base, quote, count = 1, intelligenceLevel = 0, extraDiscount = 0) {
    if (![base, quote, count].every(positive) || !Number.isFinite(extraDiscount) || extraDiscount < 0 || extraDiscount > .95) return null;
    const total = Math.round(count * rawFee(base, quote, intelligenceLevel, extraDiscount));
    return Number.isSafeInteger(total) ? total : null;
  }

  function listingOutcome(base, price, intelligenceLevel = 0, extraDiscount = 0) {
    const fee = fleaListingFee(base, price, 1, intelligenceLevel, extraDiscount);
    return fee == null ? null : { price, fee, net:price-fee };
  }

  // 先找平滑曲线的峰值，避免取整导致的长平台让搜索提前收敛。它不保证能按该价成交。
  function bestFleaListing(base, intelligenceLevel = 0, extraDiscount = 0) {
    if (fleaListingFee(base, base, 1, intelligenceLevel, extraDiscount) == null) return null;
    const net = p => p - rawFee(base, p, intelligenceLevel, extraDiscount);
    let lo = base, hi = 2 * base;
    while (hi < Number.MAX_SAFE_INTEGER / 2 && net(hi) > net(hi/2)) hi *= 2;
    while (hi-lo > 4) {
      const step = Math.floor((hi-lo)/3);
      if (net(lo+step) < net(hi-step)) lo += step;
      else hi -= step;
    }
    let peak = lo;
    for (let p=lo+1; p<=hi; p++) if (net(p)>net(peak)) peak = p;
    return listingOutcome(base, peak, intelligenceLevel, extraDiscount);
  }

  const api = { blockedOnFlea, snapshotOffer, fleaQuote, fleaListingFee, listingOutcome, bestFleaListing };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.AquaFleaMarket = api;
})();
