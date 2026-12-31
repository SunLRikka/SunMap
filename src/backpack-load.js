'use strict';

// SPT 5.0.1 globals.config.Stamina。普通超重起点 26 与步行负重消耗起点 45 不同。
// 用游戏实际显示的最大承重折算，避免把力量及临时增益再加一次。体力恢复受其他状态影响，
// 这里只预警步行负重档位，不声称从单帧检测到了耐力条变化。
const WALK_LIMIT = 45;
const BASE_MAX = 77;
const personal = new Set(['backpack', 'rig', 'pockets']);

function loadAdvice(reading, rows = []) {
  const { kg, maxKg } = reading || {};
  if (!Number.isFinite(kg) || !Number.isFinite(maxKg) || maxKg <= 0 || kg <= 0) return null;
  const limit = maxKg * WALK_LIMIT / BASE_MAX;
  if (kg < limit) return null;
  // 按 0.1 kg 给出退回阈值下方的余量，避免恰好仍落在边界上。
  const excess = (Math.floor((kg - limit) * 10 + 1e-7) + 1) / 10;
  let best = null;
  for (const row of rows) {
    if (!personal.has(row.source) || row.advice !== 'low' || !row.itemId || row.insured ||
        row.needsReview || row.firPending || row.lowNeed || row.requirements?.length ||
        !Number.isFinite(row.perSlot) || !Number.isFinite(row.weightKg) || row.weightKg <= 0 ||
        !Number.isSafeInteger(row.width) || !Number.isSafeInteger(row.height) || row.width <= 0 || row.height <= 0) continue;
    const perCell = row.weightKg / (row.width * row.height);
    if (best && (best.perCell > perCell || (best.perCell === perCell && best.price <= row.perSlot))) continue;
    best = { name: row.name, source: row.source, count: row.count, kg: row.weightKg, price: row.perSlot, perCell };
  }
  return { kg, maxKg, excess, best, severe: kg >= maxKg };
}
function loadReminder(payload) {
  if (payload?.status !== 'inventory' || payload.phase === 'provisional' || !payload.display?.mascotHealth) return null;
  const info = loadAdvice(payload.load, []);
  if (!info) return null;
  const label = (info.severe ? '严重超重' : '走路可能不回耐力') + ' · 减约 ' + info.excess + ' kg';
  return { id:'burden', art:info.severe ? 'overload' : 'burden', label };
}

function loadAnchor(height) {
  const k = height / 1080;
  return { x: 28*k, y: 882*k, w: 158*k, h: 48*k };
}
module.exports = { loadAdvice, loadReminder, loadAnchor };
