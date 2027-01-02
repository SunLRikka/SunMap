'use strict';

const { currentPrestigeTask } = require('../renderer/common/prestige-tasks');
const { blockedOnFlea, fleaBuyLevel } = require('../renderer/common/flea-market');
const lockKeys = require('../data/task-lock-keys.json');
const { taskChoices, selectedChoices } = require('./quest-choices');
const { pendingStoryUses } = require('../renderer/common/story-items');
const indices = new WeakMap();
const nameKey = name => String(name).normalize('NFKC').replace(/\s*\(PV[EP]\)$/i, '').trim();
const rank = { fir: 4, plain: 3, key: 2, pool: 1 };

function anyItemGroup(o) {
  if (!['giveItem', 'findItem'].includes(o.type)) return null;
  const text = String(o.text || '');
  if (!(o.itemIds?.length > 1 || /任意|任选/.test(text) || (!o.item && !o.itemIds?.length && /物品[：:]/.test(text)))) return null;
  const label = text.replace(/^(?:上交|找到|寻找)\s*/, '').replace(/^(?:任意(?:样式的)?|任选)\s*/, '')
    .replace(/^(?:在)?战局[中内](?:找到|带出)的?\s*/, '').replace(/^物品[：:]\s*/, '')
    .replace(/\s*\d+\s*个$/, '').trim().replace(/^饮料$/, '饮品') || '物品';
  return { label, count: o.count || 1, lowDifficulty: /^(?:食物|食品|饮品|医疗物品)$/.test(label) };
}

function demandIndex(tasks) {
  if (indices.has(tasks)) return indices.get(tasks);
  const byItem = new Map(), byId = new Map(), byName = new Map();
  function add(id, value) {
    if (!id) return;
    if (!byItem.has(id)) byItem.set(id, []);
    byItem.get(id).push(value);
  }
  for (const task of tasks) {
    byId.set(task.id, task);
    const name = nameKey(task.name);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(task);
    for (const o of task.objectives || []) {
      const keyGroups = o.requiredKeys?.length ? o.requiredKeys :
        o.keyPickup ? [[o.keyPickup.keyId]] : (lockKeys[o.id] || []).map(id => [id]);
      for (const keys of keyGroups) {
        for (const id of new Set(keys)) add(id, { task, o, type: 'key', keys });
      }
      if (!['giveItem','findItem','plantItem','mark','useItem','buildWeapon','sellItem'].includes(o.type)) continue;
      const ids = new Set(o.itemIds?.length ? o.itemIds : [o.item]);
      // itemTotal 是候选种数乘以所需件数，单种物品要两件也会大于一。
      const group = o.anyItem || anyItemGroup(o);
      const pool = group || ids.size > 1 || o.optional || /任意|任选/.test(o.text);
      const fir = o.foundInRaid || o.fir || /战局[中内](?:找到|带出)|found in raid/i.test(o.text);
      const choice = group && taskChoices(task).find(g => g.objectiveId === o.id || g.findId === o.id);
      for (const id of ids) add(id, { task, o, type: pool ? 'pool' : fir ? 'fir' : 'plain', fir: !!fir, group, choice });
    }
  }
  const index = { byItem, byId, byName };
  indices.set(tasks, index);
  return index;
}

function taskAllowed(task, { mode, faction, edition, prestigeLevel }) {
  if (!currentPrestigeTask(task, mode, prestigeLevel)) return false;
  if (task.modes?.length && !task.modes.includes(mode)) return false;
  if (/[(（]PVE[)）]/i.test(task.name) && mode !== 'pve' || /[(（]PVP[)）]/i.test(task.name) && mode === 'pve') return false;
  const rules = task.wikiRequirements || {};
  const sides = task.faction ? [task.faction] : rules.any?.options?.map(x => x.faction) || [];
  if (faction && sides.length && sides.every(s => s === 'BEAR' || s === 'USEC') && !sides.includes(faction)) return false;
  const version = task.edition || (/黑边版本专属/.test(rules.notes) ? 'eod' : null);
  return !edition || !version || version === edition;
}

// 任选组扣整组库存。库存缺行表示没有该物品，缺少候选清单或未能读取库存则无法确认。
function poolRemaining(o, count, fir, stock, selected) {
  const ids = new Set(selected?.length ? selected : o.itemIds);
  if (!stock || (!selected?.length && ids.size < 2) || !Number.isSafeInteger(count)) return null;
  for (const id of ids) {
    if (!id) return null;
    if (!Object.hasOwn(stock, id)) continue;
    const held = stock[id]?.[fir ? 'fir' : 'total'];
    if (!Number.isSafeInteger(held) || held < 0) return null;
    count -= held;
  }
  return Math.max(0, count);
}

