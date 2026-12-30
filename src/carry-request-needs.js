'use strict';

const { allTaskNeedRowsFor } = require('./quest-inventory');
const { taskDemands } = require('./item-demand');
const { hideoutName } = require('./hideout-names');
const { implicitCarryIds } = require('../renderer/common/implicit-carry');
const { currentPrestigeTask } = require('../renderer/common/prestige-tasks');

const itemKey = /^[a-f0-9]{24}$/;

// 每次打开选单才读取本地进度。房间只接收玩家最后选中的物品和数量。
function carryRequestNeeds({ mode, tasks, dump, checked, done, completed, submitted, prestigeLevel = 0,
  inventory, carried, operations, hideoutIndex, levels, items, itemNames, now = Date.now() }) {
  const summary = allTaskNeedRowsFor({ dump, tasks, mode, prestigeLevel, doneIds: done,
    completedObjectives: completed, submittedCounts: submitted, inventory });
  const pending = new Map();
  function add(source, itemId, label, count, fir = false) {
    if (!itemKey.test(itemId) || !Number.isSafeInteger(count) || count < 1) return;
    if (!pending.has(itemId)) pending.set(itemId, []);
    pending.get(itemId).push({ source, label, count, fir: fir === true });
  }

  const accepted = new Set(checked);
  const ids = new Set(Object.keys(summary));
  for (const task of tasks) {
    if (!accepted.has(task.id) || done.has(task.id) || !currentPrestigeTask(task, mode, prestigeLevel)
        || (task.modes?.length && !task.modes.includes(mode))) continue;
    for (const o of task.objectives || []) {
      if (completed.has(o.id) || o.optional) continue;
      const explicit = o.itemIds?.length ? o.itemIds : [o.item];
      for (const id of explicit) if (id) ids.add(id);
      // 文字提到的标记器、摄像头可能不在物品表里。带入提醒与实际放置不能算两批。
      if (/带入战局|带进战局|携带|随身/.test(o.text)) continue;
      for (const id of implicitCarryIds(o)) if (!explicit.includes(id)) {
        add('task', id, task.name, (o.count || 1) - (submitted[o.id] || 0));
      }
    }
  }
  const options = { mode, prestigeLevel, done, completed, submitted };
  for (const id of ids) {
    for (const row of taskDemands(tasks, id, summary[id] || [], options)) {
      // 可替代物资只需凑齐整组，开门钥匙已有独立协作入口。
      if (!accepted.has(row.questId) || !['plain', 'fir'].includes(row.category)) continue;
      add('task', id, row.name, row.count, row.fir);
    }
  }
  if (Array.isArray(operations)) for (const row of operations) {
    if (row?.expiresAt > now && typeof row.name === 'string') {
      add('task', row.itemId, '行动任务 · ' + row.name, row.remaining, row.fir);
    }
  }
  const date = new Date(now);
  const activeTree = levels['christmas-tree'] > 0 || (date.getMonth() === 11 && date.getDate() >= 13);
  for (const [id, upgrades] of hideoutIndex) for (const req of upgrades) {
    if (req.level !== (levels[req.module] || 0) + 1 || (req.module === 'christmas-tree' && !activeTree)) continue;
    add('hideout', id, hideoutName(req.module) + ' Lv' + req.level, req.count, req.fir);
  }

  // 只认自己备好的物品，代带认领和已发出的请求不属于库存。旧版整项勾选只覆盖普通任务。
  const packed = new Map();
  for (const value of carried || []) {
    const match = /^i:([a-f0-9]{24})(?:\|([1-9]\d*))?$/.exec(value);
    if (match) packed.set(match[1], match[2] ? Number(match[2]) : true);
  }
  const rows = [];
  for (const [itemId, needs] of pending) {
    const item = items.get(itemId);
    const name = item?.name || itemNames?.[itemId];
    if (!name) continue;
    const stock = inventory.byMode[mode][itemId];
    const legacy = packed.get(itemId) === true;
    const ready = legacy ? 0 : packed.get(itemId);
    // 「已备」可能就是已登记的仓库物品，不叠加。优先满足金勾，同条件优先已接任务。
    let total = Math.max(stock?.total || 0, ready || 0);
    let fir = stock?.fir || 0;
    const groups = new Map();
    for (const req of needs.sort((a, b) => Number(b.fir) - Number(a.fir))) {
      const used = Math.min(req.count, req.fir ? fir : total);
      total -= used;
      if (req.fir) fir -= used;
      if (used === req.count || (legacy && req.source === 'task' && !req.fir)) continue;
      const key = req.source + ':' + req.fir;
      if (!groups.has(key)) groups.set(key, { source: req.source, fir: req.fir, missing: 0, labels: new Set() });
      const group = groups.get(key);
      group.missing += req.count - used;
      group.labels.add(req.label);
    }
    for (const { source, fir, missing, labels } of groups.values()) {
      const row = { source, itemId, name, missing, label: [...labels].join('、'), fir };
      if (/^[a-zA-Z0-9_-]+\.webp$/.test(item?.icon)) row.iconUrl = 'app://data/item-icons/' + item.icon;
      rows.push(row);
    }
  }
  return { mode, rows };
}

module.exports = { carryRequestNeeds };
