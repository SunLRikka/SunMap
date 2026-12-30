'use strict';

const { fleaAccess } = require('./item-demand');
const { listingOutcome, fleaQuote } = require('../renderer/common/flea-market');
const CURRENCIES = { '₽': 'rub', '$': 'usd', '€': 'eur' };

function parseStashBalances(reply) {
  const lines = reply?.lines;
  const reliable = Array.isArray(lines) ? lines.filter(row => Number(row.confidence) >= .86) : null;
  const text = (reliable ? reliable.map(row => row.text).join(' ') : String(reply || '')).normalize('NFKC');
  const matches = Object.entries(CURRENCIES).map(([symbol, key]) => {
    const escaped = symbol === '$' ? '\\$' : symbol;
    const numbers = [...text.matchAll(new RegExp(escaped + '\\s*(\\d{1,3}(?:[ ,.]\\d{3})+|\\d+)(?![\\d/])', 'gu'))];
    if (numbers.length !== 1) return [key, null];
    return [key, Number(numbers[0][1].replace(/[ ,.]/g, ''))];
  });
  const snapshot = Object.fromEntries(matches);
  // ₽ 常被读为拉丁 P 或西里尔 Р。只信右上角同一行完整的三栏，不能从任意物品文字提取 P。
  if (reliable && !text.includes('₽') && snapshot.eur != null && snapshot.usd != null) {
    const amounts = reliable.flatMap(({ text, box }) => {
      const match = String(text).normalize('NFKC').match(/^\s*([PР€$])\s*(\d{1,3}(?:[ ,.]\d{3})+|\d+)\s*$/u);
      if (!match || !Array.isArray(box) || box.length !== 4) return [];
      const xs = box.map(p => p?.[0]), ys = box.map(p => p?.[1]);
      return [{ symbol: match[1], amount: Number(match[2].replace(/\D/g, '')),
        left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }];
    }).sort((a, b) => a.left - b.left);
    const [rub, eur, usd] = amounts;
    if (amounts.length === 3 && /^[PР]€\$$/.test(amounts.map(a => a.symbol).join('')) &&
        rub.right < eur.left && eur.right < usd.left &&
        Math.max(...amounts.map(a => a.top)) < Math.min(...amounts.map(a => a.bottom)) &&
        eur.amount === snapshot.eur && usd.amount === snapshot.usd) snapshot.rub = rub.amount;
  }
  return validStashBalances(snapshot) ? snapshot : null;
}

function validStashBalances(snapshot) {
  return snapshot === null || Boolean(snapshot && Object.values(CURRENCIES).every(key =>
    Number.isSafeInteger(snapshot[key]) && snapshot[key] >= 0));
}

function stashUnitValue(item, mode) {
  const prices = item?.p?.[mode] || item?.p?.regular;
  if (!prices) return 0;
  return Math.max(0, Number(prices.last) || 0, ...Object.values(prices.sell || {}).map(entry => Number(entry?.p ?? entry?.price ?? entry) || 0));
}

// 任务是否需要和能以什么价格出手是两个判断。跳蚤出售按上架等级并扣手续费，
// 未录等级、禁售、没有有效报价的物品不把挂单价当现金。
function stashOffer(item, mode, { pmcLevel, intelligence, management, traderName = String, priceOnly = false } = {}) {
  const prices = item?.p?.[mode];
  const best = (Array.isArray(prices?.sell) ? prices.sell : []).reduce((prev, row) =>
    row?.t && Number.isSafeInteger(row.p) && row.p > (prev?.p || 0) ? row : prev, null);
  const access = fleaAccess(item, pmcLevel, false, mode);
  const level = access.list;
  const { referenceSell, offers } = fleaQuote(prices);
  const ask = Math.min(prices?.last || 0, referenceSell || 0);
  const blocked = access.blocked ? '跳蚤禁售' : access.season ? '赛季交易待核对'
    : !level || !pmcLevel ? '上架等级待核对' : pmcLevel < level ? '跳蚤上架需 ' + level + ' 级'
    : !(offers > 0 && ask > 0) ? '跳蚤暂无挂单' : '';
  const discount = intelligence >= 3 && management > 0 ? .003 * management : 0;
  const listing = blocked ? null : listingOutcome(prices.base, ask, intelligence, discount);
  const fee = listing?.fee;
  const market = listing && listing.net > (best?.p || 0);
  const unitPrice = market ? listing.net : best?.p || 0;
  if (priceOnly) return { unitPrice };
  const trader = best ? traderName(best.t) : '';
  return { unitPrice, source: market ? '跳蚤净价' : trader || '无报价', traderId: !market && best ? best.t : null,
    saleNote: [blocked || (fee != null ? '跳蚤挂价 ' + ask.toLocaleString('zh-CN') + ' ₽，每件扣费约 ' +
      fee.toLocaleString('zh-CN') + ' ₽' : '跳蚤手续费待核对'),
      best ? trader + ' 回收 ' + best.p.toLocaleString('zh-CN') + ' ₽' : '暂无商人回收价'].join(' · ') };
}

function stashAdvice(need, offer) {
  if (need.canSell && !offer.unitPrice) return { ...need, canSell: false, keepReason: '暂无可确认的卖价' };
  return need;
}

function stashSubtotal(unitPrice, stackCount) {
  return unitPrice * stackCount;
}

module.exports = { parseStashBalances, validStashBalances, stashUnitValue, stashOffer, stashAdvice, stashSubtotal };
