'use strict';

// Keep the capture and file OCR paths on the same ROI. Coordinates are in
// physical pixels. The wide right margin leaves room for long localized names.
const { getRaidExtractBox } = require('./ocr-frame');

const TITLE = /^(?:(?:找到|寻找|查看|前往|定位)?撤离点(?:列表)?|(?:find\s+the\s+|find\s+|available\s+)?(?:extraction|exfil)\s+(?:points?|zones?))\s*[:：]?$/i;
const SLOT = /^(?:exfil|exit|撤离点?|退出)\s*#?\s*(?:[0-9ODΩ]\d|\d(?=\D|$))\s*[:：.\-]?\s*/i;
const TRANSIT = /^(?:(?:转移点?|转场点?)\s*#?\s*[DO]?\d+|transit\b)/i;
const TIMER = /\s*(?:[\d?]{1,2}:)?[\d?]{1,2}:[\d?]{2}$/;
const HUD_BY_EXTRACT = require('../data/raid-extract-hud.json');
const LABELS = [
  ['unavailable', /(?:不可用|不可撤离|不能撤离|未开放|已关闭|已撤离|未激活|unavailable|closed|inactive)$/i],
  ['conditional', /(?:[?？]{2,}|[?]{1,2}:[?]{2}:[?]{2}|条件未满足|需要条件|有条件|conditional|requirements?)$/i],
  ['available', /(?:可通行|可撤离|已开放|已激活|available|open|active)$/i],
];
const NAME_ANNOTATION = /\s*[（(](?:合作(?:撤离点?)?|联合撤离点?|信号弹|载具(?:撤离点?)?|车辆撤离点?|交互撤离点?)[）)]\s*$/;
const trimSeparators = text => text.trim().replace(/[\s:：|\[\]【】]+$/g, '');
const nameKey = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s()‐‑–—·-]+/g, '');
const equivalents = [
  ['老加油站', '旧加油站'], ['宿舍载具撤离点', '宿舍车辆撤离点', '宿舍区载具撤离点', '宿舍黑车'],
  ['铁路通道', '铁路通道撤离点', '铁路通道信号弹撤离点'], ['十字路口', '十字路口撤离点'],
  ['走私者的船', '走私者小船', '走私者的船只'], ['拖车停车场', '拖车公园'],
  ['UN路障', '联合国路障'], ['北部UN路障', '北部联合国路障'], ['RUAF路障', '俄军路障'],
  ['围栏破洞', '围栏缺口'], ['下水道检修孔', '下水道井盖'], ['地堡密闭门', '地堡密封门'],
  ['码头的船', '码头小船'], ['警方封锁线', '警察封锁线'], ['办公室窗户', '办公室窗口'],
  ['Klimov大街', '克里莫夫大街', '克里莫夫街'], ['Mira大道', '米拉大道'],
  ['Primorsky大道出租车载具撤离点', 'Primorsky大道载具撤离点'],
  ['UN展览馆检查站', '展览馆检查站'],
  ['污水河', 'Sewer River'], // 街区 Scav 列表会混用英文。不要映射到另一处「下水道」（Sewer）。
];

// Generate aliases only from destinations present on this map. Keep numeric bunker codes exact.
function hudAliases(value) {
  value = value.normalize('NFKC').replace(/\s+/g, '');
  const bare = value.replace(NAME_ANNOTATION, '').trim();
  const aliases = new Set([value, bare]);
  for (const group of equivalents) if (group.includes(bare)) for (const alias of group) aliases.add(alias);
  if (/载具撤离点$/.test(bare)) aliases.add(bare.replace(/载具撤离点$/, '车辆撤离点'));
  const code = /\((ZB-\d+)\)$/i.exec(value);
  if (code) aliases.add(code[1]);
  if (/^EMERCOM\s*检查站$/i.test(bare)) aliases.add('Emercom 检查点');
  if (bare === '医疗区电梯') aliases.add('医疗电梯');
  if (bare === '库房密闭门') aliases.add('仓库密闭门');
  if (bare.startsWith('走私者地堡')) aliases.add(bare.replace('走私者地堡', '走私者的地堡'));
  if (bare === '通往军事基地的载具撤离点') aliases.add('通往军事基地的路');
  if (/载具撤离点$/.test(bare)) aliases.add(bare.replace(/载具撤离点$/, ''));
  const road = /^(?:(?:通往|前往)(.+?)的路|(.+?)之路)$/.exec(bare);
  if (road) {
    const target = road[1] || road[2];
    for (const v of [`通往${target}的路`, `前往${target}的路`, `${target}之路`]) aliases.add(v);
  }
  return aliases;
}

