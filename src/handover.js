'use strict';

const { detectStashSlots, detectFoundInRaid } = require('./stash-shot-roi');
const { loadStashItemIcon, iconScore } = require('./stash-shot-icons');
const { bestBackpackPrice } = require('./backpack-value');
const { DEFAULT_BACKPACK_VALUE_THRESHOLD } = require('./backpack-value-contract');

// 交付框左上角有方形勾选框。滚动后格线相位会变，空格和跨格物品的内部不能算新候选。
function hasBox({ width, pixels }, x, y, cell) {
  const side = cell * .208;
  const line = (xx, yy, vertical) => {
    let hits = 0;
    for (let i = 1; i < 9; i++) {
      const d = side * i / 10;
      const p = (Math.round(yy + (vertical ? d : 0)) * width + Math.round(xx + (vertical ? 0 : d))) * 4;
      if (pixels[p + 1] >= 84 && Math.abs(pixels[p + 1] - pixels[p + 2]) < 28) hits++;
    }
    return hits >= 6;
  };
  const near = (pos, test) => [-1, 0, 1].some(delta => test(pos + delta));
  const left = x + .024 * cell, top = y + .015 * cell;
  return near(left, xx => line(xx, top, true)) && near(left + side, xx => line(xx, top, true))
    && near(top, yy => line(left, yy, false));
}

function handoverGrid(image) {
  const { width, height, pixels } = image;
  if (height < 600 || width < height || pixels?.length !== width * height * 4) return null;
  // 藏身处返回商人也会写带坐标的文件名。只检查画面中心的上交框、红色关闭键和候选方框。
  const scale = height / 1440;
  const at = (x, y) => 4 * (Math.round(y * scale) * width + Math.round(width / 2 + x * scale));
  let red = 0, black = 0;
  for (let i = 0; i < 12; i++) {
    const a = at(421 + i * 2, 380), b = at(-430 + i * 75, 1003);
    if (pixels[a + 2] - pixels[a] > 25) red++;
    if (pixels[b + 1] < 24) black++;
  }
  if (red < 7 || black < 9) return null;
  const cell = 84 * scale, x = width / 2 - 429 * scale;
  const top = 458 * scale, viewBottom = 978 * scale;
  let y = top;
  const hasFirstRow = () => {
    for (let c = 0; c < 10; c++) if (hasBox(image, x + cell * c, y, cell)) return true;
    return false;
  };
  while (y < top + cell && !hasFirstRow()) y++;
  if (y >= top + cell) return null;
  const region = { kind: 'stash', strictEdges: true, cell, x, y, cols: 10, rows: Math.floor((viewBottom - y) / cell),
    viewTop: top, viewBottom };
  const slots = detectStashSlots(image, region).filter(slot => hasBox(image, slot.x, slot.y, cell));
  return slots.length ? { slots, cell, x, y } : null;
}

const categories = new Set(['barter', 'meds', 'provisions', 'injectors']);
const isHandoverItem = item => item.types?.some(type => categories.has(type));
const yieldTask = () => new Promise(resolve => setImmediate(resolve));

async function matchHandoverIcon(image, slot, cell, items, signal) {
  let best = 0, second = 0, item = null, started = performance.now();
  // 物品被选中时，游戏有时会把图标向右下偏移几像素。分两次查找，避免放宽分数误认相似物。
  for (const [dx, dy] of [[0, 0], [4, 6], [1, 4]]) {
    const box = { ...slot, x: slot.x + dx * cell / 84, y: slot.y + dy * cell / 84 };
    for (const candidate of items) {
      if (performance.now() - started > 8) {
        await yieldTask();
        signal?.throwIfAborted();
        started = performance.now();
      }
      const score = iconScore(image, box, loadStashItemIcon(candidate));
      if (score > best) {
        if (candidate !== item) second = best;
        best = score;
        item = candidate;
      } else if (candidate !== item) second = Math.max(score, second);
    }
    if (best >= .68 && best - second >= .10) return item;
  }
  return best >= .61 && best - second >= .12 ? item : null;
}

