'use strict';

const { objectiveLines, checkedLine } = require('./quest-shot-submissions');
const { operationIcons } = require('../renderer/common/operation-objective');
const portraits = require('./operation-portraits.json');

// 行动任务没有可复用的剧情任务 ID。只把选中行的时限和右侧详情配对，
// 否则同一商人两条「寻物上交」会被当成同一条。
// 常见标题可以省一次 OCR，也兼容分组标题已滚出屏幕的截图。目标不按标题套模板。
const familiarTitles = /^(歼灭|寻物上交|寻物并撤离|撤离地点|撤离|探索|淘汰|搜寻并移交|消灭|收集|搜集|拾取)$/;
const compact = raw => String(raw ?? '').normalize('NFKC').replace(/\s+/g, '');

function remainingSeconds(raw) {
  // 选中行右侧的蓝色方块图标偶尔单独识别成“品”。只清掉独立图标行，
  // 不在任意文字中搜时间，否则多行倒计时会误配到相邻任务。
  const s = compact(String(raw ?? '').split(/\r?\n/).filter(line => !/^[品□口◇◆]$/.test(compact(line))).join(''))
    // 720p 选中行的 23:32:47 会读成 2332:47。只补完整六位且还保留秒分隔符的时间。
    .replace(/^((?:[0-6]天)?\d{2})(\d{2}:\d{2})/, '$1:$2');
  const m = s.match(/^(?:([0-6])天)?([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)[>〉›»]?$/);
  if (!m) return null;
  return ((Number(m[1] || 0) * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4]);
}

const rewardHeading = /^(?:(?:任务)?奖励(?:$|[\s:])|(?:经验(?:值)?|EXP|声望)(?:$|[:+]|\s+\+?\d))/i;
const progressEnd = /(?:^|\s)\d+\/\d+$/;
function readObjective(text, flags = {}) {
  // OCR 的标题、奖励和图标残片不能变成行动目标。次数由识别后的目标类型决定。
  const icons = operationIcons(text);
  if (icons.squadShared) flags.squadShared = true;
  const lines = icons.goal.normalize('NFKC')
    .replace(/\n\s*[MW]\s*\n(?=\s*上交在战局)/g, '\n').split(/\r?\n/);
  const result = [];
  for (const row of lines) {
    let line = row.trim();
    if (rewardHeading.test(line)) {
      // 缩小后「奖励」可能只剩半个标题，紧邻进度和经验时不能变成第二项目标。
      if (/^[奖励]$/.test(result.at(-1)) && progressEnd.test(result.at(-2))) result.pop();
      break;
    }
    if (!line || line === '目标') continue;
    line = line.replace(/^[^\p{Script=Han}A-Za-z0-9]*?(?=上交|以幸存|消灭|击杀)/u, '')
      .replace(/["”](?=\d+\s*\/\s*\d+$)/u, ' ')
      .replace(/[\s“”"‘’]*$/u, '').replace(/[“”"]/gu, '').replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');
    // 选中行的图标偶尔被读成一串单字符。只在正文开头清掉这些残片，
    // 后面的「50」「米」「近战」「头部」等短行都可能是独立的限制条件。
    if (/^(上交|以幸存|消灭|击杀|在单场战局|携带指定类别)/.test(line) &&
        result.every(s => [...s].length === 1)) result.length = 0;
    // 右侧“上交”是按钮。两个无需计数的火药上交目标也要各占一行。
    if (line === '上交' && result.some(s => /^上交.+/.test(s))) continue;
    // 黑商歼灭的准星会被排到 0/3 后面，单独成为第二条「Q」。保留正文和型号中的字母。
    if (/^[Q〇○]$/.test(line) && progressEnd.test(result.at(-1))) continue;
    if (line && !/^[?？□]+$/.test(line)) result.push(line);
  }
  // 同一张图可有多条要求。保留计数行末尾的边界，方便重拍时只比较要求。
  return result.map((line, i) => {
    if (!i) return line;
    return (progressEnd.test(result[i - 1]) || /^(?:上交|移交|提交)(?:在战局|物品)/.test(line) ? '\n' : ' ') + line;
  }).join('').replace(/((?:消灭|击杀)[^:\n]*:\s*)[Q〇○]\s*(?=从(?:高于|低于)\s*\d+\s*米)/g, '$1');
}

function parseOperation({ title, badge, clock, objective, trader, takenAt, section, squadShared, allowSummary }) {
  const label = compact(title);
  if (!label || (!familiarTitles.test(label) && !section?.endsWith('行动任务'))) return null;
  const status = compact(badge);
  if (!/进行中|已接受/.test(status) || /未接受|未接取|未进行中|已完成|失败/.test(status)) return { skip: true };
  const seconds = remainingSeconds(clock);
  // 角色页的单件目标没有分数，按 OCR 基线分开的各行仍须独立核对。
  const flags = {};
  const goal = (Array.isArray(objective) ? objective : [objective]).map(text => readObjective(text, flags)).filter(Boolean).join('\n');
  if (!seconds) return { incomplete:true, reason:seconds === 0 ? '倒计时已经归零' : '未读到选中行的完整倒计时' };
  const summaryOnly = !/[\p{Script=Han}A-Za-z]{2}/u.test(compact(goal));
  if (!(takenAt > 0)) return { incomplete:true, reason:'缺少截图时间，无法推算到期时间' };
  const place = status.split(/进行中|已接受/)[0].replace(/[!！:：·]+$/g, '').slice(0, 25);
  // 低分辨率的 Scav 角标有时被读成 Seav，只在黑商任务中去掉这个角色前缀。
  const location = trader === '黑商' ? place.replace(/^S[ce]av/i, '') : place;
  if (summaryOnly && !(allowSummary && trader && location && familiarTitles.test(label))) {
    return { incomplete:true, reason:'未读到任务目标，请展开任务并截全目标文字' };
  }
  return {
    title: label, trader, location, goal:summaryOnly ? '' : goal, takenAt,
    ...(summaryOnly ? { summaryOnly:true } : {}),
    ...(squadShared || flags.squadShared ? { squadShared:true } : {}),
    kind: seconds >= 86400 ? 'weekly' : 'daily',
    expiresAt: takenAt + seconds * 1000,
  };
}

const traderNames = { prapor: '俄商', therapist: '医生', fence: '黑商', skier: '滑雪者', peacekeeper: '维和者',
  mechanic: '机械师', ragman: '拉格曼', jaeger: '猎人', ref: '竞技场裁判' };
const traders = Object.values(traderNames);
function selectedTrader(pixels, w, h) {
  // 商人头像下方的浅色选中条。比例或位置不匹配时留给玩家核对。
  if (Math.abs(w / h - 16 / 9) > 0.035) return '';
  const hits = traders.filter((_, i) => {
    let bright = 0;
    for (let j = 0; j < 12; j++) {
      const x = Math.round(w * (25 + i * 168 + j * 10) / 2560);
      const p = 4 * (Math.round(h * 0.17) * w + x);
      if (pixels[p + 2] >= 150 && pixels[p + 1] >= 140 && pixels[p] >= 115) bright++;
    }
    return bright >= 7;
  });
  return hits.length === 1 ? hits[0] : '';
}

// 商人目标栏最左侧是三个人形，准星在正文前方。两者要分开判，单凭击杀类型不能推出共享。
function squadIcon(pixels, width, height) {
  if (pixels?.length !== width * height * 4 || Math.abs(width / height - 16 / 9) > .035) return false;
  const green = (x, y) => pixels[4 * (Math.floor(y * height / 1440) * width + Math.floor(x * width / 2560)) + 1];
  const base = Math.max(green(809, 830), green(809, 865), green(790, 843), green(830, 843));
  const lit = (x, y) => green(x, y) > base + 62;
  return lit(809, 841) && lit(799, 845) && lit(820, 845) && lit(809, 856) &&
    !lit(799, 837) && !lit(820, 837);
}

// 商人页单件上交只显示居中的物品名和完成勾。多件目标的计数条会把正文推向左侧，
// 即使 OCR 漏读分数也不能按一件处理。手形图标可能被读成低置信度的 M / W。
function handoverRows(data, image) {
  const lines = data.lines.filter(line => !/^[MW✓√]$/.test(compact(line?.text)));
  const rows = objectiveLines(lines);
  let end = rows.findIndex(row => rewardHeading.test(row.text));
  // 1080p 的「奖励」位于裁框左边缘，置信度可能低于正文阈值。仍须逐行确认上交目标。
  if (end < 0 && /(?:^|\n)奖励(?:\r?\n|$)/.test(data.text)) end = rows.length;
  if (end < 1) return data.text;
  const goals = rows.slice(0, end).filter(row => !/^(?:目标|上交)$/.test(row.text));
  if (!goals.length || !goals.every(row => /^上交.+/.test(row.text)) ||
      goals.length < (data.text?.match(/上交在战局/g)?.length || 0)) return data.text;
  const { width, height, pixels } = image;
  return goals.map(({ text, y }) => {
    if (pixels?.length !== width * height * 4 || !/^上交在战局中找到(?:或合成)?的物品\s*:\s*["“].+/.test(text) ||
        /\d\s*\/\s*\d/.test(text)) return text;
    const parts = lines.filter(line => line.confidence >= .72 && line.box?.length === 4 &&
      Math.abs(line.box.reduce((sum, p) => sum + p[1], 0) / 4 - y) < height * .012);
    const xs = parts.flatMap(line => line.box.map(p => p[0]));
    const center = (Math.min(...xs) + Math.max(...xs)) / 2 / width;
    if (center < .632 || center > .674) return text;
    if (checkedLine(image, y)) return text + ' 1/1';
    const i = (width * y + Math.round(width * .35)) * 4;
    const gray = pixels[i + 1] >= 32 && pixels[i + 1] <= 60 && Math.abs(pixels[i] - pixels[i + 2]) < 10;
    return gray ? text + ' 0/1' : text;
  }).join('\n') + '\n奖励';
}

async function recognizeOperation({ pixels, width, height, selected, badge, takenAt, read }) {
  if (!selected) return null;
  const box = (x, y, w, h) => ({
    x: Math.round(width * x / 2560), y: Math.round(height * y / 1440),
    w: Math.round(width * w / 2560), h: Math.round(height * h / 1440),
  });
  const title = compact(await read(box(815, 312, 540, 74)));
  if (!title) return null;
  const familiar = familiarTitles.test(title);
  const active = /进行中|已接受/.test(compact(badge));
  if (familiar && !active) return { skip: true };
  const clockBox = box(481, 0, 248, 1);
  const clock = await read({ ...clockBox, y: selected.y, h: selected.h });
  let section;
  if (!familiar) {
    // 新标题必须同时有选中行时限和该行上方最近的分组证据，避免截走普通限时任务。
    const list = box(5, 480, 465, 1);
    if (!remainingSeconds(clock) || selected.y <= list.y) return null;
    const above = await read({ ...list, h: selected.y - list.y });
    section = String(above || '').split(/\r?\n/).map(compact).findLast(line => line.endsWith('任务'));
    if (!section?.endsWith('行动任务')) return null;
  }
  if (!active) return { skip: true };
  const readGoals = async h => {
    const handover = /寻物上交|搜寻并移交/.test(title);
    const raw = await read(box(787, 805, 1720, h), handover);
    if (!handover) return raw;
    let data;
    try { data = JSON.parse(raw); } catch { return raw; }
    return data?.lines ? handoverRows(data, { pixels, width, height }) : data?.text ?? raw;
  };
  let objective = await readGoals(255);
  // 多条限制可能把奖励区推到常规裁框以下。只在扩展后能确认边界时采用第二次结果。
  const hasFooter = raw => String(raw || '').normalize('NFKC').split(/\r?\n/).some(line => rewardHeading.test(line.trim()));
  if (!hasFooter(objective)) {
    const extended = await readGoals(416);
    if (hasFooter(extended)) objective = extended;
  }
  return parseOperation({ title, badge, clock, objective, takenAt, section, trader: selectedTrader(pixels, width, height),
    squadShared:squadIcon(pixels, width, height), allowSummary:true });
}

// 「支线任务」也露出「行动任务」字样。先看页签横条是否选中，随后还要核对标题和表格。
function operationTabSelected({ width, height, pixels }) {
  if (!pixels || pixels.length !== width * height * 4) return false;
  const green = (x, y) => pixels[4 * (Math.floor(y * height / 1440) * width + Math.floor(x * width / 2560)) + 1];
  let hits = 0;
  for (let x = 450; x <= 600; x += 25) {
    if (green(x, 75) > 145 && green(x, 75) - green(x, 118) > 65) hits++;
  }
  return hits >= 6 && green(390, 75) < 125 && green(665, 75) < 125;
}

function operationListBox(width, height) {
  return [65, 55, 1610, 1320].map((v, i) => Math.round(v * (i % 2 ? height / 1440 : width / 2560)));
}

async function confirmOperationTab(width, height, read) {
  const title = await read({ x: Math.round(width * .163), y: Math.round(height * .041),
    w: Math.round(width * .096), h: Math.round(height * .041) });
  return compact(title) === '行动任务';
}

// 头像会受选中底色影响，比较去除亮度偏移后的相关性。奖励里并不总有商人名。
function normalized(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const centered = values.map(v => v - mean);
  const length = Math.hypot(...centered) || 1;
  return centered.map(v => v / length);
}
const samples = Object.entries(portraits).map(([slug, values]) => [traderNames[slug], normalized(values)]);
function rowTrader({ pixels, width, height }, y) {
  if (!pixels || pixels.length !== width * height * 4) return '';
  const cells = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    let sum = 0;
    for (let j = 2; j < 15; j += 5) for (let i = 2; i < 15; i += 5) {
      const x0 = Math.round((66 + col * 15 + i) * width / 2560);
      const y0 = Math.round((y - 60 + row * 15 + j) * height / 1440);
      const offset = (y0 * width + x0) * 4;
      sum += pixels[offset] + 6 * pixels[offset + 1] + 3 * pixels[offset + 2];
    }
    cells.push(sum);
  }
  const image = normalized(cells);
  const scores = samples.map(([name, values]) => ({
    name, score: values.reduce((total, value, i) => total + value * image[i], 0),
  })).sort((a, b) => b.score - a.score);
  return scores[0].score > .8 && scores[0].score - scores[1].score > .12 ? scores[0].name : '';
}

function characterFields({ lines, width, height }) {
  // SunMapOcr 的裁框结果仍然使用原图坐标。展开说明高度固定，哪怕列表滚动后高亮消失，
  // 也只读「目标」上方对应的那一行，绝不能借用相邻同名任务的倒计时。
  const parts = [];
  for (const line of lines || []) {
    if (!line?.text || !Number.isFinite(line.confidence) || line.confidence < .72 || line.box?.length !== 4) continue;
    const x = line.box.reduce((n, p) => n + p[0], 0) * 640 / width;
    const y = line.box.reduce((n, p) => n + p[1], 0) * 360 / height;
    parts.push({ x, y, text: compact(line.text), line });
  }
  if (!parts.some(p => p.y < 115 && p.x > 420 && p.x < 645 && p.text === '行动任务')) return null;
  return parts;
}

function operationRow(parts, rowY) {
  const field = (left, right, dy) => {
    const matches = parts.filter(p => p.x >= left && p.x < right && Math.abs(p.y - rowY - dy) < 17);
    return matches.length === 1 ? matches[0].text : '';
  };
  const title = field(340, 840, 0), location = field(945, 1225, 0);
  const badge = field(1230, 1410, -21), clock = field(1230, 1410, 23);
  return { title, location, badge, clock };
}

function parseCharacterOperation(frame, parts = characterFields(frame)) {
  if (!parts) return null;
  const { width, height, pixels, takenAt } = frame;
  const heading = parts.find(p => p.x < 240 && p.y > 360 && p.text === '目标');
  if (!heading) return { incomplete:true, reason:'未找到「目标」，请展开行动任务详情' };
  const footer = parts.find(p => p.x < 240 && p.y > heading.y && rewardHeading.test(p.text));
  if (!footer) return { incomplete:true, reason:'未找到「奖励」，请把目标和奖励标题截在同一张图中' };
  const rowY = heading.y - 352;
  const { title, location, badge, clock } = operationRow(parts, rowY);
  if (!title || !badge || !clock) {
    const missing = [!title && '任务名', !badge && '接取状态', !clock && '倒计时'].filter(Boolean);
    return { incomplete:true, reason:'未读到选中行的' + missing.join('、') };
  }
  const body = parts.filter(p => p.y > heading.y + 14 && p.y < footer.y - 14 && p.x > 240);
  const objective = objectiveLines(body.map(p => p.line)).map(r => r.text);
  return parseOperation({ title, badge: location + badge, clock, objective, takenAt, section: '行动任务',
    trader: rowTrader({ width, height, pixels }, rowY) });
}

// 一张角色页可同时看到已展开详情和多条只显示倒计时的任务。行高随展开位置变化，
// 从各自的时钟反推头像中心，绝不借相邻任务的状态、头像或倒计时。
function parseOperationPage(frame) {
  const parts = characterFields(frame);
  const selected = parseCharacterOperation(frame, parts);
  const rows = [];
  const selectedY = parts?.find(p => p.x < 240 && p.y > 360 && p.text === '目标')?.y - 352;
  if (selected?.expiresAt) rows.push(selected);
  for (const clock of parts || []) {
    if (clock.x < 1230 || clock.x >= 1410 || clock.y < 220 || !remainingSeconds(clock.text)) continue;
    const y = clock.y - 23;
    if (selected?.expiresAt && Math.abs(selectedY - y) < 18) continue;
    const row = operationRow(parts, y);
    if (!familiarTitles.test(row.title) || !row.location || !/^(进行中|已接受)[!！]*$/.test(row.badge)) continue;
    const value = parseOperation({ ...row, badge:row.location + row.badge, trader:rowTrader(frame, y),
      takenAt:frame.takenAt, allowSummary:true });
    if (value?.summaryOnly) rows.push(value);
  }
  // 同一页若出现完全同名同商人同地点的两行，空卡无法可靠识别补拍归属。
  const unique = rows.filter(r => !r.summaryOnly || !rows.some(q => r !== q && r.title === q.title &&
    r.trader === q.trader && r.location === q.location && Math.abs(r.expiresAt - q.expiresAt) < 120000));
  if (rows.length !== unique.length) unique.push({ incomplete:true, reason:'有多条相同行动任务，请分别展开后截图' });
  return unique.length ? unique : [selected || { incomplete:true }];
}

module.exports = { remainingSeconds, readObjective, parseOperation, recognizeOperation, parseOperationPage,
  operationTabSelected, confirmOperationTab, operationListBox, parseCharacterOperation, selectedTrader };
