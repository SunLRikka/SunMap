'use strict';

const BACKPACK_RESULT_CHANNEL = 'backpack-value:result';
const BACKPACK_DISMISS_CHANNEL = 'backpack-value:dismiss';
const DEFAULT_BACKPACK_VALUE_THRESHOLD = 10000;
const BACKPACK_EQUIPMENT_SLOTS = Object.freeze(['earpiece', 'headwear', 'faceCover', 'armband', 'armor', 'rig', 'backpack',
  'special1', 'special2', 'special3', 'eyewear', 'dogtag', 'primary', 'secondary', 'holster', 'scabbard']);
const DEFAULT_BACKPACK_SETTINGS = Object.freeze({
  backpackValueEnabled: true,
  handoverValueEnabled: true,
  backpackValueThreshold: DEFAULT_BACKPACK_VALUE_THRESHOLD,
  backpackCloseOnTab: true,
  backpackGridEnabled: false,
  backpackShowPeerNeeds: true,
  backpackDropIcon: 'drop',
  backpackDropPosition: 'bottom-left',
  backpackDropSize: 40,
  backpackNeedIcon: 'cross',
  backpackNeedPosition: 'bottom-left',
  backpackNeedSize: 40,
  backpackNeedColor: '#ffd25d',
  backpackHudEnabled: true,
  backpackIgnoreInsured: false,
  backpackKeepFood: true,
  backpackProtectTaskItems: true,
  backpackProtectMoney: true,
  backpackProtectKeys: true,
  backpackProtectTasks: true,
  backpackProtectHideout: true,
  backpackWarnLow: true,
  backpackWarnLowNeeds: false,
  backpackFoodExceptions: Object.freeze([]),
  excludedEquipment: Object.freeze({ dogtag: true }),
  protectFirNeeds: true,
  protectNonFirNeeds: true,
  backpackHudScale: 1,
  backpackHudShowSlots: true,
  backpackHudShowPerSlot: true,
  backpackHudShowIcon: true,
  backpackHudShowAdvice: true,
  backpackHudShowUnitPrice: true,
  backpackHudShowTotalPrice: true,
  backpackHudShowSource: true,
  backpackHudShowNeeds: true,
});

function numericSetting(value, min, max, fallback) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function normalizeBackpackThreshold(value, fallback = DEFAULT_BACKPACK_VALUE_THRESHOLD) {
  return Math.round(numericSetting(value, 0, 1_000_000, fallback));
}

// 旧版只勾选「吃喝」的配置在移除这一类后会把四个现有类别全部隐藏。
function migrateBackpackFilters(filters) {
  if (!filters || filters.food == null) return filters || {};
  const { food, ...categories } = filters;
  return food && ['value', 'low', 'keep', 'review'].every(key => categories[key] === false) ? {} : categories;
}

function normalizeBackpackSettings(patch = {}, current = DEFAULT_BACKPACK_SETTINGS) {
  const result = {};
  for (const [key, fallback] of Object.entries(DEFAULT_BACKPACK_SETTINGS)) {
    const previous = current?.[key];
    const value = patch?.[key];
    if (typeof fallback === 'boolean') {
      result[key] = typeof value === 'boolean' ? value : (typeof previous === 'boolean' ? previous : fallback);
    } else if (key === 'backpackFoodExceptions') {
      const ids = Array.isArray(value) ? value : Array.isArray(previous) ? previous : fallback;
      result[key] = [...new Set(ids.filter(id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)))];
    } else if (key === 'excludedEquipment') {
      result[key] = {};
      for (const slot of BACKPACK_EQUIPMENT_SLOTS) {
        const next = Object.hasOwn(value ?? {}, slot) ? value[slot] : undefined;
        const prior = previous?.[slot];
        const excluded = typeof next === 'boolean' ? next : typeof prior === 'boolean' ? prior : fallback[slot] === true;
        if (excluded || fallback[slot]) result[key][slot] = excluded;
      }
    } else if (/^backpack(?:Drop|Need)(?:Icon|Position)$/.test(key)) {
      const allowed = key.endsWith('Icon') ? ['drop', 'cross', 'down']
        : ['bottom-left', 'bottom-right', 'top-left', 'top-right', 'center'];
      result[key] = [value, previous].find(v => allowed.includes(v)) ?? fallback;
    } else if (key === 'backpackNeedColor') {
      result[key] = [value, previous].find(v => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)) ?? fallback;
    } else if (key === 'backpackDropSize' || key === 'backpackNeedSize') {
      result[key] = Math.round(numericSetting(value, 20, 75, numericSetting(previous, 20, 75, fallback)));
    } else if (key === 'backpackValueThreshold') {
      result[key] = normalizeBackpackThreshold(value, normalizeBackpackThreshold(previous));
    } else {
      result[key] = numericSetting(value, 0.75, 1.5, numericSetting(previous, 0.75, 1.5, fallback));
    }
  }
  return result;
}

module.exports = {
  BACKPACK_RESULT_CHANNEL, BACKPACK_DISMISS_CHANNEL, migrateBackpackFilters,
  BACKPACK_EQUIPMENT_SLOTS, DEFAULT_BACKPACK_SETTINGS, DEFAULT_BACKPACK_VALUE_THRESHOLD, normalizeBackpackThreshold, normalizeBackpackSettings,
};