async function recognizeHandover(image, grid, items, signal) {
  const { x, y, slots, cell } = grid;
  const candidates = Array.from(items).filter(isHandoverItem);
  const rows = [], known = new Map();
  for (const slot of slots) {
    signal?.throwIfAborted();
    const { rows: h, cols: w } = slot;
    // 同一批常有整排相同物品，按图案采样复用匹配。右下角的战局中获取标记仍逐件复核。
    const pattern = [w, h];
    for (let v = 2; v < 8; v++) for (let u = 1; u < 8; u++) {
      const p = (Math.round(slot.y + v * slot.h / 9) * image.width + Math.round(slot.x + u * slot.w / 9)) * 4;
      pattern.push(image.pixels[p] | image.pixels[p + 1] << 8 | image.pixels[p + 2] << 16);
    }
    const key = pattern.join(',');
    if (!known.has(key)) known.set(key, await matchHandoverIcon(image, slot, cell, candidates.filter(i =>
      (i.w === w && i.h === h) || (i.h === w && i.w === h)), signal));
    // 亮色图案会盖住金色勾的局部明暗，复用仓库里额外比对环形边缘的判定。
    rows.push({ item: known.get(key), fir: detectFoundInRaid(image, slot, cell, true),
      row: 1 + Math.round((slot.y - y) / cell), col: 1 + Math.round((slot.x - x) / cell) });
    await yieldTask();
  }
  return rows;
}

function adviseHandover(occurrences, { mode, pricing, getNeeds, threshold = DEFAULT_BACKPACK_VALUE_THRESHOLD }) {
  const needs = new Map();
  const rows = occurrences.map(({ item, fir, row, col }) => {
    const entry = { row, col, fir, itemId: item?.id, name: item?.short || item?.name || '未认出物品' };
    if (!item) return { ...entry, advice: 'review', reason: '图标不明确' };
    const { unitPrice, priceComplete, priceSource } = bestBackpackPrice(item, mode, pricing);
    if (!needs.has(item.id)) needs.set(item.id, getNeeds(item.id, mode));
    const demand = needs.get(item.id);
    const priced = { ...entry, price: unitPrice, priceSource };
    if (!priceComplete || !unitPrice || !Array.isArray(demand?.rows) || demand.inventoryUnavailable) {
      return { ...priced, advice: 'review', reason: !priceComplete || !unitPrice ? '价格不完整' : '需求未确认' };
    }
    if (item.types?.includes('ammo')) return { ...priced, advice: 'review', reason: '请核对堆叠数量' };
    // “微型客车”等任选任务把整组工具同时列为候选，把整组都锁定会连当前上交都无法比较。
    const pool = demand.rows.find(r => r.category === 'pool' && r.poolRemaining > 0 && (fir || !r.fir));
    const specific = demand.rows.find(r => r.category !== 'pool' && (fir || !r.fir)
      && (r.kind === 'hideout' || r.kind === 'task') && (r.category !== 'key' || !r.doorStatus?.owned));
    // 高价提醒沿用背包高价值物品的单格标准。其余同屏候选再按整件估价比较。
    const high = threshold > 0 && unitPrice >= threshold * 3 * (item.w || 1) * (item.h || 1);
    const reason = demand.customKeep ? '自定义保留' : specific ? (specific.kind === 'hideout' ? '设施' : '任务') + ' · ' + specific.text
      : high ? '单格价达到低价值阈值的 3 倍' : '';
    return { ...priced, pool: pool?.text, advice: reason ? 'keep' : fir || pool ? 'spare' : 'give', reason };
  });
  const alternatives = rows.filter(r => ['give', 'spare'].includes(r.advice));
  const cheapest = Math.min(...alternatives.map(r => r.price));
  for (const row of alternatives) {
    // 商人按件收取，跨格物品比较整件机会成本。只比较这张图里同一个上交框的候选。
    const diff = row.price - cheapest;
    if (diff > 0) {
      row.advice = 'keep';
      row.reason = '比低价候选贵 ₽' + diff.toLocaleString('zh-CN');
    } else row.reason = [row.fir ? '带√，优先交无√同价品' : '本页低价',
      row.pool && ('任选任务 · ' + row.pool)].filter(Boolean).join('　');
  }
  const order = { give: 0, spare: 1, keep: 2, review: 3 };
  return rows.sort((a, b) => order[a.advice] - order[b.advice] || a.price - b.price);
}

module.exports = { handoverGrid, recognizeHandover, adviseHandover, isHandoverItem };
