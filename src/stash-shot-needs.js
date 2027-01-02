'use strict';

const { hideoutName } = require('./hideout-names');
const { recipeMode } = require('./game-mode');
const { favoriteMatches } = require('../renderer/common/craft-favorites');
const ornaments = new Set(require('../data/holiday-2026.json').balls.map(b => b.item));

function buildCraftMaterialIndex(crafts, mode, favorites, items) {
  const index = new Map();
  const scope = recipeMode(mode, crafts.some(r => r.mode === 'pvps'));
  for (const recipe of favoriteMatches(crafts, scope, favorites).keys()) {
    const name = (recipe.reward || []).map(r => items?.get(r.item)?.name || r.item).join('、') || recipe.id;
    const counts = new Map();
    for (const { item, count, tool } of recipe.require || []) {
      // 工具会归还，燃料等材料则可能只消耗一部分。
      if (tool || !item || !Number.isFinite(count) || count <= 0) continue;
      counts.set(item, (counts.get(item) || 0) + count);
    }
    for (const [item, count] of counts) {
      if (!index.has(item)) index.set(item, []);
      index.get(item).push({ recipeId: recipe.id, stationId: recipe.stationId, name, count });
    }
  }
  return index;
}

function specialKeep(item, activeTree) {
  if (!item) return;
  if (ornaments.has(item.id) && activeTree) return '圣诞树活动制作材料';
  if (/\(Season [12]\)$/.test(item.nameEn) && item.types?.includes('noFlea')) return '赛季通行证解锁文件';
  if (item.id === '6526909b539ee574cb624991') return '主线录音带播放工具';
  if (item.id === '6a8c4c7999baf8bd5802f7fe') return '从海岸线或灯塔转移至破冰船';
}

/** Only unfinished task/hideout demands count; an ordinary demand permits any copy. */
function requiresFirOnly(taskNeeds, hideoutNeeds) {
  const pending = [...(taskNeeds || []), ...(hideoutNeeds || [])]
    .filter(need => Number(need?.count) > 0);
  return pending.length > 0 && pending.every(need => need.fir === true || need.foundInRaid === true);
}

