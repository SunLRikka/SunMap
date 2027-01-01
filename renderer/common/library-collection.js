import * as flea from './flea-market.js';
const { blockedOnFlea, fleaBuyLevel } = flea.default || globalThis.AquaFleaMarket;

export const RUB_ID = '5449016a4bdc2d6f028b456f';
const COLLECTION_MODES = ['regular', 'pve', 'pvps'];
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

const currencies = new Map([
  [RUB_ID, 'rub'], ['5696686a4bdc2da3298b456a', 'usd'], ['569668774bdc2da2298b4568', 'eur'],
]);

// 仓库截图把货币单独记在余额里。FIR 是总库存的子集，不能再相加。
export function hideoutStock(req, collection) {
  const currency = currencies.get(req.item);
  const stock = collection.inventory?.byMode?.[collection.mode]?.[req.item];
  const fir = !!(req.fir || req.foundInRaid);
  const value = currency ? collection.stashBalances?.[currency] : fir ? stock?.fir : stock?.total;
  const held = currency && value == null ? null : count(value);
  const need = count(req.count);
  return { held, need, fir, currency, recorded: value != null,
    missing: held == null ? null : Math.max(0, need - held) };
}

// 交易资格与配方解锁相互独立。不能把基准价或其他模式的报价当作在售凭据。
export function materialFleaReason(item, mode, pmcLevel) {
  if (!item) return '物品资料缺失';
  if (blockedOnFlea(item)) return '跳蚤禁售';
  if (mode === 'pvps') return '请核对维和者全局任务和欧元报价';
  const level = fleaBuyLevel(item);
  if (level == null) return '跳蚤等级未知';
  if (!(pmcLevel >= level)) return '跳蚤需 PMC Lv ' + level;
  const quote = item.p?.[mode];
  if (!(quote?.last > 0) || (quote.offers != null && quote.offers <= 0)) return '跳蚤暂无在售报价';
  return '';
}

// 单级独立备料。不同设施共用同一份库存，把各级缺口相加会反复抵扣同一件东西。
export function hideoutLevelPlan(level, collection, modules, itemById, quote) {
  const { mode, pmcLevel } = collection;
  const levels = collection.hideoutLevels?.[mode] || {};
  const dependencies = (level.stationLevels || []).flatMap(req => {
    const mod = modules.get(req.station);
    const current = mod ? levels[mod.normalizedName] : null;
    return current >= req.level ? [] : [{ mod, current, level: req.level }];
  });
  const rows = (level.requirements || []).map(req => {
    const item = itemById(req.item);
    const stock = hideoutStock(req, collection);
    // 游戏会显示 1/1 但拒收装有物品的幸运 Scav 垃圾箱。库存截图无法证明它是空箱。
    const emptyCheck = stock.missing === 0 && item?.types?.includes('container') === true;
    let reason = '', estimate = null;
    if (stock.missing > 0 && !stock.currency && !stock.fir) {
      reason = materialFleaReason(item, mode, pmcLevel);
      if (!reason) {
        const price = quote(item, mode);
        if (Number.isSafeInteger(price) && price > 0 && Number.isSafeInteger(price * stock.missing)) {
          estimate = price * stock.missing;
        } else reason = '缺少可靠挂价';
      }
    }
    return { req, item, stock, emptyCheck, reason, estimate };
  });
  const missing = rows.filter(row => row.stock.missing !== 0);
  const priced = missing.filter(row => row.estimate != null);
  return {
    dependencies, rows, missing: missing.length, priced: priced.length,
    budget: priced.reduce((sum, row) => sum + row.estimate, 0),
    unrecorded: rows.some(row => !row.stock.recorded && !row.stock.currency),
    checkContainer: rows.some(row => row.emptyCheck),
    blocked: dependencies.some(dep => dep.current != null) || missing.some(row => row.stock.recorded),
  };
}

// Only these mode-specific progress fields affect the collection projection.
export function collectionProgress(quests, mode) {
  const progress = quests?.byMode?.[mode] || {};
  return {
    done: Array.isArray(progress.done) ? [...progress.done].sort() : [],
    completedObjectives: Array.isArray(progress.completedObjectives) ? [...progress.completedObjectives].sort() : [],
  };
}

export function unfinishedLevels(mod, levels) {
  const current = count(levels?.[mod.normalizedName]);
  return (mod.levels || []).filter(lv => count(lv.level) > current);
}

