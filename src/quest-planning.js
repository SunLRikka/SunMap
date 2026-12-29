'use strict';

// 每条备选路径保留任务集合。把子树先缩成一个最小值会算错共享前置的菱形分支。
function minRemainingPrereqs(tasks, { done = [], checked = [], faction } = {}) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const finished = new Set(done), active = new Set(checked);
  const memo = new Map(), stack = new Set();
  const tierKey = (trader, tier) => trader + ':' + tier;
  const tierOf = id => {
    const task = byId.get(id);
    return tierKey(task?.trader, task?.wikiRequirements?.tier);
  };
  const join = (left, right) => left.flatMap(a => right.map(b => new Set([...a, ...b])));
  const quotas = new Map();
  function plans(id) {
    const task = byId.get(id);
    if (!task || finished.has(id) || active.has(id)) return [new Set()];
    if (memo.has(id)) return memo.get(id);
    if (stack.has(id)) return [];
    stack.add(id);
    let ways = [new Set()];
    const accepted = new Map((task.wikiRequirements?.prerequisites || []).map(p => [p.id, p.accepted]));
    const branch = ref => {
      if (Array.isArray(ref)) return ref.flatMap(branch);
      const key = ref?.id || ref;
      if (!byId.has(key) || finished.has(key) || (accepted.get(key) && active.has(key))) return [new Set()];
      return plans(key).map(path => new Set([...path, key]));
    };
    // requires 是 AND，内嵌数组或 requiresAny 表示 OR。
    for (const ref of new Set([...task.requires || [], ...accepted.keys()])) ways = join(ways, branch(ref));
    if (task.requiresAny?.length) ways = join(ways, branch(task.requiresAny));
    const any = task.wikiRequirements?.any;
    if (any) {
      const choices = any.options.filter(o => !faction || !o.faction || faction === o.faction);
      if (choices.length) ways = join(ways, choices.map(o => {
        const token = '@' + tierKey(any.traderId, o.tier) + ':' + o.count;
        quotas.set(token, { key: tierKey(any.traderId, o.tier), count: o.count });
        return new Set([token]);
      }));
    }
    stack.delete(id);
    memo.set(id, ways);
    return ways;
  }
  const completedTiers = new Map();
  for (const id of finished) completedTiers.set(tierOf(id), (completedTiers.get(tierOf(id)) || 0) + 1);
  function cost(path) {
    const needed = new Map(), named = new Map();
    let total = 0;
    for (const id of path) {
      const quota = quotas.get(id);
      if (quota) needed.set(quota.key, Math.max(needed.get(quota.key) || 0, quota.count));
      else {
        total++;
        named.set(tierOf(id), (named.get(tierOf(id)) || 0) + 1);
      }
    }
    // 同一商人同一等级的「任意 N 项」共享名额，具名前置完成后也占名额。
    for (const [key, count] of needed) total += Math.max(0, count - (completedTiers.get(key) || 0) - (named.get(key) || 0));
    return total;
  }
  return new Map(tasks.filter(t => !finished.has(t.id)).map(({ id }) => [id, Math.min(...plans(id).map(cost))]));
}

let lastPlan;
function clearTaskPlan() { lastPlan = null; }

function planTaskNeeds(rowsByItem, tasks, progress, settings, { includeAccepted = false, mode } = {}) {
  // 同一批查价按物品调用。只缓存任务图，物品库存每次仍取最新值。
  const signature = JSON.stringify([[...progress.done || []], [...progress.checked || []], progress.faction]);
  if (lastPlan?.tasks !== tasks || lastPlan.signature !== signature) {
    lastPlan = { tasks, signature, counts: minRemainingPrereqs(tasks, progress), byId: new Map(tasks.map(t => [t.id,t])),
      longTerm: new Set(tasks.filter(t => t.longTerm || t.name === '收藏家' || t.id === '5c51aac186f77432ea65c552').map(t => t.id)) };
  }
  const { counts, longTerm } = lastPlan;
  const threshold = Math.max(0, settings.nearQuestLimit ?? 3);
  // F3 还要提示已接任务的上交物品，即使收集清单不预囤这类物品。
  const accepted = includeAccepted ? new Set(progress.checked) : null;
  for (const [item, rows] of Object.entries(rowsByItem)) {
    // 开门钥匙可反复用，不参与收集清单的带勾筛选。F3 有单独的钥匙开关。
    rowsByItem[item] = rows.flatMap(row => {
      if (!row.fir && settings.trackNonFir === false && row.category !== 'key' &&
          !(row.category === 'plain' && accepted?.has(row.questId))) {
        if (!row.opensDoor) return [];
        row = { ...row, category: 'key', count: 1 };
      }
      const n = counts.get(row.questId);
      const priority = longTerm.has(row.questId) || row.name === '收藏家' ? 0 : n <= threshold ? 1 : 2;
      const planned = { ...row, priority, minRemainingPrereqs: Number.isFinite(n) ? n : null };
      const task = lastPlan.byId.get(row.questId);
      if (mode && task && !accepted?.has(task.id)) {
        const { playerQuestRequirements } = require('../renderer/common/player-state');
        const { traderName } = require('../renderer/common/display-names');
        const missing = playerQuestRequirements(task, settings.playerStatusByMode?.[mode], mode,
          id => traderName(id, '商人', settings.communityNames !== false)).filter(req => req.state === 'missing');
        if (missing.length) planned.missingRequirements = missing.map(req => req.label);
      }
      return planned;
    }).sort((a,b) => a.priority - b.priority || Number(b.fir) - Number(a.fir));
  }
  return rowsByItem;
}

module.exports = { clearTaskPlan, minRemainingPrereqs, planTaskNeeds };
