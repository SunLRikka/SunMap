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
  if (item.types?.includes('noFlea') || item.fleaAllowed === false) return '跳蚤禁售';
  if (mode === 'pvps') return '请核对维和者全局任务和欧元报价';
  const level = item.minFlea;
  if (!Number.isInteger(level) || level < 0) return '跳蚤等级未知';
  if (level > 0 && !(pmcLevel >= level)) return '跳蚤需 PMC Lv ' + level;
  const quote = item.p?.[mode];
  if (!(quote?.last > 0) || (quote.offers != null && quote.offers <= 0)) return '跳蚤暂无在售报价';
  return '';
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
