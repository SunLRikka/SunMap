'use strict';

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

function stashSubtotal(unitPrice, stackCount) {
  return unitPrice * stackCount;
}

module.exports = { parseStashBalances, validStashBalances, stashUnitValue, stashSubtotal };
