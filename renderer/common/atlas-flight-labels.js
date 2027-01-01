const preference = 'sunmap:flight-labels';
const radiusKey = 'sunmap:flight-radius';
const defaultRadius = 50;

export function flightRadius(storage = globalThis) {
  try {
    const n = Number(storage.localStorage.getItem(radiusKey));
    return Number.isInteger(n) && n >= 1 && n <= 3500 ? n : defaultRadius;
  } catch { return defaultRadius; }
}

export function saveFlightRadius(radius, storage = globalThis) {
  if (!Number.isInteger(radius) || radius < 1 || radius > 3500) return false;
  try { storage.localStorage.setItem(radiusKey, String(radius)); }
  catch { return false; }
  return true;
}

export function flightLabelsAll(storage = globalThis) {
  try { return storage.localStorage.getItem(preference) === 'all'; }
  catch { return false; }
}

export function saveFlightLabels(all, storage = globalThis) {
  try { storage.localStorage.setItem(preference, all ? 'all' : 'clean'); }
  catch { return false; }
  return true;
}

// 切换楼层或重建图例会产生新的对象。按原始点位识别选中项，按预览后的三维位置计算距离。
export function sameMarker(a, b) {
  return a === b || !!(a && b && a.group === b.group && a.x === b.x && a.z === b.z &&
    a.y === b.y && (a.sourceId ?? a.label) === (b.sourceId ?? b.label));
}

// 图例开关已在地图层筛过。无高度的地名按水平距离计算，与飞行投影使用的眼平高度一致。
export function flightVisible(position, eye, radius = defaultRadius, y = position.y) {
  return Math.hypot(position.x-eye.x, (y ?? eye.y)-eye.y, position.z-eye.z) <= radius;
}