function taskDemands(tasks, itemId, summaryRows, options) {
  const { done, completed, submitted } = options;
  const { byItem, byId, byName } = demandIndex(tasks);
  const rows = new Map(), groups = new Map();
  function put(task, type, count, fir, group) {
    if (!task || done.has(task.id) || (options.accepted ? !options.accepted.has(task.id) : !taskAllowed(task, options))) return;
    const old = rows.get(task.id);
    if (old && rank[old.category] > rank[type]) return;
    rows.set(task.id, { name: task.name, questId: task.id, count, fir, category: type, ...(group ? { anyItem: group } : {}),
      priority: type === 'pool' ? '可替代' : type === 'key' ? '留一把' : fir ? '优先囤' : '按需囤' });
  }
  for (const entry of byItem.get(itemId) || []) {
    const id = entry.task.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(entry);
  }
  for (const row of summaryRows) {
    const matches = byName.get(nameKey(row.name)) || [];
    // 旧快照的同名行没有档位，数量也可能相同。以本阶段实际目标为准。
    if (matches.some(t => t.prestigeStage) || nameKey(row.name) === '新起点') continue;
    const task = row.questId ? byId.get(row.questId) : matches.length === 1 ? matches[0] : null;
    if (!task) {
      if (!row.questId && !matches.length && taskAllowed(row, options)) rows.set(row.name, { ...row, category: row.fir ? 'fir' : 'plain' });
      continue;
    }
    const objectives = groups.get(task.id);
    if (objectives?.every(e => ['pool','key'].includes(e.type))) continue;
    if (objectives?.every(e => completed.has(e.o.id))) continue;
    put(task, row.fir ? 'fir' : 'plain', row.count, row.fir);
  }
  for (const entries of groups.values()) {
    const task = entries[0].task;
    const totals = {}, doors = [], pools = [];
    const handIns = entries.filter(e => e.o.type === 'giveItem' && e.type !== 'key');
    // 「纺织业」只在找到目标写带√，即使已找到，上交仍要带√。同名任务不能靠旧快照分配条件。
    const pairedFir = handIns.length === 1 && handIns[0].type === 'plain'
      && entries.some(e => e.o.type === 'findItem' && e.type === 'fir' && e.o.count === handIns[0].o.count);
    for (const entry of entries) {
      const { o, group, keys } = entry;
      const type = pairedFir && entry === handIns[0] ? 'fir' : entry.type;
      const selected = entry.choice && selectedChoices(entry.choice, options.choices);
      if (selected?.length && !selected.includes(itemId)) continue;
      const fir = type === 'fir' || entry.fir || entry.choice?.fir;
      if (options.showEasyFir === false && group?.lowDifficulty && fir) continue;
      if (completed.has(o.id)) continue;
      if (type === 'key') doors.push(keys);
      // 找到与上交常指同一批物资，优先采用上交口径。
      if (type !== 'key' && o.type === 'findItem' && handIns.length) continue;
      const count = type === 'key' ? 1 : (o.count || 1) - (submitted[o.id] || 0);
      if (count <= 0) continue;
      totals[type] = type === 'key' ? 1 : (totals[type] || 0) + count;
      const old = rows.get(task.id);
      put(task, type, Math.max(old?.category === type ? old.count : 0, totals[type]), !!fir, group);
      if (type === 'pool' && o.type === 'giveItem' && !o.optional) {
        pools.push({ fir: !!fir, poolRemaining: poolRemaining(o, count, fir, options.stock, selected) });
      }
    }
    // 上交和开门分开判断。只有另一个未完成目标明确使用该钥匙时才保留开门用途。
    const row = rows.get(task.id);
    // 同一任务仍只显示一行，背包保护需逐组核对，避免后一组已满把先前的金勾缺口覆盖。
    if (row?.category === 'pool') {
      const positive = pools.reduce((n, p) => n + (p.poolRemaining || 0), 0);
      row.poolRemaining = positive || (pools.some(p => p.poolRemaining === null) ? null : 0);
    }
    if (row && pools.length && (pools.length > 1 || row.category !== 'pool' || row.fir !== pools[0].fir)) {
      row.poolGroups = pools;
    }
    if (row && doors.length) {
      if (row.category !== 'key') row.opensDoor = true;
      if (options.stock !== undefined) row.doorStatus = doorStatus(itemId, doors, options.stock);
    }
  }
  return [...rows.values()].sort((a,b) => rank[b.category] - rank[a.category]);
}

// 开门不消耗上交数量。同组任意一把可用，不同门的备选组必须分别满足。
function doorStatus(itemId, groups, stock) {
  if (!stock) return { label: '库存未知', owned: false };
  const held = id => stock[id]?.total > 0;
  if (held(itemId)) return { label: '仓库已有', owned: true };
  if (groups.every(keys => keys.some(held))) return { label: '已有替代钥匙', owned: true };
  return { label: '建议留一把', owned: false };
}

function fleaAccess(item, pmcLevel, hasNeeds, mode) {
  const blocked = !!item && blockedOnFlea(item);
  // 全局任务不是个人等级门槛。客户端尚无经过验证的全局完成信号。
  if (mode === 'pvps') return { season: true, buy: null, list: null, blocked, shared: false, locked: false, protect: false };
  const buy = blocked ? null : fleaBuyLevel(item);
  const list = blocked ? null : item?.minFleaSell || buy;
  const locked = !!buy && pmcLevel > 0 && pmcLevel < buy;
  return { buy, list, blocked, shared: !!buy && !item.minFleaSell, locked, protect: !!hasNeeds && locked };
}

// 共享快照仅含当前已接任务和不可用目标，不能套用查询者的阵营、版本、库存和上交数量。
function peerTaskDemands(tasks, itemId, room, display) {
  if (!display?.peers || room?.status !== 'online') return [];
  const rows = [];
  for (const peer of room.peers || []) {
    const ids = room.quests?.[peer.id];
    if (!Array.isArray(ids) || !ids.length) continue;
    const matches = taskDemands(tasks, itemId, [], { accepted: new Set(ids), done: new Set(),
      completed: new Set(peer.plan?.hidden), submitted: {}, showEasyFir: display.easyFir });
    for (const row of matches) rows.push({ ...row, kind: 'task', peer: true,
      text: (peer.nick || '队友') + ' · ' + row.name });
  }
  return rows;
}

function storyDeliveryDemands(item, story, mode) {
  return pendingStoryUses(item, story, mode)
    .filter(use => use.delivery && Number.isSafeInteger(use.count) && use.count > 0)
    .map(use => ({ name: '剧情 · ' + use.name + ' · 上交', count: use.count, fir: use.delivery.fir }));
}

module.exports = { peerTaskDemands, taskDemands, storyDeliveryDemands, fleaAccess, anyItemGroup, taskAllowed };
