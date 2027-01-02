'use strict';

// 主进程读档、合并配置与资料库恢复筛选共用同一白名单。搜索、定位、选中行和草稿只留在窗口内。
(function () {
  const modes = ['regular', 'pve', 'pvps'];
  const flag = value => typeof value === 'boolean';
  const integer = (min, max) => value => Number.isInteger(value) && value >= min && value <= max;
  const option = value => typeof value === 'string' && value.length <= 128 && !/[\u0000-\u001f]/.test(value);
  const fields = {
    category: option, ammoCategory: option, gearCategory: option, keysCategory: option, stashCategory: option, caliber: option, station: option, trader: option,
    gearType: value => ['', 'helmet', 'armor', 'rig', 'backpack', 'plate'].includes(value),
    skillGroup: value => ['', 'physical', 'combat', 'practical', 'mental'].includes(value),
    hideoutStatus: value => ['', 'max', 'blocked', 'hide-max', 'hide-blocked'].includes(value),
    onlyUnlocked: flag, onlyFleaMaterials: flag, recipeAccess: value => ['all', 'ready', 'reachable'].includes(value), hideDistant: flag,
    favoriteCraftsOnly: flag, collectUnfinished: flag,
    resaleTraders: value => value === '' || (Array.isArray(value) && value.length <= 32 &&
      value.every(id => option(id) && id.length > 0)),
    resaleLevel: value => ['', '1', '2', '3', '4'].includes(value),
    resaleKind: value => ['', 'cash', 'barter'].includes(value),
    resaleHideDirect: flag, resalePriced: flag,
    stablePremium: value => Number.isFinite(value) && value>=0 && Number.isSafeInteger(Math.round(value*100)) &&
      Number(value.toFixed(2))===value,
    favoriteCrafts: value => Array.isArray(value) && value.length <= 1024 && value.every(ref =>
      ref && Object.keys(ref).length === 3 && option(ref.id) && [ref.output, ref.inputs].every(s =>
        typeof s === 'string' && s.length > 0 && s.length <= 4096)),
    ledgerCurrency: value => ['', 'RUB', 'EUR', 'USD'].includes(value),
    ledgerSlot: value => value === null || integer(0, 5)(value), ledgerSoonOnly: flag,
    ritualThreshold: integer(0, 2000000), ritualLimit: integer(1, 5),
    stashFilter: value => ['all', 'sell', 'keep', 'craft', 'barter', 'custom', 'missing'].includes(value),
    // 单选沿用旧值。自选渠道只存稳定 ID，空数组表示用户主动全部熄灭。
    stashTrader: value => option(value) || (Array.isArray(value) && value.length <= 32 &&
      value.every(id => option(id) && id.length > 0)),
  };
  function normalizeLibraryFilters(raw, patch) {
    const result = {};
    for (const mode of modes) {
      const entry = {};
      for (const data of [raw?.[mode], patch?.[mode]]) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
        for (const [key, valid] of Object.entries(fields)) {
          if (Object.hasOwn(data, key) && valid(data[key])) entry[key] = data[key];
        }
      }
      if (Object.keys(entry).length) result[mode] = entry;
    }
    return result;
  }
  function createLibraryFilterStore(raw, setConfig) {
    const saved = normalizeLibraryFilters(raw);
    const dirty = new Set();
    return function forMode(mode) {
      if (!modes.includes(mode)) return { filters: {}, saveFilters() {} };
      const filters = saved[mode] ||= {};
      async function saveFilters(patch) {
        const valid = normalizeLibraryFilters({ [mode]: patch })[mode] || {};
        const changes = Object.fromEntries(Object.entries(valid)
          .filter(([key, value]) => filters[key] !== value || dirty.has(mode + '.' + key)));
        if (!Object.keys(changes).length) return;
        Object.assign(filters, changes);
        // 资料库和仓库可同时打开，按字段合并，避免一个窗口回写另一个窗口的旧值。
        for (const key of Object.keys(changes)) dirty.delete(mode + '.' + key);
        try {
          await setConfig({ libraryFilters: { [mode]: changes } });
        } catch (error) {
          for (const [key, value] of Object.entries(changes)) {
            if (filters[key] === value) dirty.add(mode + '.' + key);
          }
          console.warn('[资料库] 保存筛选失败', error);
        }
      }
      return { filters, saveFilters };
    };
  }
  const contract = { normalizeLibraryFilters, createLibraryFilterStore };
  if (typeof module !== 'undefined' && module.exports) module.exports = contract;
  else globalThis.SunMapLibraryFilters = contract;
})();
