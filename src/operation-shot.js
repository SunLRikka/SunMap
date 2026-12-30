'use strict';

// 行动任务没有可复用的剧情任务 ID。只把选中行的时限和右侧详情配对，
// 否则同一商人两条「寻物上交」会被当成同一条。
// 常见标题可以省一次 OCR，也兼容分组标题已滚出屏幕的截图。目标不按标题套模板。
const familiarTitles = /^(歼灭|寻物上交|撤离地点|撤离|探索|淘汰|搜寻并移交|消灭)$/;
const compact = raw => String(raw ?? '').normalize('NFKC').replace(/\s+/g, '');

function remainingSeconds(raw) {
  const s = compact(raw);
  const m = s.match(/^(?:([0-6])天)?([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)[>〉›»]?$/);
  if (!m) return null;
  return ((Number(m[1] || 0) * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4]);
}

const rewardHeading = /^(?:(?:任务)?奖励(?:$|[\s:])|(?:经验(?:值)?|EXP|声望)(?:$|[:+]|\s+\+?\d))/i;
function readObjective(text) {
  // OCR 的标题、奖励和图标残片不能变成行动目标。无计数的单次目标不补猜数量。
  const lines = String(text || '').normalize('NFKC').split(/\r?\n/);
  const result = [];
  for (const row of lines) {
    let line = row.trim();
    if (rewardHeading.test(line)) break;
    if (!line || line === '目标') continue;
    line = line.replace(/^[^\p{Script=Han}A-Za-z0-9]*?(?=上交|以幸存|消灭|击杀)/u, '')
      .replace(/[\s“”"‘’]*$/u, '').replace(/[“”"]/gu, '').replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');
    // 选中行的图标偶尔被读成一串单字符。只在正文开头清掉这些残片，
    // 后面的「50」「米」「近战」「头部」等短行都可能是独立的限制条件。
    if (/^(上交|以幸存|消灭|击杀)/.test(line) && result.every(s => s.length === 1)) result.length = 0;
    if (line && !/^[?？□]+$/.test(line)) result.push(line);
  }
  // 同一张图可有多条要求。保留计数行末尾的边界，方便重拍时只比较要求。
  return result.map((line, i) => {
    if (!i) return line;
    return (/(^|\s)\d+\/\d+$/.test(result[i - 1]) ? '\n' : ' ') + line;
  }).join('').replace(/((?:消灭|击杀)[^:\n]*:\s*)[Q〇○]\s*(?=从(?:高于|低于)\s*\d+\s*米)/g, '$1');
}

function parseOperation({ title, badge, clock, objective, trader, takenAt, section }) {
  const label = compact(title);
  if (!label || (!familiarTitles.test(label) && !section?.endsWith('行动任务'))) return null;
  const status = compact(badge);
  if (!/进行中|已接受/.test(status)) return { skip: true };
  const seconds = remainingSeconds(clock);
  const goal = readObjective(objective);
  if (!seconds || !/[\p{Script=Han}A-Za-z]{2}/u.test(compact(goal)) || !(takenAt > 0)) return { incomplete: true };
  const location = status.split(/进行中|已接受/)[0].replace(/[!！:：·]+$/g, '').slice(0, 25);
  return {
    title: label, trader, location, goal, takenAt,
    kind: seconds >= 86400 ? 'weekly' : 'daily',
    expiresAt: takenAt + seconds * 1000,
  };
}

const traders = ['俄商', '医生', '黑商', '滑雪者', '维和者', '机械师', '拉格曼', '猎人', '竞技场裁判'];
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
  let objective = await read(box(787, 805, 1720, 255));
  // 多条限制可能把奖励区推到常规裁框以下。只在扩展后能确认边界时采用第二次结果。
  const hasFooter = raw => String(raw || '').normalize('NFKC').split(/\r?\n/).some(line => rewardHeading.test(line.trim()));
  if (!hasFooter(objective)) {
    const extended = await read(box(787, 805, 1720, 416));
    if (hasFooter(extended)) objective = extended;
  }
  return parseOperation({ title, badge, clock, objective, takenAt, section, trader: selectedTrader(pixels, width, height) });
}

module.exports = { remainingSeconds, readObjective, parseOperation, recognizeOperation };
