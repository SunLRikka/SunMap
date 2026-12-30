import { priceAnalysis } from './price-analysis.js';

const DAY = 86400000;
const positive = n => Number.isSafeInteger(n) && n > 0;
export const currencies = { RUB: '₽', EUR: '€', USD: '$' };
export const timeSlot = at => Math.floor(new Date(at).getHours() / 4);

// 只取原模式的最低挂单。updated 会随物品资料变化，未必代表交易所刚刚扫描过。
export function snapshotOffer(item, mode, fetchedAt, blocked) {
  if (blocked || !['regular', 'pve'].includes(mode)) return null;
  const q = item?.p?.[mode];
  if (!positive(q?.last) || !positive(q.offers) || q.currency && q.currency !== 'RUB') return null;
  const age = Date.parse(fetchedAt) - Date.parse(q.scan);
  if (!(age >= 0 && age <= 2 * DAY)) return null;
  if (mode === 'pve' && JSON.stringify(q) === JSON.stringify(item.p.regular)) return null;
  return q.last;
}

export function seasonComparison({ item, mode, baseline, economy, blocked, currency }) {
  if (baseline?.schema !== 1 || !['regular','pve'].includes(mode)) return null;
  const before = baseline.prices?.[item.id]?.[mode === 'regular' ? 0 : 1];
  const after = snapshotOffer(item, mode, economy?.fetchedAt, blocked);
  const comparable = currency === 'RUB' && positive(before) && after &&
    economy.source?.startsWith('json.tarkov.dev') && Date.parse(economy.fetchedAt) >= Date.parse(baseline.s2?.economyAt);
  const recipes = baseline.recipes?.[mode];
  return {
    before: currency === 'RUB' && positive(before) ? before : null,
    after: comparable ? after : null,
    change: comparable ? (after / before - 1) * 100 : null,
    changes: recipes?.changes?.[item.id] || [],
    uses: recipes?.uses?.[item.id],
  };
}

// 一封成交消息可能在多个日志里出现。金额为整笔货款，不能把数量大的一笔当成多次成交。
export function ledgerSales(notes, mode, now) {
  const rows = [];
  if (notes?.mode !== mode || !notes.available || !Array.isArray(notes.sales)) return rows;
  const seen = new Set();
  for (const s of notes.sales) {
    if (!s?.id || seen.has(s.id) || !s.itemId || (s.mode && s.mode !== mode) ||
        !positive(s.qty) || !positive(s.amount) || !positive(s.at) || s.at > now ||
        !Object.hasOwn(currencies, s.currency)) continue;
    seen.add(s.id);
    const expiry = positive(s.expiresAt) && s.expiresAt > s.at ? s.expiresAt : null;
    const status = !expiry ? 'unknown' : expiry <= now ? 'elapsed' : expiry - now <= DAY ? 'soon' : 'later';
    rows.push({ ...s, expiresAt: expiry, unit: s.amount / s.qty, status });
  }
  return rows.sort((a, b) => b.at - a.at);
}

function quantile(sorted, ratio) {
  const index = (sorted.length - 1) * ratio;
  const low = Math.floor(index);
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (index - low);
}

function distribution(rows) {
  const sorted = rows.map(s => s.unit).sort((a, b) => a - b);
  return { count: rows.length, median: sorted.length ? quantile(sorted, .5) : null,
    low: sorted.length ? quantile(sorted, .25) : null, high: sorted.length ? quantile(sorted, .75) : null };
}

// 回看最近 30 笔，用该笔之前的成交估计其单价。同秒成交没有可靠先后，
// 不使用当前挂单去调整过去的预测，以免把未来价格泄漏给历史样本。
export function checkMarketHistory(current) {
  const errors = [];
  const recent = [...current].sort((a, b) => b.at - a.at);
  for (const row of recent.slice(0, 30)) {
    const past = recent.filter(s => s.at < row.at);
    if (past.length < 3) break;
    const same = past.filter(s => timeSlot(s.at) === timeSlot(row.at));
    const center = distribution(same.length >= 3 ? same : past).median;
    errors.push(Math.abs(center / row.unit - 1));
  }
  return errors.length < 3 ? null : { count: errors.length, error: quantile(errors.sort((a,b) => a-b), .5) };
}