function nameIndex(extracts, faction) {
  const names = new Map();
  for (const extract of extracts) {
    if (typeof extract?.id !== 'string' || !extract.id) continue;
    const aliases = Array.isArray(extract.aliases) ? extract.aliases : [];
    const hud = Object.hasOwn(HUD_BY_EXTRACT, extract.id) ? HUD_BY_EXTRACT[extract.id] : null;
    for (const value of [extract.name, extract.nameEn, extract.enName, ...aliases, ...(hud?.aliases || [])]) {
      if (typeof value !== 'string') continue;
      for (const alias of hudAliases(value)) {
        const key = nameKey(alias);
        if (!key) continue;
        if (!names.has(key)) names.set(key, new Map());
        names.get(key).set(extract.id, { extract, hud });
      }
    }
  }
  const side = String(faction || '').toLowerCase();
  return new Map([...names].map(([key, values]) => {
    const matches = [...values.values()];
    if (matches.length === 1) return [key, matches[0].extract];
    const preferred = matches.filter(({ extract, hud }) => side === 'pmc' || side === 'scav'
      ? extract.faction === side : hud?.preferWhenFactionUnknown);
    // Some maps have two IDs for the same localized name. Do not resolve arbitrary collisions.
    if (!preferred.length && !['pmc', 'scav'].includes(side) && matches.length === 2 &&
        matches.some(m => m.extract.faction === 'scav') && matches[0].extract.name === matches[1].extract.name) {
      preferred.push(...matches.filter(m => m.extract.faction === 'pmc'));
    }
    return [key, preferred.length === 1 ? preferred[0].extract : null];
  }));
}

function lineBox(line, roi) {
  if (!Array.isArray(line?.box) || line.box.length !== 4 || !line.box.every(p => (
    Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
  ))) return null;
  const xs = line.box.map(p => p[0]);
  const ys = line.box.map(p => p[1]);
  const roiRight = roi.x + roi.w, roiBottom = roi.y + roi.h;
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  // Rescaling OCR boxes can put a rounded corner just outside the captured region.
  const tolerance = 2;
  if (minX < roi.x - tolerance || maxX > roiRight + tolerance || minY < roi.y - tolerance || maxY > roiBottom + tolerance) return null;
  const left = Math.max(roi.x, Math.floor(minX)), right = Math.min(roiRight, Math.ceil(maxX));
  const top = Math.max(roi.y, Math.floor(minY)), bottom = Math.min(roiBottom, Math.ceil(maxY));
  if (right - left < 3 || bottom - top < 4) return null;
  return { left, right, top, bottom, cy: (top + bottom) / 2 };
}

// Only anchored HUD rows can lose one Han character or contain a lookalike.
// Multiple candidates, changed digits and ambiguous exact aliases stay unresolved.
function nearName(text, names) {
  const key = nameKey(text.replace(NAME_ANNOTATION, ''));
  if (names.has(key) || key.length < 3 || !/^[\p{Script=Han}]+$/u.test(key)) return null;
  const same = (a, b) => ['往住任', '关美', '路略', '站战', '桥侨', '撤澈', '门们', '离高', '通道', '隧遂', '私和', '塔搭', '岸崖', '车东', '林休'].some(group => group.includes(a) && group.includes(b));
  const found = new Set();
  for (const [candidate, extract] of names) {
    if (candidate.length < key.length || candidate.length > key.length + 1 || !/^[\p{Script=Han}]+$/u.test(candidate)) continue;
    let i = 0;
    while (i < key.length && key[i] === candidate[i]) i++;
    if (candidate.length === key.length && key.length < 7 && !same(candidate[i], key[i])) continue;
    if (candidate.slice(i + 1) === key.slice(i + (candidate.length === key.length ? 1 : 0))) found.add(extract);
  }
  return found.size === 1 ? [...found][0] : null;
}

