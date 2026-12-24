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
  const api = { blockedOnFlea, fleaQuote };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.AquaFleaMarket = api;
})();
