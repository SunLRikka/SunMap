'use strict';

const { addHolidayNeeds } = require('./holiday-content');
const supplement = require('../data/market-task-supplement.json');
const SOURCE = 'member.kaedeori.com/api/tarkov/task/requirements';
const MODES = ['regular', 'pve'];

// 旧快照只有任务中文名，空格及模式后缀不稳定。已有 ID 时只按 ID 比，避免误合并同名任务。
const nameKey = value => String(value || '').normalize('NFKC').replace(/\s+/g, '').replace(/\(PV[EP]\)$/i, '');
function hasTaskNeed(rows, questId, name) {
  return rows?.some(row => {
    const id = row.questId || row.taskId;
    return id ? id === questId : nameKey(row.name) === nameKey(name);
  });
}

// 仅补市场用途。玩家的已交、已放置和分支进度由任务库存独立管理。
// 输入为 requirements-dump，按模式和物品返回新视图，不修改传入的快照。
// 补充行沿用 {questId,name,traderName,count,foundInRaid}，放置耗材另标 placement:true。
function marketTaskNeeds(dump) {
  if (dump?.source !== SOURCE || !dump.modes) return dump;
  const modes = {};
  for (const mode of MODES) {
    const source = dump.modes[mode];
    if (!source) continue;
    modes[mode] = Object.fromEntries(Object.entries(source).map(([id, rows]) => [id, rows.slice()]));
  }
  addHolidayNeeds({ modes }, { seasonFallback: false });
  for (const entry of supplement) {
    const { item, questId, name, traderName, count, foundInRaid, placement } = entry;
    for (const mode of entry.modes) {
      if (!modes[mode]) continue;
      const rows = modes[mode][item] ||= [];
      if (!hasTaskNeed(rows, questId, name)) {
        rows.push({ questId, name, traderName, count, foundInRaid, ...(placement && { placement: true }) });
      }
    }
  }
  return { ...dump, modes: { ...dump.modes, ...modes } };
}

module.exports = { marketTaskNeeds, hasTaskNeed };
