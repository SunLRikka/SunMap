'use strict';

const { matchLine, normStatus } = require('./quest-shot');
const { hasCheck, objectiveLines, parseSubmissions } = require('./quest-shot-submissions');

// 角色 → 支线的分数在目标右侧，旧的名称列会截掉「掷弹兵 4/5」里的 4/5。
function characterQuestBox(width, height) {
  return { x: Math.round(.135 * width), y: Math.round(.126 * height),
    w: Math.round(.518 * width), h: Math.round(.836 * height) };
}

function rowBand(image, y) {
  const { width, pixels } = image;
  // 两端都在同一条色带上，避免把插画、描述、奖励里的物品和数量当作目标。
  const edge = x => {
    const i = (y * width + Math.round(width * x)) * 4;
    const b = pixels[i], g = pixels[i + 1], r = pixels[i + 2];
    if (b >= 28 && b <= 52 && g >= 21 && b - r >= 12 && r < 31) return 'blue';
    if (b >= 36 && b <= 60 && Math.max(b,g,r) - Math.min(b,g,r) < 10) return 'gray';
  };
  const state = edge(.07);
  if (!state || state !== edge(.59)) return;
  return state;
}

// 检测整页保留原来的字框坐标。只有目标色带需要通读整行，其余高度只读标题和状态，
// 否则长篇商人对白也会被逐字解码。没有可靠色带时走完整识别。
function characterTextAreas(width, height, pixels) {
  if (pixels?.length !== width * height * 4) return;
  const image = {width,height,pixels};
  const bands = [];
  const pad = Math.ceil(height * .014);
  for (let y = Math.floor(height * .13); y < height * .96; y++) {
    if (!rowBand(image,y)) continue;
    const last = bands.at(-1);
    if (!last || y - pad > last[1] + last[3]) bands.push([0,y-pad,width,2*pad]);
    else last[3] = y + pad - last[1];
  }
  if (!bands.length) return;
  return [[0,0,Math.ceil(width*.435),height],[Math.floor(width*.45),0,Math.ceil(width*.21),height],...bands];
}

function rowState(image, y) {
  const state = rowBand(image,y);
  if (!state) return;
  if (state === 'gray') return 'partial';
  if (hasCheck(image, y, .25, .65)) return 'checked';
}

async function characterQuests({ width, height, pixels, lines, index, itemNames, readNames }) {
  const image = { width, height, pixels };
  const rows = [], submissions = [];
  const bitmap = pixels?.length === width * height * 4;
  const column = (list, a, b) => list.filter(l => l?.box?.[0]?.[0] >= a * width && l.box[0][0] < b * width);
  const badges = objectiveLines(column(lines, .475, .555)).map(({ text, y }) => {
    const label = text.replace(/[\s!！]/g, '');
    // 「可完成」和 100% 都可能还没交任务。只接受明确的已完成徽标。
    return { y, status: label === '完成' ? '' : normStatus(label) };
  }).filter(b => b.status);
  const titleAt = (list, y) => {
    const titles = objectiveLines(column(list, .13, .397)).filter(r => Math.abs(r.y - y) < height * .022);
    if (titles.length !== 1) return;
    const line = titles[0].text;
    const hit = matchLine(line, index);
    // 短标题少一个字，或 PVE / PVP 目录不符时，模糊命中不能作为目标依据。
    if (hit?.kind === 'hit' && hit.score === 1) return { line, task: hit.tasks[0] };
  };
  for (const [i, { y, status }] of badges.entries()) {
    let title = titleAt(lines, y);
    // 大框 OCR 偶尔把「投机第一步」切成「投机第」「步」。只对缺失标题再读一次窄列。
    if (!title && readNames) {
      title = titleAt(await readNames(y), y);
    }
    if (!title) continue;
    const { line, task } = title;
    rows.push({ line, status });
    if (!bitmap || status !== 'active') continue;
    // 展开行名称右侧是浅色高亮。只在该行和下一条任务间取目标，禁止沿用上一条任务名。
    const pos = (y * width + Math.round(.365 * width)) * 4;
    if (Math.min(pixels[pos], pixels[pos + 1], pixels[pos + 2]) < 90) continue;
    const end = badges[i + 1]?.y ?? height;
    const goals = lines.filter(l => l?.box?.[0]?.[1] > y + .04 * height && l.box[0][1] < end - .025 * height);
    const parsed = parseSubmissions(task, goals, itemNames, { rowState: y => rowState(image, y) });
    for (const goal of parsed) submissions.push({ ...goal, questId: task.id });
  }
  return { rows, submissions };
}

module.exports = { characterQuestBox, characterQuests, characterTextAreas };
