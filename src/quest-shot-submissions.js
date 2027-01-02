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
  return rows.map(r => ({ y: Math.round(r.y),
    text: r.parts.sort((a,b) => a.x-b.x).map(p => p.text).join(' ').normalize('NFKC').trim() }));
}

// 商人页完成行同时有蓝色底和亮青色对勾。只认同一行，不能把邻行或奖励图标当作完成。
function checkedLine({ width, height, pixels } = {}, y) {
  if (!pixels || pixels.length !== width * height * 4 || y < height * .28 || y >= height * .92) return false;
  const left = (y * width + Math.round(width * .35)) * 4;
  if (pixels[left + 2] > 30 || pixels[left] - pixels[left + 2] < 12 || pixels[left + 1] < 20) return false;
  return hasCheck({ width, height, pixels }, y, .48, .95);
}

function hasCheck({ width, height, pixels }, y, start, end) {
  let hits = 0;
  const radius = Math.ceil(height * .013);
  for (let row = y - radius; row <= y + radius; row++) {
    for (let x = Math.floor(width * start); x < width * end; x++) {
      const i = (row * width + x) * 4;
      if (pixels[i] > 205 && pixels[i + 1] > 165 && pixels[i] - pixels[i + 2] > 70) hits++;
    }
  }
  return hits >= Math.max(3, 8 * (height / 1440) ** 2);
}

function parseSubmissions(task, lines, itemNames, image) {
  // 局外截图无法证明跨截图的同局条件，禁止拼出一组已完成目标。
  if (task.sameRaid) return [];
  const goals = (task.objectives || []).filter(o => o.id && o.text).map(o => {
    const names = (o.itemIds || []).map(id => itemNames?.[id]).filter(Boolean);
    const label = String(o.text || '').replace(/^.*?(?:上交|提交|交付|移交)(?:在战局中找到的)?/, '');
    const aliases = [...names,label,label.replace(/^一罐/, '罐装')].map(foldText).filter(n => n.length >= 2 && !/^(?:物品|任务物品|所需物品)$/.test(n));
    const texts = [o.text, o.gameText].filter(Boolean).map(foldText);
    return { o, texts, name: o.type === 'giveItem' && names.length === 1 ? names[0] : o.text, total:o.count || 1, aliases };
  });
  const result = [];
  const generic = goals.filter(g => g.o.type === 'giveItem' && g.texts.includes('上交物品'));
  const pickups = goals.filter(g => g.o.type === 'findItem');
  const seen = new Set();
  let previous, checkedWithoutName = 0;
  for (const { text: row, y } of objectiveLines(lines)) {
    if (/^(?:任务)?奖励|^完成任务后/.test(row)) break;
    const state = image?.rowState?.(y);
    if (image?.rowState && !state) { previous = null; continue; }
    const checked = () => state ? state === 'checked' : checkedLine(image, y);
    // Primorsky 末尾的 y 在蓝底完成行里容易被读成 v，仍须精确匹配街道、序号和药店。
    const norm = foldText(row).replace(/primorskv(?=大街)/g, 'primorsky');
    const handover = /上交|提交|交付|移交|handin|handover/i.test(norm) && !/^(?:在战局|找到|寻找|收集)/.test(norm);
    let hits = goals.filter(g => g.o.type === 'giveItem' ? handover && g.aliases.some(n => norm.includes(n)) :
      g.texts.some(text => text.length >= 6 && norm.includes(text)));
    // 「盛装杀戮」的每组帽子共用一组可选物品 ID，只能与上一行有进度的同组物品配对。
    if (!hits.length && /^上交物品(?:[\d/]+)?$/.test(norm)) {
      hits = generic;
      if (generic.length > 1 && norm === '上交物品') {
        if (checked()) checkedWithoutName++;
        previous = null;
        continue;
      }
      if (hits.length > 1) {
        const ids = previous?.type === 'findItem' && previous.itemIds;
        hits = ids?.length ? generic.filter(g => g.o.itemIds?.length === ids.length && ids.every(id => g.o.itemIds.includes(id))) : [];
      }
    }
    previous = null;
    if (hits.length !== 1) continue;
    const { o, name, total } = hits[0];
    seen.add(o.id);
    // 卢布等大额上交会带千位分隔，不能只读末三位。
    const amounts = row.replace(/(\d)[, ](?=\d{3}(?!\d))/g, '$1');
    const fractions = [...amounts.matchAll(/(?<![\d.,])(\d{1,9})\s*[/⁄／]\s*(\d{1,9})(?![\d.,])/g)];
    let count;
    if (fractions.length === 1 && Number(fractions[0][2]) === total) count = Number(fractions[0][1]);
    else if (!fractions.length && ((!state && /已完成|已全部上交|已交付完毕/.test(norm)) || checked())) count = total;
    // 角色页的灰底表示没做完，蓝勾表示做完。数字与底色冲突时宁可留给玩家核对。
    if (state && (count === total) !== checked()) continue;
    if (count > 0 && count <= total) {
      result.push({ objectiveId:o.id, name, count, total });
      previous = o;
    }
  }
  // 「救助站点」先列全部钥匙，再列已上交的无名行。只在完整的一一对应关系下补记。
  if (checkedWithoutName && pickups.length === generic.length &&
      pickups.every(g => seen.has(g.o.id) && g.total === 1 && g.o.itemIds?.length === 1) &&
      generic.every(g => g.total === 1 && g.o.itemIds?.length === 1)) {
    const ids = new Set(pickups.map(g => g.o.itemIds[0]));
    const acquired = new Set(pickups.filter(g => result.some(r => r.objectiveId === g.o.id)).map(g => g.o.itemIds[0]));
    if (ids.size === generic.length && new Set(generic.map(g => g.o.itemIds[0])).size === ids.size &&
        generic.every(g => ids.has(g.o.itemIds[0])) && acquired.size === checkedWithoutName) {
      for (const g of generic) if (acquired.has(g.o.itemIds[0])) {
        result.push({ objectiveId: g.o.id, name: g.name, count: 1, total: 1 });
      }
    }
  }
  return result;
}

async function traderSubmissions({ selected, index, width, height, pixels, read, itemNames }) {
  const { matched } = matchQuestLines(selected, index);
  if (matched.length !== 1 || matched[0].status !== 'active') return [];
  const task = index.list.find(t => t.task.id === matched[0].id)?.task;
  if (!task?.objectives?.length || task.sameRaid) return [];
  // 图标挨着短标题时可能读成「业鹰眼」。右栏标题独立精确命中后才接受该页的目标。
  if (matched[0].score < .9) {
    const title = await read([.30,.214,.47,.069].map((p,i) => Math.round(p * (i%2 ? height : width))));
    if (!title.some(l => l.confidence >= .9 && foldText(l.text) === foldText(task.name))) return [];
  }
  // 上半部分是描述和插画，长段正文比实际目标慢得多，也可能含有相同的数量。
  const lines = await read([.30,.52,.69,.39].map((p,i) => Math.round(p * (i%2 ? height : width))));
  return parseSubmissions(task, lines, itemNames, { width, height, pixels }).map(r => ({ ...r, questId:task.id }));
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

module.exports = { objectiveLines, checkedLine, hasCheck, parseSubmissions, traderSubmissions, mergeSubmissions };
