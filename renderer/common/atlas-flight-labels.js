const preference = 'sunmap:flight-labels';
const spawns = new Set(['wikiKey', 'wikiDoll', 'wikiOther', 'loose', 'atlasContainer']);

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

export function flightVisible(marker, position, eye, selected) {
  if (sameMarker(marker, selected)) return true;
  if (selected && marker.group !== selected.group) return false;
  if (!spawns.has(marker.group) && !marker.group?.startsWith('loot:')) return false;
  if (!Number.isFinite(position.y)) return false;
  return Math.hypot(position.x-eye.x, position.y-eye.y, position.z-eye.z) <= 12;
}