function matchName(text, names, fuzzy = false) {
  text = text.normalize('NFKC').trim().replace(SLOT, '').replace(/\s*:\s*/g, ':').replace(/\s*([()])\s*/g, '$1');
  const timer = TIMER.exec(text);
  if (timer) {
    const hit = matchName(trimSeparators(text.slice(0, timer.index)), names, fuzzy);
    if (hit && timer[0].includes('?') && !hit.status) hit.status = 'conditional';
    return hit;
  }
  const lookup = value => names.get(nameKey(value)) || names.get(nameKey(value.replace(NAME_ANNOTATION, ''))) || (fuzzy && nearName(value, names));
  const exact = lookup(text);
  if (exact) return { extract: exact };
  for (const [status, pattern] of LABELS) {
    const suffix = pattern.exec(text);
    if (!suffix) continue;
    const before = text.slice(0, suffix.index);
    // Latin labels need a separator. Require an exact Chinese name on the left.
    if (/^[a-z]/i.test(suffix[0]) && !/[\s:：|]$/.test(before)) continue;
    const extract = lookup(trimSeparators(before));
    if (extract) return { extract, status };
  }
  return null;
}

// Transit destinations have their own namespace. A matching place name must never
// make an exit available, even when the prefix and name arrive as separate boxes.
function recognizeTransits(lines, transits = []) {
  const aliases = transits.map(t => {
    const target = (t.description || '').replace(/^(?:前往|通往)/, '').replace(/[?？]$/, '');
    return { ...t, name: t.description, aliases: target ? [target, '通往' + target, '前往' + target] : [] };
  });
  const names = nameIndex(aliases);
  const ids = new Set();
  for (const prefix of lines.filter(l => TRANSIT.test(l.text))) {
    const rest = prefix.text.replace(TRANSIT, '').replace(/^\s*[:：]?\s*/, '');
    const text = rest || lines.find(l => l.left >= prefix.right - (prefix.bottom - prefix.top) * .8 && nearbyRow(l, prefix) && !TRANSIT.test(l.text))?.text;
    if (!text) continue;
    const hit = matchName(text.replace(/^\d(?=前往|通往)/, '').replace(/[?？]$/, ''), names, true);
    if (hit) ids.add(hit.extract.id);
  }
  return [...ids];
}

function colorStatus(box, pixels, width, allowDimText = false) {
  const colors = { available: 0, conditional: 0, unavailable: 0, neutral: 0 };
  let gray = 0, dark = 0;
  for (let y = box.top; y < box.bottom; y++) {
    for (let x = box.left, p = (y * width + x) * 4; x < box.right; x++, p += 4) {
      const b = pixels[p], g = pixels[p + 1], r = pixels[p + 2];
      if (g >= 125 && g - r >= 33 && g - b >= 33) colors.available++;
      else if (r >= 145 && g >= 105 && Math.abs(r - g) <= 80 && Math.min(r, g) - b >= 40) colors.conditional++;
      else if (r >= 135 && r - g >= 44 && r - b >= 44) colors.unavailable++;
      else if (Math.min(r, g, b) >= 170 && Math.max(r, g, b) - Math.min(r, g, b) <= 24) colors.neutral++;
      else if (allowDimText) {
        const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
        if (hi < 80) dark++;
        // 立交桥淡入时铁路整行最高只有 129，街区拆行的出口名也比编号暗。
        else if (lo >= 105 && hi - lo <= 24) gray++;
      }
    }
  }
  const total = Object.values(colors).reduce((sum, n) => sum + n, 0);
  const area = (box.right - box.left) * (box.bottom - box.top);
  // 立交桥暗背景下，EMERCOM 和安全屋的亮白笔画只占行框 2.5%～3.2%。
  // 仅对标题、编号、精确点名都齐全的高置信白字降低门槛，不放宽彩色状态判定。
  // 列表淡入时整行可能没有一个亮白像素。只认深底上稀疏的灰白笔画，遇到彩色状态保持原判定。
  const strokes = gray + colors.neutral;
  if (allowDimText && total === colors.neutral && dark > area * 0.55 &&
      strokes >= Math.max(8, area * 0.035) && strokes <= area * 0.20) return 'neutral';
  const dim = allowDimText && colors.neutral >= total * 0.9;
  if (total < Math.max(8, area * (dim ? 0.02 : 0.035)) || total > area * 0.72) return null;
  return Object.keys(colors).find(color => colors[color] >= total * 0.72) || null;
}

