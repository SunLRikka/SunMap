import { factionKind, preferredExits } from './extract-merge.js';
import { EXACT_ROUTE_LIMIT, isRoutePoint } from './route-planner-contract.js';
import { floorPassage } from './route-entrance.js';

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const locationKey = ({ x, z, y, floor }) => JSON.stringify([
  x, z, Number.isFinite(y) ? y : null, Number.isFinite(y) ? null : floor ?? null,
]);

function uniquePoints(points, seen = new Set()) {
  return points.filter(point => {
    if (!isRoutePoint(point) || point.entrancePoint?.locked) return false;
    const key = typeof point.spawnKey === 'string' && point.spawnKey ? `spawn:${point.spawnKey}` : locationKey(point);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Callers intersect known local and peer extract IDs before passing candidates.
// A supplied status is authoritative, while old static planner callers may omit it.
export function extractForFaction(point, faction) {
  if (!isRoutePoint(point) || point.available === false) return false;
  if (point.status != null && !['available', 'conditional'].includes(point.status)) return false;
  const kind = point.group == null ? factionKind(point) : point.group;
  return kind === faction || kind === 'shared'
    || kind === `extract_${faction}` || kind === 'extract_shared';
}

export function quickObjective(points, player, floor) {
  const stops = points.filter(p => p.taskId && p.objectiveId && !p.exitKey);
  if (!isRoutePoint(player)) return stops[0];
  const level = floor(player);
  const same = level == null ? [] : stops.filter(p => floor(p) === level);
  return closestPoint(player, same.length ? same : stops).point;
}

// F8 是盲操作。手选的顺路起点、路线的下一站都不能用作玩家所在位置。
export function completionBlocker(point, player, floor) {
  if (!isRoutePoint(player)) return '请先截图定位，再完成附近目标';
  if (!isRoutePoint(point)) return '目标位置不明，请在详情中确认';
  const meters = distance(player, point);
  if (meters > 30) return '距目标 ' + Math.round(meters) + ' 米，靠近至 30 米内再完成';
  const here = floor(player), there = floor(point);
  if ((here != null && there != null && here !== there) ||
      (Number.isFinite(player.y) && Number.isFinite(point.y) && Math.abs(player.y - point.y) > 5))
    return '目标与定位高度不符，请确认所在楼层';
  return '';
}

function closestPoint(from, points) {
  let point = null, cost = Infinity;
  for (const candidate of points) {
    const value = distance(from, candidate);
    if (!point || value < cost) {
      point = candidate;
      cost = value;
    }
  }
  return { point, cost: point ? cost : 0 };
}

// Subsets contain only task points. Adding the terminal cost at the end allows
// the same DP to optimize an open path, a fixed end, or the nearest extract.
function heldKarp(distances, startCosts, terminalCosts) {
  const n = startCosts.length;
  const full = (1 << n) - 1;
  const costs = new Float64Array((full + 1) * n).fill(Infinity);
  const previous = new Int8Array(costs.length).fill(-2);
  for (let last = 0; last < n; last++) {
    const cell = (1 << last) * n + last;
    costs[cell] = startCosts[last];
    previous[cell] = -1;
  }
  for (let mask = 1; mask < full; mask++) {
    for (let last = 0; last < n; last++) {
      const cell = mask * n + last;
      if (previous[cell] === -2) continue;
      for (let next = 0; next < n; next++) {
        const bit = 1 << next;
        if (mask & bit) continue;
        const dest = (mask | bit) * n + next;
        const cost = costs[cell] + distances[last][next];
        if (previous[dest] !== -2 && cost >= costs[dest]) continue;
        costs[dest] = cost;
        previous[dest] = last;
      }
    }
  }
  let last = 0;
  for (let i = 1; i < n; i++) {
    if (costs[full * n + i] + terminalCosts[i] < costs[full * n + last] + terminalCosts[last]) last = i;
  }
  const order = [];
  for (let mask = full; last >= 0;) {
    order.push(last);
    const prev = previous[mask * n + last];
    mask ^= 1 << last;
    last = prev;
  }
  return order.reverse();
}

function nearestNeighbor2Opt(distances, startCosts, terminalCosts) {
  const n = startCosts.length;
  const visited = new Uint8Array(n);
  const order = [];
  for (let step = 0; step < n; step++) {
    const costs = step === 0 ? startCosts : distances[order[step - 1]];
    let next = -1;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && (next < 0 || costs[i] < costs[next])) next = i;
    }
    order.push(next);
    visited[next] = 1;
  }

  // A reversal keeps the internal lengths unchanged. The last boundary may
  // instead be a fixed endpoint or a different nearest extract after reversal.
  // Bound the scans to keep large selections responsive in the renderer.
  for (let pass = 0; pass < Math.min(n, 32); pass++) {
    let bestGain = 1e-9, bestLeft = -1, bestRight = -1;
    for (let left = 0; left < n - 1; left++) {
      const before = left === 0 ? startCosts : distances[order[left - 1]];
      const first = order[left];
      for (let right = left + 1; right < n; right++) {
        const after = right === n - 1 ? terminalCosts : distances[order[right + 1]];
        const last = order[right];
        const gain = before[first] + after[last] - before[last] - after[first];
        if (gain > bestGain) {
          bestGain = gain;
          bestLeft = left;
          bestRight = right;
        }
      }
    }
    if (bestLeft < 0) break;
    for (let i = bestLeft, j = bestRight; i < j; i++, j--) {
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

/**
 * Route points carry world x/z (required), y, floor, id and label. The first
 * point at identical coordinates and height (or floor if height is unknown)
 * wins. Source order also breaks distance ties consistently.
 *
 * An omitted end selects the closest eligible extract from the final stop.
 * null makes an open route. A point fixes an arbitrary endpoint.
 * Legs report planar metres and signed height change, or null without both heights.
 */
export function planRoute({ start, first, tasks = [], extracts = [], faction = 'pmc', end, exitOnly = false, extractPreferences, mapId } = {}) {
  if (!isRoutePoint(start)) return null;
  const fixed = isRoutePoint(end) ? end : null;
  const seen = new Set([locationKey(start)]);
  // 搜钥匙或拿到钥匙后的门锁必须先到，其余路段按该点重新求顺序和撤离终点。
  const origin = !exitOnly && isRoutePoint(first) ? first : start;
  if (origin !== start) seen.add(locationKey(origin));
  if (fixed) seen.add(locationKey(fixed));
  const stops = uniquePoints(!exitOnly && Array.isArray(tasks) ? tasks : [], seen);
  const side = String(faction).toLowerCase() === 'scav' ? 'scav' : 'pmc';
  const exits = (end === undefined || (exitOnly && end === null)) && Array.isArray(extracts)
    ? uniquePoints(preferredExits(extracts.filter(point => extractForFaction(point, side)), extractPreferences)) : [];
  const terminalFrom = from => fixed ? { point: fixed, cost: distance(from, fixed) } : closestPoint(from, exits);
  const exact = stops.length <= EXACT_ROUTE_LIMIT;
  let ordered = [], lastExit;
  if (stops.length) {
    const terminals = stops.map(terminalFrom);
    const terminalCosts = terminals.map(({ cost }) => cost);
    const startCosts = stops.map(point => distance(origin, point));
    const distances = stops.map(a => stops.map(b => distance(a, b)));
    const order = (exact ? heldKarp : nearestNeighbor2Opt)(distances, startCosts, terminalCosts);
    ordered = order.map(i => stops[i]);
    lastExit = terminals[order.at(-1)].point;
  } else {
    lastExit = terminalFrom(origin).point;
  }

  if (origin !== start) ordered.unshift(origin);
  const points = [start, ...ordered];
  if (lastExit) {
    if (locationKey(lastExit) !== locationKey(points.at(-1))) points.push(lastExit);
    else if (points.at(-1).spawnKey) points.push(lastExit);
    else if (points.length > 1) points[points.length - 1] = lastExit;
  }
  // 转层只改变本地引导，不增加可完成的任务站，也不改变共享编号。
  const legs = points.slice(1).map((to, i) => {
    const from = points[i];
    const passage = floorPassage(mapId, from, to);
    if (passage) points[i+1] = to = { ...to, passage };
    const heightDelta = Number.isFinite(from.y) && Number.isFinite(to.y) ? to.y - from.y : null;
    return { from, to, distance: distance(from, to), heightDelta };
  });
  return {
    points, tasks: ordered, end: lastExit, legs,
    totalDistance: legs.reduce((total, leg) => total + leg.distance, 0),
    method: exact ? 'exact' : 'heuristic',
  };
}
