'use strict';
(function (publish) {
  const api = publish(typeof module !== 'undefined' && module.exports
    ? require('./ritual-plan') : globalThis.AquaRitualPlan);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.AquaMarketDemand = api;
})(function ({ ritualValue, MAX_ITEMS, normalizeThreshold }) {
  // SPT 5.0.1，hideout/production.scavRecipes、areas 的运行插槽。没有官服派遣
  // 频率和收益分布，保留互斥档位，绝不把它们累加或折算成每日固定消耗。
  const operating = new Map([
    ['5d1b376e86f774252519444e', ['scav-case', 'Scav 宝箱每次可用私酒 ×1']],
    ['5c12613b86f7743bbe2c3f76', ['scav-case', 'Scav 宝箱每次可用情报文件夹 ×1']],
    ['5449016a4bdc2d6f028b456f', ['scav-case', 'Scav 宝箱卢布档任选 2,500、15,000 或 95,000 ₽']],
    ['5d1b36a186f7742523398433', ['generator', '发电机可用金属燃料桶，按剩余燃料消耗']],
    ['5d1b371186f774253763a656', ['generator', '发电机可用野营燃料桶，按剩余燃料消耗']],
    ['5d1b2f3f86f774252167a52c', ['air-filtering-unit', '空气过滤单元运行消耗 FP-100 耐久']],
  ]);
  const threshold = normalizeThreshold();
  const valid = n => Number.isSafeInteger(n) && n > 0;

  // 市场快照被替换后，设施索引随旧快照释放。按物品反查，避免每次查价再遍历所有等级。
  const byMarket = new WeakMap();
  function facilities(market) {
    if (byMarket.has(market)) return byMarket.get(market);
    const stations = new Set(), upgrades = new Map();
    for (const station of market?.hideout?.modules || []) {
      stations.add(station.normalizedName);
      for (const level of station.levels || []) for (const need of level.requirements || []) {
        if (!need.item || !valid(need.count)) continue;
        if (!upgrades.has(need.item)) upgrades.set(need.item, []);
        upgrades.get(need.item).push({ station, level:level.level, count:need.count, fir:!!need.fir });
      }
    }
    const index = { stations, upgrades };
    if (market && typeof market === 'object') byMarket.set(market, index);
    return index;
  }

  function operatingUse(id, mode, index) {
    const choice = operating.get(id);
    return choice && (mode === 'regular' || mode === 'pve') && index.stations.has(choice[0]) ? choice[1] : null;
  }

  // 只用游戏基准价判断能否用同种物品凑档。不能把所有可献祭的低价物品都算成刚需。
  function ritualCount(item, mode, index) {
    if (!item || !index.stations.has('cultist-circle') || !['pve','regular'].includes(mode)) return 0;
    // 绝大多数物品即使放满五件仍不足一档，无需逐条匹配献祭排除清单。
    if (!(item.p?.[mode]?.base * MAX_ITEMS >= threshold)) return 0;
    const { base } = ritualValue(item, mode);
    const count = base && Math.ceil(threshold / base);
    return count && count <= MAX_ITEMS ? count : 0;
  }

  function ritualLabel(count) {
    return '仪式圈用同种物品 ×' + count + ' 可凑到 ' + threshold.toLocaleString('zh-CN') + ' ₽ 基准价';
  }
  return { facilities, operatingUse, ritualCount, ritualLabel };
});
