'use strict';
(function (publish) {
  const api = publish(typeof module !== 'undefined' && module.exports
    ? require('./ritual-exclusions') : globalThis.AquaRitualExclusions);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.AquaRitualPlan = api;
})(function ({ ordinary, sixHourRewards }) {
  const rules = Object.values(ordinary).flat();
  const excludedById = new Map(rules.flatMap(rule => rule.slice(2).map(id => [id, rule])));
  const excludedByName = new Map(rules.map(rule => [rule[1].toLowerCase(), rule]));
  const gifts = new Set(rules.filter(rule => rule.length === 2).map(rule => rule[0]));
  const noSixHourReward = new Set(sixHourRewards.flatMap(rule => rule.slice(2)));

  // FAQ 为普通献祭提供额外排除项。6 小时奖励限制只影响产出。
  function exclusionReason(item) {
    const name = (item.nameEn || item.name || '').trim().toLowerCase();
    const rule = excludedById.get(item.id) || excludedByName.get(name);
    if (rule?.[1] === 'Labrys research notes') return '仅用于特殊配方，不计普通献祭';
    if (rule || gifts.has(item.name) || /^26x75mm flare cartridge \([^)]+\)$/.test(name) ||
        item.canSacrifice === false || INCOMPATIBLE_CLASSES.has(item.cat) ||
        item.propsType === 'ItemPropertiesKey' || item.types?.some(type => INCOMPATIBLE_TYPES.has(type))) {
      return '不适用于普通献祭';
    }
    return null;
  }

  const MAX_ITEMS = 5;
  const INCOMPATIBLE_TYPES = new Set(['keys', 'poster', 'quest', 'currency']);
  // 2026-12-28：原型疫苗能在跳蚤市场买到，types 为空，图鉴归在医疗用品。
  // cat 才是游戏物品类。不能用任务需求表、中文名或整个医疗分类判断能否献祭。
  const INCOMPATIBLE_CLASSES = new Set([
    '6a96adbd3d3dd4f0d102a724', // Quest Item
    '543be5e94bdc2df1348b4568', // Key
    '5c164d2286f774194c5e69fa', // Keycard
    '5c99f98d86f7745c314214b3', // Mechanical Key
    '6759673c76e93d8eb20b2080', // Flyer
    '543be5dd4bdc2deb348b4569', // Money
  ]);
  const normalizeThreshold = value => {
    const number = value == null || value === '' ? NaN : Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(2000000, Math.round(number))) : 400000;
  };
  const normalizeLimit = value => Math.max(1, Math.min(MAX_ITEMS, Math.round(Number(value) || MAX_ITEMS)));

  function normalizeRitualPresets(value) {
    const presets = new Map();
    if (!Array.isArray(value)) return [];
    for (const row of value) {
      if (presets.size >= 50) break;
      if (typeof row?.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(row.id) || presets.has(row.id)) continue;
      const name = typeof row.name === 'string' ? row.name.trim().slice(0, 60) : '';
      if (!name || !Array.isArray(row.items) || !row.items.length || row.items.length > MAX_ITEMS) continue;
      const limit = normalizeLimit(row.limit);
      const items = new Map();
      let quantity = 0;
      for (const entry of row.items) {
        const { itemId, count } = entry || {};
        if (typeof itemId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(itemId)
          || !Number.isInteger(count) || count < 1 || items.has(itemId)) break;
        quantity += count;
        items.set(itemId, { itemId, count });
      }
      if (items.size !== row.items.length || quantity > limit) continue;
      presets.set(row.id, { id: row.id, name, threshold: normalizeThreshold(row.threshold), limit, items: [...items.values()] });
    }
    return [...presets.values()];
  }

  const validPrice = n => Number.isSafeInteger(n) && n > 0;

  // F3 也用于挑选已经捡到的物品。能否在跳蚤买到只影响配单，不影响普通献祭。
  function ritualValue(item, mode) {
    const reason = exclusionReason(item);
    const base = Number(item.p?.[mode]?.base);
    return { base: !reason && validPrice(base) ? base : null, reason };
  }

  function quote(item, mode, pmcLevel) {
    if (!item) return { reason: '物品资料已缺失' };
    const record = item.p?.[mode];
    const { base, reason } = ritualValue(item, mode);
    const cost = [record?.avg, record?.last].find(validPrice);
    const minFlea = item.minFlea;
    const row = { id: item.id, name: item.name || item.nameEn || item.id, icon: item.icon, base, cost,
      offers: record?.offers ?? null };
    if (reason) return { ...row, base: 0, incompatible: true, reason };
    if (noSixHourReward.has(item.id)) row.noSixHourReward = true;
    if (mode !== 'pvps' && (!Number.isInteger(minFlea) || minFlea < 0)) return { ...row, reason: '跳蚤解锁等级未知' };
    if (mode !== 'pvps' && minFlea > 0 && !(pmcLevel >= minFlea)) return { ...row, reason: `跳蚤需要 PMC Lv ${minFlea}` };
    if (item.types?.includes('noFlea') || item.fleaAllowed === false || !validPrice(base) || !validPrice(cost)
      || (row.offers != null && !validPrice(row.offers))) {
      return { ...row, reason: '当前模式无跳蚤报价' };
    }
    return row;
  }

  function summarize(items, threshold) {
    const baseSum = items.reduce((sum, item) => sum + (Number.isFinite(item.base) ? item.base * item.count : 0), 0);
    const costSum = items.some(item => item.reason) ? null : items.reduce((sum, item) => sum + item.cost * item.count, 0);
    return { items, baseSum, costSum, over: baseSum - threshold, qty: items.reduce((sum, item) => sum + item.count, 0) };
  }

  function priceRitualPreset(preset, itemById, mode, pmcLevel) {
    return summarize(preset.items.map(({ itemId, count }) => ({ name: itemId, ...quote(itemById.get(itemId), mode, pmcLevel), id: itemId, count })), preset.threshold);
  }

  // 自备件数是精确值。仓库可售品按放弃的净卖价参与比价，不占补购预算。
  function planRitual({ items, mode, pmcLevel, threshold, limit, excluded = new Set(), fixed = new Map(), stock = new Map() }) {
    threshold = normalizeThreshold(threshold);
    limit = normalizeLimit(limit);
    const owned = [];
    for (const [id,count] of fixed) {
      const item = items.find(item=>item.id === id);
      if (!item || !validPrice(count) || count > limit || excluded.has(id)) return null;
      const row = quote(item, mode, pmcLevel);
      if (!row.base || row.incompatible) return null;
      owned.push({ ...row, source:'owned', count, reason:null, cost:0 });
    }
    const initial = summarize(owned,threshold);
    if (initial.qty > limit) return null;
    if (initial.qty && initial.over >= 0) return initial;
    limit -= initial.qty;
    if (!limit) return null;
    const remaining = threshold-initial.baseSum;
    const candidates = [];
    for (const item of items) {
      if (!item?.id || excluded.has(item.id) || fixed.has(item.id)) continue;
      const row = quote(item, mode, pmcLevel);
      const market = !row.reason && row.cost >= row.base * .10 && (row.offers == null || row.offers >= 5);
      const supply = stock.get(item.id);
      if (row.base && !row.incompatible && validPrice(supply?.count) && validPrice(supply.cost) &&
          (!market || supply.cost <= row.cost)) {
        for (let i=0; i<Math.min(supply.count,limit); i++)
          candidates.push({ ...row, source:'stock', cost:supply.cost, reason:null });
      }
      if (market) candidates.push(row);
    }
    // Per count, keep only states that improve either cost or actual base value.
    // As each candidate is visited, ascending counts permit repeated copies.
    // There is no price rounding at the boundary (notably for 350,001 ₽).
    candidates.sort((a, b) => a.cost / a.base - b.cost / b.base || Number(b.source==='stock')-Number(a.source==='stock'));
    const fronts = Array.from({ length: limit + 1 }, () => []);
    fronts[0] = [{ base: 0, cost: 0 }];
    let best;
    for (const item of candidates) {
      // 仓库每件只访问一次，倒序扩展避免同一件重复占格。跳蚤仍可重复购入。
      for (let step=1; step<=limit; step++) {
        const count = item.source === 'stock' ? limit-step+1 : step;
        const previous = fronts[count - 1];
        const existing = fronts[count];
        const next = [];
        let i = 0, j = 0, cheapest = best?.cost ?? Infinity;
        while (i < existing.length || j < previous.length) {
          const a = existing[i], b = previous[j];
          if (b && (!a || b.base + item.base > a.base || (b.base + item.base === a.base && b.cost + item.cost < a.cost))) {
            j++;
            const base = b.base + item.base, cost = b.cost + item.cost;
            if (cost >= cheapest) continue;
            const state = { base, cost, item, prior: b };
            cheapest = cost;
            if (base >= remaining) best = state;
            else if (count < limit) next.push(state);
          } else {
            i++;
            if (a.cost >= cheapest) continue;
            cheapest = a.cost;
            next.push(a);
          }
        }
        fronts[count] = next;
      }
    }
    if (!best) return null;
    const plan = new Map();
    for (let entry = best; entry?.item; entry = entry.prior) {
      const key = (entry.item.source || 'market') + '/' + entry.item.id;
      const row = plan.get(key) || { ...entry.item, count: 0 };
      row.count++;
      plan.set(key, row);
    }
    return summarize([...owned,...[...plan.values()].sort((a, b) => b.cost * b.count - a.cost * a.count)], threshold);
  }

  function purchaseSummary(plan, purchases = new Map()) {
    const rows = [], totals = { cash:0, stock:0, paid:0, used:0, extra:0, missing:0 };
    for (const item of plan?.items || []) {
      if (item.source === 'owned') continue;
      if (item.source === 'stock') { totals.stock += item.cost*item.count; continue; }
      totals.cash += (item.cost || 0)*item.count;
      const entry = purchases.get(item.id);
      const valid = validPrice(entry?.qty) && validPrice(entry.amount) && entry.qty<=99999 && entry.amount<=9999999999;
      const qty = valid ? entry.qty : 0, paid = valid ? entry.amount : 0;
      const extra = Math.max(0,qty-item.count);
      totals.paid += paid;
      totals.used += extra ? Math.round(paid*item.count/qty) : paid;
      totals.extra += extra;
      totals.missing += Math.max(0,item.count-qty);
      rows.push({ ...item, qty, paid, extra });
    }
    return { ...totals, rows };
  }

  return { ordinary, sixHourRewards, exclusionReason, ritualValue, MAX_ITEMS, normalizeLimit, normalizeThreshold, normalizeRitualPresets, planRitual, priceRitualPreset, purchaseSummary };
});
