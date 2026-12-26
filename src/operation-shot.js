'use strict';

// 行动任务没有可复用的剧情任务 ID。只把选中行的时限和右侧详情配对，
// 否则同一商人两条「寻物上交」会被当成同一条。
const titles = /^(歼灭|寻物上交|撤离地点|撤离|探索|淘汰|搜寻并移交|消灭)$/;
const compact = raw => String(raw ?? '').normalize('NFKC').replace(/\s+/g, '');

function remainingSeconds(raw) {
  const s = compact(raw);
  const m = s.match(/^(?:([0-6])天)?([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)[>〉›»]?$/);
  if (!m) return null;
  return ((Number(m[1] || 0) * 24 + Number(m[2])) * 60 + Number(m[3])) * 60 + Number(m[4]);
}

function readObjective(text) {
  // OCR 的标题、奖励和图标残片不能变成行动目标。无计数的单次目标不补猜数量。
  const lines = String(text || '').normalize('NFKC').split(/\r?\n/);
  const result = [];
  for (const row of lines) {
    let line = row.trim();
    if (/奖励|经验|EXP|声望/i.test(line)) break;
    if (!line || line === '目标' || line.length < 3) continue;
    line = line.replace(/^[^\p{Script=Han}A-Za-z0-9]*?(?=上交|以幸存|消灭|击杀)/u, '')
      .replace(/[\s“”"‘’]*$/u, '').replace(/[“”"]/gu, '').replace(/(\d)\s*\/\s*(\d)/g, '$1/$2');
    if (line) result.push(line);
  }
  return result.join(' ').slice(0, 180);
}

function parseOperation({ title, badge, clock, objective, trader, takenAt }) {
  const label = compact(title);
  if (!titles.test(label)) return null;
  const status = compact(badge);
  if (!/进行中|已接受/.test(status)) return { skip: true };
  const seconds = remainingSeconds(clock);
  const goal = readObjective(objective);
  if (!seconds || !/[\p{Script=Han}A-Za-z]{2}/u.test(goal) || !(takenAt > 0)) return { incomplete: true };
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
  const title = await read(box(815, 312, 540, 74));
  if (!titles.test(compact(title))) return null;
  if (!/进行中|已接受/.test(compact(badge))) return { skip: true };
  const clockBox = box(481, 0, 248, 1);
  const clock = await read({ ...clockBox, y: selected.y, h: selected.h });
  const objective = await read(box(787, 805, 1720, 255));
  return parseOperation({ title, badge, clock, objective, takenAt, trader: selectedTrader(pixels, width, height) });
}

module.exports = { remainingSeconds, readObjective, parseOperation, recognizeOperation };