// 中心区进场时列表还在淡入，Nakatani 一行最亮只有 86。暗红关闭字不能当作灰白字。
function fadingWhiteRow(box, pixels, width) {
  let black = 0, strokes = 0;
  for (let y = box.top; y < box.bottom; y++) {
    for (let x = box.left, i = (y * width + x) * 4; x < box.right; x++, i += 4) {
      const hi = Math.max(pixels[i], pixels[i+1], pixels[i+2]);
      const lo = Math.min(pixels[i], pixels[i+1], pixels[i+2]);
      if (hi >= 55 && hi - lo > 15) return false;
      if (hi < 40) black++;
      if (lo >= 70 && hi - lo <= 12) strokes++;
    }
  }
  const area = (box.right - box.left) * (box.bottom - box.top);
  return black >= area * .65 && strokes >= area * .04 && strokes <= area * .20;
}

function nearbyRow(a, b) {
  return Math.abs(a.cy - b.cy) <= 0.50 * Math.max(a.bottom - a.top, b.bottom - b.top);
}

/**
 * Full screenshot: OCR receives the top-right ROI and returns full-image boxes.
 * Already cropped screenshot: pass origin {x,y}. OCR receives the entire crop,
 * and both its boxes and BGRA pixels use crop-local coordinates.
 * [] means there was no trustworthy result. The caller keeps the last good list.
 */
