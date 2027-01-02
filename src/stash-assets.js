'use strict';

const { validCondition } = require('./stash-condition');
const { fleaAccess } = require('./item-demand');
const { blockedOnFlea, hasFleaQuote, listingOutcome, fleaQuote, fleaDiscount } = require('../renderer/common/flea-market');
const { bestTraderOffer } = require('../renderer/common/trader-payout');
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
    // OCR 会把相邻币种合在同一个框内。每个框必须完全由货币组成，再按实际位置校验整行。
    const amounts = reliable.flatMap(({ text, box }) => {
      if (!Array.isArray(box) || box.length !== 4) return [];
      const value = String(text).normalize('NFKC').trim();
      const fields = value.split(/(?=[PР€$])/u).map(part =>
        part.trim().match(/^([PР€$])\s*(\d{1,3}(?:[ ,.]\d{3})+|\d+)$/u));
      if (!fields.length || fields.some(m => !m)) return [];
      const xs = box.map(p => p?.[0]), ys = box.map(p => p?.[1]);
      if (![...xs, ...ys].every(Number.isFinite)) return [];
      return [{ fields, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }];
    }).sort((a, b) => a.left - b.left);
    const fields = amounts.flatMap(a => a.fields);
    if (/^[PР]€\$$/u.test(fields.map(m => m[1]).join('')) &&
        amounts.every((a, i) => !i || amounts[i-1].right < a.left) &&
        Math.max(...amounts.map(a => a.top)) < Math.min(...amounts.map(a => a.bottom))) {
      snapshot.rub = Number(fields[0][2].replace(/\D/g,''));
    }
  }
  return validStashBalances(snapshot) ? snapshot : null;
}

function validStashBalances(snapshot) {
  return snapshot === null || Boolean(snapshot && Object.values(CURRENCIES).every(key =>
    Number.isSafeInteger(snapshot[key]) && snapshot[key] >= 0));
}

function stashUnitValue(item, mode, { status, traders } = {}) {
  const prices = item?.p?.[mode];
  if (!prices) return 0;
  const sell = Array.isArray(prices.sell) ? prices.sell : Object.entries(prices.sell || {}).map(([t, entry]) =>
    ({t, p: entry?.p ?? entry?.price ?? entry, currency: entry?.currency}));
  const vendor = bestTraderOffer({ ...prices, sell }, status, mode, traders);
  const last = !blockedOnFlea(item) && hasFleaQuote(prices) && Number.isSafeInteger(prices.last) ? prices.last : 0;
  return Math.max(0, last, vendor?.p || 0);
}

// 任务是否需要和能以什么价格出手是两个判断。跳蚤出售按上架等级并扣手续费，
// 未录等级、禁售、没有有效报价的物品不把挂单价当现金。
function stashOffer(item, mode, { status, pmcLevel = status?.pmcLevel, intelligence, management = status?.skills?.HideoutManagement?.level,
  traderName = String, priceOnly = false, stable, traders } = {}) {
  const prices = item?.p?.[mode];
  const best = bestTraderOffer(prices, status, mode, traders);
  const access = fleaAccess(item, pmcLevel, false, mode);
  const level = access.list;
  const { referenceSell } = fleaQuote(prices);
  const ask = Number.isSafeInteger(prices?.last) ? Math.min(prices.last, referenceSell || 0) : 0;
  const known = Number.isSafeInteger(level) && level > 0 && Number.isSafeInteger(pmcLevel) && pmcLevel > 0;
  const locked = known && pmcLevel < level;
  const unavailable = access.blocked ? '不可交易' : access.season ? '赛季交易待核对'
    : !hasFleaQuote(prices, true) || ask <= 0 ? '暂无挂单' : '';
  const blocked = unavailable || (!known ? '上架等级待核对' : locked ? '跳蚤上架需 ' + level + ' 级' : '');
  const discount = fleaDiscount(intelligence, management);
  // 未达到上架等级也可比较行情，但只有当前能上架的报价才能影响卖出建议和资产估值。
  const listing = unavailable ? null : listingOutcome(prices.feeBase ?? prices.base, ask, discount.level, discount.extra);
  const fee = listing?.fee;
  const reference = !blocked && listing && stable?.[item.id];
  const estimated = reference && listingOutcome(prices.feeBase ?? prices.base, reference, discount.level, discount.extra);
  // 物资总估值仍与收集清单共用稳定参考价，出售渠道只比较实际回收价与当前挂价扣费后的净额。
  const vendorPrice = best?.p || 0;
  const unitPrice = Math.max(vendorPrice, blocked ? 0 : (estimated || listing)?.net || 0);
  if (priceOnly) return { unitPrice };
  const label = best ? traderName(best.t) : '';
  const trader = /[\p{Script=Han}]/u.test(label) ? label : traders?.[best?.t]?.name || label;
  const market = !blocked && listing?.net > vendorPrice;
  const currentPrice = market ? listing.net : vendorPrice;
  const futurePrice = locked && listing?.net > currentPrice ? listing.net : null;
  return { unitPrice, currentPrice, futurePrice, source: market ? '跳蚤净价' : trader || '无报价',
    traderId: !market && best ? best.t : null, vendorId: best?.t, vendorName: trader, vendorPrice,
    flea: { level, locked, unlocked: known && !locked, unavailable,
      price: unavailable ? null : ask, fee, net: listing?.net },
    saleNote: [estimated ? '参考挂价 '+reference.toLocaleString('zh-CN')+' ₽，扣费后 '+estimated.net.toLocaleString('zh-CN')+' ₽' : '',
      blocked || (fee != null ? '跳蚤挂价 ' + ask.toLocaleString('zh-CN') + ' ₽，每件扣费约 ' +
      fee.toLocaleString('zh-CN') + ' ₽' : '跳蚤手续费待核对'),
      best ? trader + ' 回收 ' + best.p.toLocaleString('zh-CN') + ' ₽' : '暂无商人回收价'].filter(Boolean).join(' · ') };
}

