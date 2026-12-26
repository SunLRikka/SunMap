'use strict';

// 活动结束后仍能按稳定 ID 查看历史进度。上游补齐后，优先保留上游条目。
const { dinner, balls } = require('../data/holiday-2026.json');

function addHolidayTask(dump) {
  const tasks = dump.tasks ||= [];
  if (!dump.traders?.some(t => t.id === dinner.trader) || tasks.some(t => t.id === dinner.id)) return 0;
  dump.items ||= {};
  const objectives = dinner.recipe.map(({ item, name, count }) => {
    dump.items[item] ||= name;
    return {
      id: dinner.id + '-' + item, type: 'giveItem', text: '上交在战局中找到的' + name,
      count, foundInRaid: true, optional: false, maps: [], item: null, itemIds: [item],
      itemTotal: count, requiredKeys: [], zones: [], spots: [],
    };
  });
  tasks.push({
    id: dinner.id, name: dinner.name, trader: dinner.trader, modes: ['pve'],
    requires: [], maps: [], kappa: false, lightkeeper: false, objectives,
  });
  return 1;
}

function addHolidayNeeds(dump) {
  const byItem = dump?.modes?.pve;
  if (byItem) for (const { item, count } of dinner.recipe) {
    const rows = byItem[item] ||= [];
    if (!rows.some(row => row.questId === dinner.id || row.name === dinner.name)) {
      rows.push({ questId: dinner.id, name: dinner.name, traderName: 'Prapor', count, foundInRaid: true });
    }
  }
  return dump;
}

function addHolidayTree(market) {
  const modules = market?.hideout?.modules;
  if (Array.isArray(modules) && !modules.some(mod => mod.normalizedName === 'christmas-tree')) {
    modules.push({
      id: 'christmas-tree', normalizedName: 'christmas-tree', name: '圣诞树',
      iconItem: balls[0].item, levels: [{ level: 1, requirements: balls.map(({ item, count }) => ({ item, count })) }],
    });
  }
  return market;
}

module.exports = { addHolidayTask, addHolidayNeeds, addHolidayTree };