// 当前版成交与同一时段优先。样本少时回退全天，再退到近期挂单。PVPS 的卢布快照
// 只供估值，不能把卢布报价折算成赛季欧元，也不能用上季成交填补本季空缺。
export function estimateMarket({ item, sales, mode, currency, now, slot, blocked, offers, fetchedAt }) {
  const q = item?.p?.[mode] || {};
  const quoteAt = Date.parse(q.scan);
  const fresh = Number.isFinite(quoteAt) && quoteAt <= now && now - quoteAt <= 2 * DAY;
  const last = !blocked && offers !== 0 && positive(q.last) ? q.last : null;
  const history = blocked ? [] : priceAnalysis(q, 168).points.filter(p => p.at <= now);
  const rows = sales.filter(s => s.itemId === item.id && s.currency === currency && s.at <= now);
  const s1 = distribution(rows.filter(s => s.season === 1));
  const s2 = distribution(rows.filter(s => s.season === 2));
  const current = rows.filter(s => s.season === 2 && s.at >= now - 28 * DAY);
  const bySlot = Array.from({length: 6}, (_, n) => distribution(current.filter(s => timeSlot(s.at) === n)));
  const sameTime = bySlot[slot]?.count >= 3;
  const sample = sameTime ? bySlot[slot] : distribution(current);
  const result = { last, history, quoteAt, fresh, s1, s2, current, bySlot, sameTime, sample, prediction: null };
  if (blocked || offers === 0) return result;
  const anchor = fresh && currency === 'RUB' && mode !== 'pvps' && (!q.currency || q.currency === currency) &&
    positive(offers ?? q.offers) && !(mode === 'pve' && JSON.stringify(q) === JSON.stringify(item.p?.regular)) ? last : null;
  if (sample.count >= 3) {
    // 挂单不能当成已成交，仅用它校正近期个人价位；限幅避免单个异常低价拖偏整组。
    const adjustment = anchor ? Math.max(-.1, Math.min(.1, (anchor / sample.median - 1) / 4)) : 0;
    result.check = checkMarketHistory(current);
    result.prediction = { source: 'sales', adjustment, low: sample.low * (1 + adjustment),
      mid: sample.median * (1 + adjustment), high: sample.high * (1 + adjustment) };
  } else if (anchor && positive(q.low24) && positive(q.high24) && q.high24 >= q.low24) {
    // 没有足够个人样本时只报告观察到的波动区间，不制造分时成交曲线。
    result.prediction = { source: 'offers', low: q.low24, mid: anchor, high: q.high24 };
  }
  return result;
}

// 不把要求战局中找到的交付物计入可购买需求，也不把可重复使用的工具当成消耗。
// 对照的常规服配方只用于解释赛季差异，不推断它就是 S1。
export function demandForItem(id, mode, market, requirements) {
  const direct = [], found = [], upgrades = [], reusable = [];
  const tasks = requirements?.modes?.[mode];
  for (const task of tasks?.[id] || []) (task.foundInRaid ? found : direct).push(task);
  for (const station of market?.hideout?.modules || []) {
    for (const level of station.levels || []) {
      for (const need of level.requirements || []) {
        if (need.item === id) upgrades.push({ station, level: level.level, count: need.count });
      }
    }
  }
  function recipes(key, scope) {
    const rows = [];
    for (const r of market?.[key] || []) {
      if (r.mode !== scope) continue;
      for (const need of r.require || []) {
        if (need.item !== id) continue;
        const row = { count: need.count, level: r.level, output: r.reward?.[0]?.item, recipe: r,
          trader: r.trader, station: r.stationId };
        if (!need.tool) rows.push(row);
        else if (scope === mode) reusable.push(row);
      }
    }
    return rows;
  }
  const crafts = recipes('crafts', mode), barters = recipes('barters', mode);
  const hasMode = scope => ['crafts', 'barters'].every(k => market?.[k]?.some(r => r.mode === scope));
  const comparison = mode === 'pvps' && hasMode('pvps') && hasMode('regular')
    ? { crafts: recipes('crafts', 'regular'), barters: recipes('barters', 'regular') } : null;
  return { direct, found, upgrades, reusable, crafts, barters, comparison,
    hasTasks: !!tasks, hasRecipes: hasMode(mode), hasHideout: !!market?.hideout?.modules };
}

// 用同模式、同一份市场快照估算配方能承受的原料单价。缺少任一消耗品或产物报价时跳过，
// 不能把缺价材料当作免费；工具可复用，不能按每次制作都买一件计价。
export function craftBudget(id, crafts, priceFor) {
  let best = null;
  for (const {recipe} of crafts) {
    if (recipe.reward?.length !== 1) continue;
    const product = recipe.reward[0];
    const price = priceFor(product.item);
    if (!positive(price) || !(product.count > 0)) continue;
    let remaining = price * product.count, units = 0;
    for (const need of recipe.require) {
      if (need.tool) continue;
      if (!(need.count > 0)) { remaining = null; break; }
      if (need.item === id) units += need.count;
      else {
        const cost = priceFor(need.item);
        if (!positive(cost)) { remaining = null; break; }
        remaining -= cost * need.count;
      }
    }
    if (remaining == null || !units) continue;
    const ceiling = Math.floor(remaining / units);
    if (!best || ceiling > best.ceiling) best = { ceiling, output: product.item };
  }
  return best;
}
