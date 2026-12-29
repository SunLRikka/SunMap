'use strict';

const { foldText } = require('./search-fold');
const { matchQuestLines } = require('./quest-shot');

// 同一目标的物品名、件数和「上交」按钮可能分成三块 OCR 文本。
// 先按基线组行，不把下一个物品的分数填给上一项。
function objectiveLines(lines) {
  const parts = [];
  for (const line of lines || []) {
    if (!line?.text || !Number.isFinite(line.confidence) || line.confidence < .72 || !Array.isArray(line.box) || line.box.length !== 4) continue;
    const ys = line.box.map(p => p[1]), x = Math.min(...line.box.map(p => p[0]));
    const h = Math.max(...ys) - Math.min(...ys), y = Math.min(...ys) + h / 2;
    if (Number.isFinite(x + y) && h > 0) parts.push({ text:line.text, x, y, h });
  }
  const rows = [];
  for (const p of parts.sort((a,b) => a.y-b.y)) {
    const last = rows.at(-1);
    if (last && p.y - last.y <= Math.max(last.h,p.h)*.55) last.parts.push(p);
    else rows.push({ ...p, parts:[p] });
  }
  return rows.map(r => r.parts.sort((a,b) => a.x-b.x).map(p => p.text).join(' ').normalize('NFKC').trim());
}

function parseSubmissions(task, lines, itemNames) {
  const goals = (task.objectives || []).filter(o => o.type === 'giveItem' && o.id).map(o => {
    const names = (o.itemIds || []).map(id => itemNames?.[id]).filter(Boolean);
    const label = String(o.text || '').replace(/^.*?(?:上交|提交|交付|移交)(?:在战局中找到的)?/, '');
    const aliases = [...names,label].map(foldText).filter(n => n.length >= 2 && !/^(?:物品|任务物品|所需物品)$/.test(n));
    return { objectiveId:o.id, name:names.length === 1 ? names[0] : o.text, total:o.count || 1, aliases };
  });
  const result = [];
  for (const row of objectiveLines(lines)) {
    if (/^(?:任务)?奖励|^完成任务后/.test(row)) break;
    const norm = foldText(row);
    if (!/上交|提交|交付|移交|handin|handover/i.test(norm) || /^(?:在战局|找到|寻找|收集)/.test(norm)) continue;
    const hits = goals.filter(g => g.aliases.some(n => norm.includes(n)));
    if (hits.length !== 1) continue;
    const { objectiveId, name, total } = hits[0];
    // 卢布等大额上交会带千位分隔，不能只读末三位。
    const amounts = row.replace(/(\d)[, ](?=\d{3}(?!\d))/g, '$1');
    const fractions = [...amounts.matchAll(/(?<![\d.,])(\d{1,9})\s*[/⁄／]\s*(\d{1,9})(?![\d.,])/g)];
    let count;
    if (fractions.length === 1 && Number(fractions[0][2]) === total) count = Number(fractions[0][1]);
    else if (!fractions.length && /已完成|已全部上交|已交付完毕/.test(norm)) count = total;
    if (count > 0 && count <= total) result.push({ objectiveId, name, count, total });
  }
  return result;
}

async function traderSubmissions({ selected, index, width, height, read, itemNames }) {
  const { matched } = matchQuestLines(selected, index);
  if (matched.length !== 1 || matched[0].status !== 'active' || matched[0].score < .9) return [];
  const task = index.list.find(t => t.task.id === matched[0].id)?.task;
  if (!task?.objectives?.some(o => o.type === 'giveItem')) return [];
  const lines = await read([.30,.275,.69,.63].map((p,i) => Math.round(p * (i%2 ? height : width))));
  return parseSubmissions(task, lines, itemNames).map(r => ({ ...r, questId:task.id }));
}

function mergeSubmissions(matched, candidates) {
  // 多张截图可能拍到同一项，只取已确认的最高进度，不累加。
  const active = new Set(matched.filter(r => r.status === 'active').map(r => r.id));
  const byGoal = new Map();
  for (const row of candidates) {
    if (!active.has(row.questId) || row.count <= (byGoal.get(row.objectiveId)?.count || 0)) continue;
    byGoal.set(row.objectiveId,row);
  }
  return [...byGoal.values()];
}

module.exports = { parseSubmissions, traderSubmissions, mergeSubmissions };
