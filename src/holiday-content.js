'use strict';

// 活动结束后仍能按稳定 ID 查看历史进度。上游补齐后，优先保留上游条目。
const { dinner, followups, balls } = require('../data/holiday-2026.json');
const { collector } = require('../data/task-briefs.json');

function dinnerView(recipe) {
  return {
    wikiBrief: { provisional: true, tip: '六种物品都要带勾。', checklist: recipe },
    objectives: recipe.map(({ item, name, count }) => ({
      // 保留旧版 PvE 的目标 ID，防止玩家已经记录的交付数量丢失。
      id: dinner.id + '-' + item, type: 'giveItem', text: '上交在战局中找到的' + name,
      count, foundInRaid: true, optional: false, maps: [], item: null, itemIds: [item],
      itemTotal: count, requiredKeys: [], zones: [], spots: [],
    })),
  };
}

const seasonRecipe = dinner.recipe.map(row => ({ ...row, count: row.seasonCount }));

function addHolidayTask(dump) {
  const tasks = dump.tasks ||= [];
  const before = tasks.length;
  for (const task of [dinner, ...followups]) {
    const { id, name, nameEn, trader, wiki, requires = [] } = task;
    if (!dump.traders?.some(t => t.id === trader) || tasks.some(t => t.id === id)) continue;
    const entry = { id, name, nameEn, trader, wiki, requires, maps: [], kappa: false, lightkeeper: false };
    if (task === dinner) {
      dump.items ||= {};
      for (const { item, name } of dinner.recipe) dump.items[item] ||= name;
      Object.assign(entry, dinnerView(dinner.recipe), { variantsByMode: { pvps: dinnerView(seasonRecipe) } });
    } else {
      // 「振奋精神」已按活动 ID 核实中文任务详情，其他条目仍提供分类页。
      entry.wikiBrief = { provisional: task.nameEn !== 'Cheer Up', tip: task.tip };
      // 非法伐木只有四张适用地图，没有可核实的精确击杀地点。
      entry.maps = [...new Set(task.objectives.flatMap(o => o.maps))];
      entry.objectives = task.objectives.map(o => ({
        ...o, optional: false, item: null, itemIds: [], itemTotal: 0, requiredKeys: [], zones: [], spots: [],
      }));
    }
    tasks.push(entry);
  }
  return tasks.length - before;
}

function addHolidayNeeds(dump, { seasonFallback = true } = {}) {
  // 估值和库存共用，按实际包含收藏家任务的模式补齐。
  for (const items of Object.values(dump?.modes || {})) {
    const matches = row => row.questId === collector.id || row.name === collector.name;
    if (!Object.values(items).some(rows => Array.isArray(rows) && rows.some(matches))) continue;
    for (const { item, count, foundInRaid } of collector.items) {
      const rows = items[item] ||= [];
      if (!rows.some(matches)) rows.push({ questId: collector.id, name: collector.name, traderName: 'Fence', count, foundInRaid });
    }
  }
  const modes = dump?.modes;
  const matches = row => (row.questId || row.taskId) ? (row.questId || row.taskId) === dinner.id : row.name === dinner.name;
  // 旧库存表的赛季需求沿用常驻，只有活动晚餐数量不同。市场估值不借用其他模式的数据。
  if (seasonFallback && modes?.regular && !modes.pvps) {
    modes.pvps = { ...modes.regular };
    for (const { item } of dinner.recipe) modes.pvps[item] = (modes.regular[item] || []).filter(r => !matches(r));
  }
  for (const mode of ['regular', 'pve', 'pvps']) {
    const byItem = modes?.[mode];
    if (!byItem) continue;
    for (const { item, count } of mode === 'pvps' ? seasonRecipe : dinner.recipe) {
      const rows = byItem[item] ||= [];
      if (!rows.some(matches)) rows.push({ questId: dinner.id, name: dinner.name, traderName: 'Prapor', count, foundInRaid: true });
    }
  }
  return dump;
}

function addHolidayTree(market) {
  const modules = market?.hideout?.modules;
  if (Array.isArray(modules) && !modules.some(mod => mod.normalizedName === 'christmas-tree')) {
    modules.push({
      id: 'christmas-tree', normalizedName: 'christmas-tree', name: '圣诞树',
      levels: [{ level: 1, requirements: balls.map(({ item, count }) => ({ item, count })) }],
    });
  }
  return market;
}

module.exports = { addHolidayTask, addHolidayNeeds, addHolidayTree };