export function remainingHideoutCost(mod, levels, priceById) {
  return unfinishedLevels(mod, levels).reduce((sum, lv) => sum + (lv.requirements || [])
    .reduce((cost, req) => cost + count(req.count) * priceById(req.item), 0), 0);
}

/**
 * Read-only projection of one current-mode snapshot. Main resolves task identities
 * and excludes completed quests/submissions in taskNeeds before returning it.
 * The stock is shared between task and hideout demand, with FIR reserved first.
 */
export function aggregateCollection({ mode, inventory, hideoutLevels, taskNeeds, modules, priceById = () => 0, overrides = {} }) {
  if (!COLLECTION_MODES.includes(mode)) throw new Error('Invalid collection mode');
  if (!taskNeeds || typeof taskNeeds !== 'object' || Array.isArray(taskNeeds)) throw new Error('Missing resolved task needs');
  const entries = new Map();
  const get = id => {
    if (!entries.has(id)) entries.set(id, { id, tasks: [], hideout: [], taskCount: 0, hideoutCount: 0, firRequired: 0 });
    return entries.get(id);
  };
  for (const [id, rows] of Object.entries(taskNeeds)) {
    for (const row of rows || []) {
      if (!row?.name || !count(row.count)) continue;
      const e = get(id);
      e.tasks.push({ ...row });
      e.taskCount += row.count;
      if (row.fir === true) e.firRequired += row.count;
    }
  }
  const levels = hideoutLevels?.[mode] || {};
  for (const mod of modules || []) {
    for (const lv of unfinishedLevels(mod, levels)) {
      for (const req of lv.requirements || []) {
        if (!req.item || req.item === RUB_ID || !count(req.count)) continue;
        const e = get(req.item);
        const fir = req.fir === true || req.foundInRaid === true;
        e.hideout.push({ module: mod.normalizedName, level: lv.level, count: req.count, fir });
        e.hideoutCount += req.count;
        if (fir) e.firRequired += req.count;
      }
    }
  }
  const slice = inventory?.byMode?.[mode] || {};
  for (const e of entries.values()) {
    const stock = slice[e.id];
    e.held = count(stock?.total);
    e.firHeld = Math.min(e.held, count(stock?.fir));
    e.total = e.taskCount + e.hideoutCount;
    e.firRemaining = Math.max(0, e.firRequired - e.firHeld);
    e.remaining = Math.max(e.firRemaining, e.total - e.held);
    e.unit = priceById(e.id);
    e.subtotal = e.unit * e.total;
    e.remainingValue = e.unit * e.remaining;
    e.autoCollected = e.remaining === 0;
    e.override = typeof overrides[e.id] === 'boolean' ? overrides[e.id] : null;
    e.collected = e.override ?? e.autoCollected;
  }
  return entries;
}

// 缺口中的带勾部分不能靠买入补齐。逐物品封顶，避免多余库存抵消其他物品的缺口。
export function collectionCoverage(entries, quote) {
  const result = { total:0, totalRequired:0, fir:0, firRequired:0, purchase:0, unpriced:0 };
  for (const e of entries) {
    result.totalRequired += e.total;
    result.total += e.total - e.remaining;
    result.firRequired += e.firRequired;
    result.fir += e.firRequired - e.firRemaining;
    const missing = e.remaining - e.firRemaining;
    if (missing <= 0) continue;
    const price = quote(e.id);
    if (Number.isSafeInteger(price) && price > 0) result.purchase += price * missing;
    else result.unpriced += missing;
  }
  return result;
}

// 同一份库存只分配一次。先满足带勾需求，再用余量补不限来源的需求。
// 同一要求内沿用任务优先级和设施等级的既有顺序，保留列表、详情与合计的一致性。
export function collectionAllocation(entry) {
  const rows = [...entry.tasks,...entry.hideout];
  const allocations = new Map();
  let held = entry.held, fir = entry.firHeld;
  for (const strict of [true,false]) {
    for (const row of rows) {
      if (!!row.fir !== strict) continue;
      const total = Math.min(row.count,strict ? fir : held);
      held -= total;
      if (strict) fir -= total;
      allocations.set(row,{ totalRequired:row.count, total, firRequired:strict?row.count:0, fir:strict?total:0 });
    }
  }
  return allocations;
}
