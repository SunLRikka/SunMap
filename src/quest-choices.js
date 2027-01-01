'use strict';

const groupsByTask = new WeakMap();
const needsFir = o => !!(o?.foundInRaid || o?.fir || /战局[中内](?:找到|带出)|found in raid/i.test(o?.text));

// 「急救措施」等把带勾条件写在找到目标，把提交进度记在另一条「上交物品」。
// 仅合并同一任务内、清单和数量都一致的找到与上交，进度始终跟上交 ID。
function taskChoices(task) {
  if (!task) return [];
  if (groupsByTask.has(task)) return groupsByTask.get(task);
  const groups = [];
  for (const o of task.objectives || []) {
    if (!o.anyItem || o.type !== 'giveItem' || o.optional || !o.id || !o.count) continue;
    const ids = [...new Set(o.itemIds?.filter(Boolean))];
    if (ids.length < 2) continue;
    const find = task.objectives.find(f => f.type === 'findItem' && f.count === o.count &&
      f.itemIds?.length === ids.length && ids.every(id => f.itemIds.includes(id)));
    const label = (o.anyItem.label === '物品' && find?.anyItem?.label || o.anyItem.label).replace(/^(?:任意|任选)\s*/, '');
    groups.push({ questId: task.id, objectiveId: o.id, findId: find?.id, ids, label, count: o.count,
      fir: needsFir(o) || needsFir(find), key: task.id + '/' + o.id });
  }
  groupsByTask.set(task, groups);
  return groups;
}

function selectedChoices(group, choices) {
  const ids = choices?.[group.key];
  return Array.isArray(ids) ? [...new Set(ids.filter(id => group.ids.includes(id)))] : [];
}

function updateChoices(task, choices, { objectiveId, itemId, tracked }) {
  const group = taskChoices(task).find(g => g.objectiveId === objectiveId);
  if (!group || !group.ids.includes(itemId) || typeof tracked !== 'boolean') throw Error('无效的任务候选物品');
  const selected = new Set(selectedChoices(group, choices));
  if (tracked) selected.add(itemId);
  else selected.delete(itemId);
  const next = { ...choices };
  if (selected.size) next[group.key] = [...selected];
  else delete next[group.key];
  return next;
}

function choiceItem(group, { choices, stock, itemNameById, done, completed, submittedCounts }) {
  const selected = selectedChoices(group, choices);
  const submitted = done.has(group.questId) || completed.has(group.objectiveId);
  const credit = submittedCounts[group.objectiveId];
  const submittedCount = submitted ? group.count : Number.isSafeInteger(credit) ? Math.max(0, Math.min(group.count, credit)) : 0;
  const options = group.ids.map(itemId => ({ itemId, name: itemNameById?.(itemId) || itemId,
    total: stock[itemId]?.total || 0, fir: stock[itemId]?.fir || 0, tracked: selected.includes(itemId) }));
  const active = selected.length ? options.filter(o => o.tracked) : options;
  const total = active.reduce((n, o) => n + o.total, 0);
  const fir = active.reduce((n, o) => n + o.fir, 0);
  const totalRequired = group.count - submittedCount;
  const remaining = Math.max(0, totalRequired - (group.fir ? fir : total));
  return { itemId: group.ids[0], objectiveId: group.objectiveId, key: group.key, name: '任意' + group.label,
    options, selected, questCount: group.count, submitted, submittedCount, firOnly: group.fir,
    total, fir, totalRequired, firRequired: group.fir ? totalRequired : 0, remaining, firRemaining: group.fir ? remaining : 0,
    missingForQuest: remaining, ready: !submitted && remaining === 0 };
}

// 收集清单按具体物品汇总。先认领已选物品的现货，差额只挂在首选上，
// 其他备选仍可通过查价、仓库或任务详情追踪，避免每种饮品各要 5 件。
function allocateChoices(group, choices, stock, count, consume = false) {
  const selected = selectedChoices(group, choices);
  const ids = selected.length ? selected : group.ids;
  const assigned = new Map();
  for (const id of ids) {
    if (count <= 0) break;
    const held = Math.min(count, stock[id]?.[group.fir ? 'fir' : 'total'] || 0);
    if (held) assigned.set(id, held);
    count -= held;
  }
  if (!consume && count > 0 && ids.length) assigned.set(ids[0], (assigned.get(ids[0]) || 0) + count);
  return assigned;
}

module.exports = { taskChoices, selectedChoices, updateChoices, choiceItem, allocateChoices };
