'use strict';

// 用法：node tools/build-market-task-supplement.js <SPT 模板目录中的 quests.json>
// 仅构建时读取本地模板，运行时无需 SPT。保留核准的目标 ID，便于更新快照后追溯合计数量。
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('../src/quests-data');
const { hasTaskNeed } = require('../src/market-task-needs');

const TYPES = new Map([
  ['PlaceBeacon', 'mark'],
  ['LeaveItemAtLocation', 'plantItem'],
  ['HandoverItem', 'giveItem'],
]);

function confirmedItem(condition, objective, itemIds) {
  const type = TYPES.get(condition.conditionType);
  if (!type || objective?.type !== type || objective.optional || objective.anyItem || condition.optional || condition.parentId) return;
  const { target, value } = condition;
  if (!Array.isArray(target) || target.length !== 1 || !itemIds.has(target[0])) return;
  if (!Number.isSafeInteger(value) || value <= 0 || objective.count !== value) return;
  if (objective.itemTotal && objective.itemTotal !== value) return;
  // mark 经常只有地点。比如「信号 - 3」用的是信号干扰器，不能统一填 MS2000。
  const ids = objective.itemIds || [];
  if (ids.length ? ids.length !== 1 || ids[0] !== target[0] : type !== 'mark') return;
  if (objective.item && objective.item !== target[0]) return;
  const fir = objective.foundInRaid ?? objective.fir;
  if (fir != null && condition.onlyFoundInRaid != null && fir !== condition.onlyFoundInRaid) return;
  return { item: target[0], foundInRaid: !!(fir ?? condition.onlyFoundInRaid), placement: type !== 'giveItem' };
}

// 新任务可能还没有 SPT 模板，补录目标的 ID 也可能由地图页生成。只有明确消耗单种物品的
// 安放/标记才能从合并任务补足。旧补录曾把「上交」「寻找」「修复」也标成 plantItem。
function mergedPlacements(task, template, itemIds) {
  if (task.edition || task.faction || task.prestigeStage || (template && !task._eftarkov)) return [];
  const goals = task.objectives || [];
  const conditions = template?.conditions?.AvailableForFinish || [];
  const byItem = new Map();
  for (const o of goals) {
    if (!['plantItem', 'mark'].includes(o.type) || o.optional || o.anyItem || o.itemIds?.length !== 1) continue;
    const item = o.itemIds[0];
    if (!itemIds.has(item) || (o.item && o.item !== item) || !o.id || goals.filter(g => g.id === o.id).length !== 1 ||
        !Number.isSafeInteger(o.count) || o.count <= 0 || !/安放|放置|藏匿|埋藏|藏在|安装|标记/.test(o.text) ||
        /任意|任选|上交/.test(o.text)) continue;
    if (!byItem.has(item)) byItem.set(item, []);
    byItem.get(item).push(o);
  }
  const result = [];
  for (const [item, group] of byItem) {
    const total = group.reduce((sum, o) => sum + o.count, 0);
    if (!Number.isSafeInteger(total) || group.some(o => o.itemTotal != null && o.itemTotal !== total && o.itemTotal !== o.count)) continue;
    const fir = new Set(group.map(o => o.foundInRaid ?? o.fir ?? /战局[中内](?:找到|带出)|found in raid/i.test(o.text)));
    if (fir.size !== 1) continue;
    const [foundInRaid] = fir;
    if (template) {
      // 有模板时仍须逐项核准数量与资格，不能拿同一条模板记录匹配多个埋点。
      const matches = conditions.filter(c => ['LeaveItemAtLocation', 'PlaceBeacon'].includes(c.conditionType) &&
        c.target?.length === 1 && c.target[0] === item);
      if (matches.length !== group.length || matches.some(c => c.parentId || c.optional ||
          (c.onlyFoundInRaid != null && c.onlyFoundInRaid !== foundInRaid))) continue;
      const amounts = matches.map(c => c.value).sort();
      if (group.map(o => o.count).sort().some((n,i) => n !== amounts[i])) continue;
    }
    result.push({ item, foundInRaid, group });
  }
  return result;
}

function buildSupplement({ quests, templates, itemIds, requirements, conflicts }) {
  const traders = new Map(quests.traders.map(t => [t.id, t.nickname]));
  const result = [];
  for (const task of quests.tasks) {
    const template = templates[task.id];
    const traderName = traders.get(task.trader);
    if (!task.id || !traderName || !task.name || (template && (template._id !== task.id || template.traderId !== task.trader))) continue;
    if (conflicts[task.id]?.length) continue;
    const conditions = template?.conditions?.AvailableForFinish || [];
    const missingModes = item => ['regular', 'pve'].filter(mode => {
      const items = requirements.modes[mode];
      return items && (!task.modes?.length || task.modes.includes(mode))
        && !hasTaskNeed(items[item], task.id, task.name);
    });
    const byItem = new Map();
    for (const c of conditions) {
      if (!c.id || !TYPES.has(c.conditionType)) continue;
      const matches = (task.objectives || []).filter(o => o.id === c.id);
      if (matches.length !== 1 || conditions.filter(x => x.id === c.id).length !== 1) continue;
      const need = confirmedItem(c, matches[0], itemIds);
      if (!need) continue;
      const { item, foundInRaid, placement } = need;
      if (!byItem.has(item)) {
        const modes = missingModes(item);
        if (!modes.length) continue;
        byItem.set(item, { questId: task.id, name: task.name, traderName, modes, ...need, count: 0, objectives: [] });
      }
      const row = byItem.get(item);
      // 同一任务有多个藏匿点时累加。交付与放置或带勾条件不一致时，不能折成一笔需求。
      if (!row || row.placement !== placement || row.foundInRaid !== foundInRaid) {
        byItem.set(item, null);
        continue;
      }
      row.objectives.push(c.id);
      row.count += c.value;
    }
    for (const row of byItem.values()) if (row) result.push(row);
    for (const { item, foundInRaid, group } of mergedPlacements(task, template, itemIds)) {
      if (byItem.has(item)) continue;
      const variants = new Map();
      for (const mode of missingModes(item)) {
        const applicable = group.filter(o => !task.omitObjectivesByMode?.[mode]?.includes(o.id));
        if (!applicable.length) continue;
        const objectives = applicable.map(o => o.id);
        const key = JSON.stringify(objectives);
        if (!variants.has(key)) variants.set(key, { questId:task.id, name:task.name, traderName, modes:[], item,
          foundInRaid, placement:true, count:applicable.reduce((n,o) => n + o.count, 0), objectives });
        variants.get(key).modes.push(mode);
      }
      result.push(...variants.values());
    }
  }
  return result;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) throw new Error('请传入本地 SPT 任务模板 quests.json 的路径');
  const data = path.resolve(__dirname, '../data');
  const quests = load(path.join(data, 'quests-dump.json'));
  const templates = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const result = buildSupplement({
    quests, templates,
    itemIds: new Set(require('../data/economy-dump.json').items.map(i => i.id)),
    requirements: require('../data/requirements-dump.json'),
    conflicts: require('../data/quest-conflicts.json'),
  });
  if (!result.length) throw new Error('没有匹配目标，请检查模板版本和路径');
  fs.writeFileSync(path.join(data, 'market-task-supplement.json'),
    '[\n' + result.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n');
  console.log('补充任务物品', result.length, '项，核准目标', result.flatMap(row => row.objectives).length, '个');
}

module.exports = { buildSupplement };
