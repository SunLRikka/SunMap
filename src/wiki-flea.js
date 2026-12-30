'use strict';

const { snapshotOffer, trustedSource, priorScans } = require('../renderer/common/flea-market');
const MODES = { regular: 'pvp', pve: 'pve', pvps: 'season' };
const price = n => Number.isSafeInteger(n) && n > 0;

function median(values) {
  const sorted = values.sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round((sorted[mid] + sorted[sorted.length - 1 - mid]) / 2);
}

function parseWikiFlea(html, mode) {
  // Cookie 被忽略或 CDN 返回其他模式时，不能拿默认 PVP 行情覆盖 PVE。
  const config = html.match(/<script\b[^>]*id=["']tarkov-config["'][^>]*>([^<]*)<\/script>/i);
  if (!Object.hasOwn(MODES, mode) || !config) return null;
  try { if (JSON.parse(config[1]).mode !== MODES[mode]) return null; } catch { return null; }
  const match = html.match(/跳蚤当前报价数量\s*<\/div>\s*<div\b[^>]*>\s*([\d,]+)\s*</);
  const offers = match ? Number(match[1].replaceAll(',', '')) : null;
  const result = Number.isSafeInteger(offers) ? { offers } : {};
  const canvas = html.match(/<canvas\b[^>]*\btarkov-price-chart\b[^>]*>/i)?.[0] || '';
  function series(key) {
    const raw = canvas.match(new RegExp(`\\bdata-${key}=["']([^"']*)["']`))?.[1];
    try {
      const data = JSON.parse(raw?.replace(/&quot;|&#34;/g, '"') || '[]');
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  }
  const labels = series('labels'), high = series('price'), low = series('price-min');
  if (labels.length === high.length && high.length === low.length) {
    // 按同一时刻配对，避免坏点造成整条曲线错位。单个瞬时极值不应左右参考价。
    const history = labels.map((label, i) => [label, low[i], high[i]])
      .filter(([label, l, h]) => typeof label === 'string' && label && price(l) && price(h) && h >= l)
      .slice(-336);
    if (history.length >= 3) {
      result.history = history;
      const recent = history.slice(-30);
      result.buy = median(recent.map(([, l]) => l));
      result.sell = median(recent.map(([, l, h]) => (l + h) / 2));
    }
  }
  return Object.keys(result).length ? result : null;
}

function carryScans(current, oldItem, mode, previousAt, fetchedAt) {
  if (mode === 'pvps') return;
  const end = Date.parse(current.scan);
  const prior = oldItem.p[mode];
  const scan = Date.parse(prior.scan);
  if (!(scan <= Date.parse(previousAt) && scan <= end && end <= fetchedAt) || prior.base !== current.base) return;
  // 图表 samples 可用资料更新时间，滚动估值只能用真实扫描。无挂单时保留已验证的更早记录。
  const records = Array.isArray(prior.scanHistory)
    ? prior.scanHistory.filter(row => Array.isArray(row) && row[0] < scan) : [];
  const last = snapshotOffer(oldItem, mode, previousAt);
  if (last) records.push([scan, last, prior.base]);
  const history = priorScans(records, current.base, end);
  if (history.length) current.scanHistory = history;
}

async function syncWikiFlea(items, previous, { mode, ids, fetchedAt, fetchPage = fetch, now = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const oldItems = Array.isArray(previous) ? previous : previous?.items;
  const old = new Map(Array.isArray(oldItems) ? oldItems.filter(item => item?.id).map(item => [item.id, item]) : []);
  const at = Date.parse(fetchedAt);
  const trusted = trustedSource(previous?.source) &&
    Date.parse(previous.fetchedAt) <= at;
  for (const item of items) {
    const oldItem = old.get(item.id);
    for (const key of Object.keys(MODES)) {
      const previousPrice = oldItem?.p?.[key];
      const current = item.p[key];
      // 常规刷新不请求 Wiki。仅保留真实的旧快照，近期每 3 小时一个点，前六天每天一个点。
      if (current && previousPrice) {
        if (trusted) carryScans(current, oldItem, key, previous.fetchedAt, at);
        const end = Date.parse(current.updated || current.scan);
        const prior = Date.parse(previousPrice.updated || previousPrice.scan);
        const samples = new Map();
        const rows = Array.isArray(previousPrice.samples) ? previousPrice.samples : [];
        for (const pair of [...rows, [prior, previousPrice.offers === 0 ? null : previousPrice.last]]) {
          if (!Array.isArray(pair)) continue;
          const [at, value] = pair, age = end - at;
          if (!price(value) || !Number.isSafeInteger(at) || !(age > 0 && age <= 7 * 86400000)) continue;
          const slot = age <= 86400000 ? 'recent-' + Math.floor(at / 10800000) : Math.floor(at / 86400000);
          samples.set(slot, [at, value]);
        }
        if (samples.size) current.samples = [...samples.values()];
      }
      const cached = previousPrice?.wikiFlea;
      if (!cached || !item.p[key] || now - cached.at > 24 * 3600_000) continue;
      // 历史曲线可跨刷新复用，旧报价数不能盖过新快照。
      const { offers, ...curve } = cached;
      if (curve.history) item.p[key].wikiFlea = curve;
    }
  }
  if (!Object.hasOwn(MODES, mode) || !ids?.size) return 0;
  // 常规行情完全使用 tarkov.dev。只有明确点名的维护请求才访问中文站。
  const batch = items.filter(it => ids.has(it.id) && /^[a-f0-9]{24}$/.test(it.id) && it.p[mode]).slice(0, 2);
  let updated = 0;
  for (const item of batch) {
    if (item !== batch[0]) await wait(30000);
    try {
      const response = await fetchPage('https://www.eftarkov.com/item/' + item.id, {
        redirect: 'manual', headers: { Cookie: 'tarkov_mode=' + MODES[mode] }, signal: AbortSignal.timeout(4000),
      });
      if (!response.ok || response.headers?.has('retry-after')) { await response.body?.cancel(); break; }
      const html = await response.text();
      if (/overload\s+limit/i.test(html)) break;
      const quote = parseWikiFlea(html, mode);
      if (!quote) break;
      const cached = item.p[mode].wikiFlea;
      item.p[mode].wikiFlea = quote.history ? { ...quote, at: now } : { ...cached, ...quote };
      updated++;
    } catch { break; } // Wiki 不可用仍发布常规行情。
  }
  return updated;
}

module.exports = { parseWikiFlea, syncWikiFlea };