function stashAdvice(need, offer) {
  if (need.canSell && !(offer.currentPrice ?? offer.unitPrice)) return { ...need, canSell: false, keepReason: '暂无可确认的卖价' };
  return need;
}

function stashSubtotal(unitPrice, stackCount) {
  return unitPrice * stackCount;
}

// 重叠截图或手动改数后无法知道消耗了哪一件，不能拿旧格位去摊新的库存。
function conditionIndex(views) {
  const index = new Map();
  for (const v of views || []) for (const slot of v.slots || []) {
    if (!index.has(slot.id)) index.set(slot.id, []);
    index.get(slot.id).push(slot);
  }
  return index;
}

function stashEstimate(offer,total,slots) {
  const full = { ...offer, subtotal:stashSubtotal(offer.unitPrice,total),
    currentTotal:stashSubtotal(offer.currentPrice ?? offer.unitPrice,total),
    futureTotal:offer.futurePrice ? stashSubtotal(offer.futurePrice,total) : null };
  if (!slots || slots.length !== total || slots.some(s=>s.count !== 1 || s.uncertain ||
    s.recorded != null && s.recorded !== total)) return full;
  const known = slots.filter(s => validCondition(s.condition));
  if (!known.length) return full;
  const groups = new Map();
  let equivalent = total-known.length;
  for (const {condition:{current,max}} of known) {
    equivalent += current/max;
    const label = current+'/'+max;
    groups.set(label,(groups.get(label)||0)+1);
  }
  if (known.length < total) groups.set('未识别',total-known.length);
  const subtotal = Math.round(equivalent * offer.unitPrice);
  const currentTotal = Math.round(equivalent * (offer.currentPrice ?? offer.unitPrice));
  const futureTotal = offer.futurePrice ? Math.round(equivalent * offer.futurePrice) : null;
  return {...offer,subtotal,fullUnitPrice:offer.unitPrice,unitPrice:Math.round(subtotal/total),
    fullCurrentPrice:offer.currentPrice ?? offer.unitPrice,
    currentTotal,currentPrice:Math.round(currentTotal/total),futureTotal,futurePrice:futureTotal ? Math.round(futureTotal/total) : null,
    conditionText:[...groups].map(([label,n])=>label+' ×'+n).join('　'),
    saleNote:offer.saleNote+' · 满耐久单价，按余量比例估算，实际售价以游戏为准'+
      (known.length < total ? '。未识别的按整件估算' : '')};
}

module.exports = { conditionIndex, stashEstimate, parseStashBalances, validStashBalances, stashUnitValue, stashOffer, stashAdvice, stashSubtotal };