async function recognizeRaidExtracts({ width, height, origin, pixels, extracts, faction, ocrBox, transits, onTransits } = {}) {
  const fullRoi = getRaidExtractBox(width, height);
  if (!fullRoi || !Array.isArray(extracts) || typeof ocrBox !== 'function') return [];
  if (origin != null && (!Number.isFinite(origin.x) || !Number.isFinite(origin.y))) return [];
  const roi = origin ? { x: 0, y: 0, w: width, h: height } : fullRoi;
  const names = nameIndex(extracts, faction);
  if (!names.size) return [];
  const hasPixels = ArrayBuffer.isView(pixels) && pixels.length === width * height * 4;
  const result = await ocrBox(roi);
  if (!Array.isArray(result?.lines)) return [];
  const lines = [];
  for (const line of result.lines.slice(0, 128)) {
    const box = lineBox(line, roi);
    if (!box || !Number.isFinite(line.confidence) || line.confidence < 0.78 || typeof line.text !== 'string') continue;
    const text = line.text.normalize('NFKC').trim();
    if (text.length > 140 || !text) continue;
    lines.push({ ...box, text, confidence: line.confidence });
  }
  const titles = lines.filter(line => TITLE.test(line.text));
  const transitRows = lines.filter(line => TRANSIT.test(line.text));
  if (transitRows.length) onTransits?.(recognizeTransits(lines, transits));
  const transitTop = Math.min(Infinity, ...transitRows.map(line => line.cy - (line.bottom - line.top) / 2));
  const slots = lines.filter(line => SLOT.test(line.text) && !line.text.replace(SLOT, '').trim());
  const matches = [];
  for (const line of lines) {
    // The transit section is separate; its split name can also be a valid extract name.
    if (line.cy >= transitTop || TRANSIT.test(line.text)) continue;
    const prefix = slots.find(prefix => (
      nearbyRow(prefix, line) && prefix.right - line.left <= (line.bottom - line.top) * .7
        && line.left - prefix.right <= roi.w * 0.24
    ));
    const slot = SLOT.test(line.text) || !!prefix;
    const text = trimSeparators(line.text.replace(SLOT, ''));
    // A separately detected prefix can overlap the name and leave its last
    // digit at the start of the name crop.
    const match = matchName(text, names, slot && line.confidence >= 0.86) || (prefix && matchName(text.replace(/^\d\s*(?=\p{Script=Han}|ZB-)/u, ''), names));
    if (!match) continue;
    const heading = titles.some(title => title.cy < line.cy && line.cy - title.cy <= roi.h * 0.93);
    const statusColumns = lines.flatMap(other => {
      if (other.left < line.right || !nearbyRow(line, other)) return [];
      const label = LABELS.find(([, pattern]) => other.text.match(pattern)?.[0] === other.text);
      if (!label) return [];
      // The right-aligned timer can be over half the crop width from a short name.
      if (other.left - line.right > roi.w * 0.28 && !((slot || heading) && other.left >= roi.x + roi.w * 0.7)) return [];
      return [{ left: other.left, status: label[0] }];
    });
    statusColumns.sort((a, b) => a.left - b.left);
    const explicit = match.status || statusColumns[0]?.status;
    const exactSlot = slot && line.confidence >= 0.90 && matchName(text, names)?.extract === match.extract;
    const allowDimText = heading && exactSlot && (!prefix || prefix.confidence >= 0.90);
    const color = !explicit && hasPixels
      ? colorStatus(line, pixels, width, allowDimText) || (prefix && colorStatus(prefix, pixels, width))
      : null;
    const extract = match.extract;
    const annotated = NAME_ANNOTATION.test(extract.name || '');
    const conditional = extract.conditions || extract.condition || extract.transferItem || extract.switches?.length || annotated;
    const knownRequirement = (slot || heading) && annotated;
    const status = explicit || (color === 'neutral' ? (conditional ? 'conditional' : 'available') : color)
      || (knownRequirement ? 'conditional' : null);
    matches.push({ ...line, id: extract.id, status, conditional, exactSlot, slotLeft: prefix?.left ?? line.left, numbered: slot, anchored: slot || heading });
  }
  // 必须另有两个对齐的精确出口。标题被遮时只接受常规灰字，极暗的淡入帧还要有标题。
  if (hasPixels) {
    const anchors = matches.filter(m => m.exactSlot);
    for (const m of anchors) {
      if (m.status) continue;
      if (titles.length && (!m.exactSlot || m.confidence < .94 || !titles.some(t => t.cy < m.cy))) continue;
      const others = anchors.filter(a => a.id !== m.id && !nearbyRow(a, m) &&
        Math.abs(a.slotLeft - m.slotLeft) <= roi.w * .035 && Math.abs(a.cy - m.cy) <= roi.h * .30);
      if (!others.some(a => others.some(b => a.id !== b.id && !nearbyRow(a, b)))) continue;
      if (titles.length ? fadingWhiteRow(m, pixels, width) : colorStatus(m, pixels, width, true) === 'neutral') {
        m.status = m.conditional ? 'conditional' : 'available';
      }
    }
  }
  // Clouds can fill the entire glyph box with white. Require a numbered row,
  // two independently colored rows and bright pixels before accepting white-on-white.
  if (hasPixels && titles.length && matches.filter(m => m.status && m.numbered).length >= 2) {
    for (const m of matches) {
      if (m.status || !m.numbered || m.confidence < 0.92) continue;
      let white = 0, shadow = 0;
      for (let y = m.top; y < m.bottom; y++) for (let x = m.left; x < m.right; x++) {
        const i = (y * width + x) * 4;
        if (Math.min(pixels[i], pixels[i+1], pixels[i+2]) >= 175) white++;
        if (Math.max(pixels[i], pixels[i+1], pixels[i+2]) < 150) shadow++;
      }
      const area = (m.bottom - m.top) * (m.right - m.left);
      if (white > area * .70 && shadow > area * .015) m.status = m.conditional ? 'conditional' : 'available';
    }
  }
  const statusById = new Map();
  for (const match of matches) {
    if (!match.status) continue;
    const consistentList = match.confidence >= 0.89 && matches.some(other => (
      other.id !== match.id && other.confidence >= 0.89 && other.status && !nearbyRow(match, other)
      && Math.abs(match.cy - other.cy) <= roi.h * 0.28 && Math.abs(match.right - other.right) <= roi.w * 0.24
    ));
    if (!match.anchored && !consistentList) continue;
    if (!statusById.has(match.id)) statusById.set(match.id, match.status);
    else if (statusById.get(match.id) !== match.status) statusById.set(match.id, null);
  }
  return [...statusById].flatMap(([id, status]) => status ? [{ id, status }] : []);
}

module.exports = { getRaidExtractBox, recognizeRaidExtracts, nameIndex, matchName, recognizeTransits };