// 整批只读一次进度。库存已经够用不代表需求消失，开门钥匙和可替代物也得保留。
function stashNeedLookup({ dump, tasks, mode, inventory, done, completed, submitted, prestigeLevel, choices,
    items, taskRows, keepFood, foodExceptions, customKeep, checked, craftMaterials,
    crafts:recipes, barters, hasSeasonBarters, hideoutIndex, levels, enabled, faction, edition, operations, now = Date.now() }) {
  const { allTaskNeedRowsFor } = require('./quest-inventory');
  const { taskDemands } = require('./item-demand');
  const { filterHideoutNeeds, hideoutNeedsFor } = require('./ocr-needs');
  const rows = taskRows || allTaskNeedRowsFor({ dump, tasks, mode, inventory, doneIds: done,
    completedObjectives: completed, submittedCounts: submitted, prestigeLevel, choices });
  const options = { mode, done, completed, submitted, prestigeLevel, faction, edition, choices, showEasyFir: true };
  const ready = enabled && tasks?.length > 0 && hideoutIndex?.size > 0 && levels && Object.keys(rows).length > 0;
  // 有些标记、安放目标只在文案里提到工具，需求表和 itemIds 都找不到。
  const retained = new Set(Array.isArray(customKeep) ? customKeep : []);
  // 离线资料始终带有圣诞树配方。未建树时按 SPT 的 christmas 日历（12 月 13–31 日），
  // 玩家已录入的树优先，避免活动跨年后反而把可制作的装饰球推去卖。
  const date = new Date(now);
  const activeTree = levels?.['christmas-tree'] > 0 || (date.getMonth() === 11 && date.getDate() >= 13);
  const timed = (Array.isArray(operations) ? operations : []).filter(r => r && r.expiresAt > now &&
    Number.isSafeInteger(r.remaining) && r.remaining > 0 && typeof r.name === 'string');
  const active = new Set(checked || []), activeTools = new Map();
  const implicit = new Set();
  if ((ready || active.size || craftMaterials?.size) && tasks?.length) {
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
  const materials = ready && (recipes?.length || barters?.size) ? require('./stash-task-materials').taskMaterialIndex({
    crafts:recipes, barters, hasSeasonBarters, tasks, items, inventory, rows, activeTree, active, timed, options,
  }) : null;
  const cache = new Map();
  function lookup(itemId) {
    if (!cache.has(itemId)) {
      const base = rows[itemId] || [];
      const facilities = hideoutIndex ? hideoutNeedsFor(hideoutIndex, itemId) : [];
      const upgrades = filterHideoutNeeds(facilities, levels).filter(f => activeTree || f.module !== 'christmas-tree');
      const daily = timed.filter(r => r.itemId === itemId).map(r => ({ name:r.name, count:r.remaining, fir:r.fir === true }));
      // 仓库关掉卖出建议也要为进图清单留足上交、设施及限时任务物资。
      // 任务需求表只含上交，避免把本次正要带的开门钥匙和放置物扣掉。
      const reserved = [...base, ...upgrades, ...daily];
      const info = { requiresFirOnly: requiresFirOnly([...base, ...daily], upgrades),
        reserved: reserved.reduce((sum, r) => sum + r.count, 0),
        reservedFir: reserved.reduce((sum, r) => sum + ((r.fir || r.foundInRaid) ? r.count : 0), 0) };
      // 金勾只看在做的任务，关闭出售建议或手动保留不能隐藏它。
      const crafts = craftMaterials?.get(itemId);
      const demands = (ready || active.size || crafts) && tasks?.length ? taskDemands(tasks, itemId, base, options) : [];
      const current = [...demands.filter(r => active.has(r.questId)), ...daily];
      const item = items?.get(itemId);
      // 只允许借用普通上交任务的留存钥匙。带勾、设施、限时任务的预留仍要扣掉。
      if (item?.uses > 1 && current.some(r => r.category === 'key' || r.opensDoor)
          && base.some(r => r.count > 0 && !r.fir && !r.foundInRaid)) info.reusableDoorKey = true;
      const special = specialKeep(item, activeTree);
      const details = [special, ...daily.map(r => r.name + ' ×' + r.count + (r.fir ? ' ✓' : '')),
        ...demands.map(r => r.name + (r.category === 'key' ? ' · 开锁' : ' ×' + r.count + (r.fir ? ' ✓' : ''))),
        ...upgrades.map(r => hideoutName(r.module) + ' Lv' + r.level + ' ×' + r.count + (r.fir ? ' ✓' : ''))].filter(Boolean);
      // 收藏不代表排产，不从任务和进图清单再扣一份库存，也不改变带勾要求。
      if (crafts?.length) {
        info.craftNeeds = crafts;
        for (const r of crafts) details.push('制作「' + r.name + '」每次需 ×' + r.count);
      }
      const routes = materials?.get(itemId);
      if (routes?.length) {
        info.taskMaterials = routes;
        if (routes.some(r=>r.kind==='craft')) info.craftMaterial = true;
        if (routes.some(r=>r.kind==='barter')) info.barterMaterial = true;
      }
      if (details.length) info.keepDetails = [...new Set(details)];
      if (current.length || activeTools.has(itemId)) {
        info.activeNeeds = [...new Set([...current.map(r => r.name), activeTools.get(itemId)].filter(Boolean))];
        info.activeFirOnly = !activeTools.has(itemId) && current.every(r => r.fir && !r.opensDoor);
      }
      if (retained.has(itemId)) {
        info.customKeep = true;
        info.keepReason = '自定义保留';
      } else if (ready || crafts?.length) {
        // 不走 F3 的任务条数 / 规划范围。未接取的后续任务也可能需要这件物品。
        const task = implicit.has(itemId) || base.length || demands.length;
        if (special) info.keepReason = special;
        else if (daily.length) info.keepReason = '行动任务 · ' + daily[0].name;
        else if (task || upgrades.length) info.keepReason = task ? (upgrades.length ? '任务和藏身处' : '任务') : '藏身处';
        else if (isStashContainer(item)) info.keepReason = '容器，请先核对内容';
        else if (routes?.length) info.keepReason = info.craftMaterial ? '配方材料' : '交换材料';
        else if (crafts?.length) {
          info.craftMaterial = true;
          info.keepReason = '配方材料';
        } else if (keepFood && item?.propsType === 'ItemPropertiesFoodDrink' && !foodExceptions?.includes(itemId)) info.keepReason = '自留吃喝';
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

module.exports = { requiresFirOnly, stashNeedLookup, isStashContainer, buildCraftMaterialIndex };
