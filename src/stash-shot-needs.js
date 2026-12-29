'use strict';

/** Only unfinished task/hideout demands count; an ordinary demand permits any copy. */
function requiresFirOnly(taskNeeds, hideoutNeeds) {
  const pending = [...(taskNeeds || []), ...(hideoutNeeds || [])]
    .filter(need => Number(need?.count) > 0);
  return pending.length > 0 && pending.every(need => need.fir === true || need.foundInRaid === true);
}

// 整批只读一次进度。库存已经够用不代表需求消失，开门钥匙和可替代物也得保留。
function stashNeedLookup({ dump, tasks, mode, inventory, done, completed, submitted, prestigeLevel,
    items, taskRows, keepFood, foodExceptions, customKeep, checked,
    hideoutIndex, levels, enabled, faction, edition }) {
  const { allTaskNeedRowsFor } = require('./quest-inventory');
  const { taskDemands } = require('./item-demand');
  const { filterHideoutNeeds, hideoutNeedsFor } = require('./ocr-needs');
  const rows = taskRows || allTaskNeedRowsFor({ dump, tasks, mode, inventory, doneIds: done,
    completedObjectives: completed, submittedCounts: submitted, prestigeLevel });
  const options = { mode, done, completed, submitted, prestigeLevel, faction, edition, showEasyFir: true };
  const ready = enabled && tasks?.length > 0 && hideoutIndex?.size > 0 && levels && Object.keys(rows).length > 0;
  // 有些标记、安放目标只在文案里提到工具，需求表和 itemIds 都找不到。
  const retained = new Set(Array.isArray(customKeep) ? customKeep : []);
  const active = new Set(checked || []), activeTools = new Map();
  const implicit = new Set();
  if ((ready || active.size) && tasks?.length) {
    const { implicitCarryIds } = require('../renderer/common/implicit-carry');
    const { currentPrestigeTask } = require('../renderer/common/prestige-tasks');
    for (const task of tasks) {
      if (done.has(task.id) || !currentPrestigeTask(task, mode, prestigeLevel) ||
          (task.modes?.length && !task.modes.includes(mode))) continue;
      for (const o of task.objectives || []) {
        if (!completed.has(o.id)) for (const id of implicitCarryIds(o)) {
          implicit.add(id);
          if (active.has(task.id)) activeTools.set(id, task.name);
        }
      }
    }
  }
  const cache = new Map();
  function lookup(itemId) {
    if (!cache.has(itemId)) {
      const base = rows[itemId] || [];
      const upgrades = hideoutIndex ? filterHideoutNeeds(hideoutNeedsFor(hideoutIndex, itemId), levels) : [];
      const info = { requiresFirOnly: requiresFirOnly(base, upgrades) };
      // 金勾只看在做的任务，关闭出售建议或手动保留不能隐藏它。
      const demands = (ready || active.size) && tasks?.length ? taskDemands(tasks, itemId, base, options) : [];
      const current = demands.filter(r => active.has(r.questId));
      if (current.length || activeTools.has(itemId)) {
        info.activeNeeds = [...new Set([...current.map(r => r.name), activeTools.get(itemId)].filter(Boolean))];
        info.activeFirOnly = !activeTools.has(itemId) && current.every(r => r.fir && !r.opensDoor);
      }
      if (retained.has(itemId)) {
        info.customKeep = true;
        info.keepReason = '自定义保留';
      } else if (ready) {
        // 不走 F3 的任务条数 / 规划范围。未接取的后续任务也可能需要这件物品。
        const task = implicit.has(itemId) || base.length || demands.length;
        const item = items?.get(itemId);
        if (task || upgrades.length) info.keepReason = task ? (upgrades.length ? '任务和藏身处' : '任务') : '藏身处';
        else if (isStashContainer(item)) info.keepReason = '容器，请先核对内容';
        else if (keepFood && item?.propsType === 'ItemPropertiesFoodDrink' && !foodExceptions?.includes(itemId)) info.keepReason = '自留吃喝';
        else info.canSell = true;
      }
      cache.set(itemId, info);
    }
    return cache.get(itemId);
  }
  lookup.ready = !!ready;
  return lookup;
}

function isStashContainer(item) {
  return item?.propsType === 'ItemPropertiesContainer' || !!item?.types?.some(t => ['container','backpack','rig'].includes(t));
}

module.exports = { requiresFirOnly, stashNeedLookup, isStashContainer };
