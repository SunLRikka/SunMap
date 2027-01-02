import { pointInPolygon } from './point-in-polygon.js';
import { factionKind, preferredExits } from './extract-merge.js';
import { EXACT_ROUTE_LIMIT, isRoutePoint } from './route-planner-contract.js';
import { floorPassage } from './route-entrance.js';

const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const locationKey = ({ x, z, y, floor }) => JSON.stringify([
  x, z, Number.isFinite(y) ? y : null, Number.isFinite(y) ? null : floor ?? null,
]);

const stopKey = point => typeof point.spawnKey === 'string' && point.spawnKey ? 'spawn:' + point.spawnKey : locationKey(point);

function uniquePoints(points, seen = new Set()) {
  return points.filter(point => {
    if (!isRoutePoint(point) || point.entrancePoint?.locked) return false;
    const key = stopKey(point);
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
  const stops = points.filter(p => p.taskId && (p.objectiveId || p.kind === 'story') && !p.exitKey);
  if (!isRoutePoint(player)) return stops[0];
  // 先选能完成的点。若都不可达，解释脚边目标被拦截的原因，避免提示几百米外的同层任务。
  const valid = stops.filter(p => !completionBlocker(p, player, floor));
  const cameras = valid.filter(p => p.camera);
  if (cameras.length) return cameras.every(p => p.objectiveId === cameras[0].objectiveId) ? cameras[0] : null;
  return closestPoint(player, valid.length ? valid : stops).point;
}

// 机位编号优先取已核对的标注。顺路每提交一次就重排，不能从剩余站点反推第几处。
// 「一报还一报」也会提到摄像头，实际藏匿的是金鸡，按物品 ID 区分。
const cameraId = '5b4391a586f7745321235ab2';
const cameraObjective = o => o.type === 'plantItem' &&
  (o.item === cameraId || (o.itemIds?.length === 1 && o.itemIds[0] === cameraId));

export function routeCompletionLabel(task, objective, completed) {
  const name = [...(task.name || '')];
  const short = name.length > 12 ? name.slice(0, 11).join('') + '…' : task.name;
  const goals = task.objectives || [];
  if (goals.length <= 1) return short ? '已完成 · ' + short : '已完成';
  const camera = cameraObjective(objective);
  const plant = objective.type === 'plantItem' || objective.type === 'plantQuestItem';
  // 「收视灵药」的击杀目标不占机位，也不影响安放进度。
  const placements = plant ? goals.filter(o => o.type === objective.type && cameraObjective(o) === camera) : [];
  const group = placements.length > 1 ? placements : goals;
  const number = objective.zones?.find(p => p.camera)?.camera ?? group.findIndex(o => o.id === objective.id) + 1;
  const count = group.filter(o => completed.has(o.id)).length;
  const action = camera && placements.length > 1 ? number + ' 号机位已安放'
    : '第 ' + number + ' 项' + (plant ? '已安放' : '已完成');
  return (short ? short + ' · ' : '') + action + ' ' + count + '/' + group.length;
}

// F8 是盲操作。手选的顺路起点、路线的下一站都不能用作玩家所在位置。
export function completionBlocker(point, player, floor) {
  if (!isRoutePoint(player)) return '请先截图定位，再完成附近目标';
  // 厂房 1、2 号机位平面距离仅 2.3 米。导航偏移或楼层缺失时仍用真实安放点和截图高度。
  const camera = point?.camera;
  if (camera && point.original) point = point.original;
  if (!isRoutePoint(point)) return '目标位置不明，请在详情中确认';
  const meters = distance(player, point);
  const radius = camera ? 3 : 30;
  if (meters > radius) return '距目标 ' + Math.round(meters) + ' 米，靠近至 ' + radius + ' 米内再完成';
  if (camera && (!Number.isFinite(player.y) || !Number.isFinite(point.y) || Math.abs(player.y - point.y) > 1.5))
    return '机位与定位高度不符，请确认所在楼层';
  // 海关宿舍楼梯间的触发区上沿 2.49，截图定位 2.72 已切到二层。
  // 只给手动确认且实际走进多边形的探索区域留 30 厘米误差。
  const zone = !point.peerOnly && !camera && !point.original && point.visitArea;
  const visit = zone?.outline?.length >= 3 && Number.isFinite(player.y) && Number.isFinite(point.y);
  if (visit && Math.abs(player.y - point.y) <= 2 &&
      player.y >= zone.bottom - 0.3 && player.y <= zone.top + 0.3 &&
      pointInPolygon(zone.outline.map(([x, y]) => ({ x, y })), player.x, player.z)) return '';
  const here = floor(player), there = floor(point);
  const mismatch = here != null && there != null && here !== there;
  // 街区「软禁」走廊实测 6.53，目标 5.98。旧图层分界 6.5 恰好穿过触发体。
  // 仅当两个位置互换高度后也互换图层，才可确认分歧来自高度阈值，而非不同建筑。
  if (mismatch && visit && meters <= 10 && !zone.floor && !player.floor &&
      Number.isFinite(zone.bottom) && Number.isFinite(zone.top) && zone.top - zone.bottom <= 2 &&
      zone.bottom <= point.y && point.y <= zone.top && zone.bottom <= player.y && player.y <= zone.top &&
      Math.abs(player.y - point.y) <= 1 &&
      floor({ x:point.x, z:point.z, y:player.y }) === here &&
      floor({ x:player.x, z:player.z, y:point.y }) === there) return '';
  if (mismatch ||
      (Number.isFinite(player.y) && Number.isFinite(point.y) && Math.abs(player.y - point.y) > 5))
    return '目标与定位高度不符，请确认所在楼层';
  return '';
}

// 联机位置可能来自重连快照。只认双方最近的定位，不能用收到心跳的时间代替截图时间。
export function atSharedObjective(point, player, playerAt, peer, floor, now = Date.now()) {
  const pos = peer?.pos;
  const recent = ts => Number.isFinite(ts) && ts > 0 && ts <= now + 5000 && now - ts <= 30000;
  if (!point?.mapId || pos?.map !== point.mapId || (peer.map && peer.map !== point.mapId) ||
      peer.sharing?.position === false || peer.sharing?.tasks === false ||
      !recent(pos.ts) || !recent(playerAt) || !Number.isFinite(pos.y) || !Number.isFinite(player?.y)) return false;
  const target = point.visitArea ? { ...point, visitArea: null } : point;
  return !completionBlocker(target, player, floor) && !completionBlocker(target, pos, floor) &&
    !completionBlocker(player, pos, floor);
}

function exitCost(from, exit) {
  return isRoutePoint(exit.switchStop)
    ? distance(from, exit.switchStop) + distance(exit.switchStop, exit)
    : distance(from, exit);
}

function closestPoint(from, points, costOf = distance) {
  let point = null, cost = Infinity;
  for (const candidate of points) {
    const value = costOf(from, candidate);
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
  // 只有调用者明确固定首站才改变起点。可选的钥匙刷点在正常路线排好后再筛选。
  const origin = !exitOnly && isRoutePoint(first) && !first.entrancePoint?.locked ? first : start;
  // 同坐标可有多个子目标。指定首站只去掉该刷点本身，不能在剩余路线里再走一次。
  if (origin !== start) seen.add(stopKey(origin));
  if (fixed) seen.add(locationKey(fixed));
  const stops = uniquePoints(!exitOnly && Array.isArray(tasks) ? tasks : [], seen);
  const side = String(faction).toLowerCase() === 'scav' ? 'scav' : 'pmc';
  const exits = (end === undefined || (exitOnly && end === null)) && Array.isArray(extracts)
    ? uniquePoints(preferredExits(extracts.filter(point => extractForFaction(point, side)), extractPreferences)) : [];
  const terminalFrom = from => fixed ? { point: fixed, cost: exitCost(from, fixed) } : closestPoint(from, exits, exitCost);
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
  return routeWithStops(start, ordered, lastExit, mapId, exact);
}

export function routeWithStops(start, ordered, lastExit, mapId, exact) {
  const points = [start, ...ordered];
  if (lastExit) {
    // 拉闸是终点前置操作，不参与任务重排，追加钥匙绕路和「仅撤离」也走同一条路径。
    const gate = lastExit.switchStop;
    if (isRoutePoint(gate)) {
      const via = points.findIndex((p, i) => i && p.group === 'switch' && locationKey(p.original || p) === locationKey(gate.original || gate));
      if (via < 0) points.push(gate);
      else points[via] = { ...gate, viaKey:points[via].legendKey };
    }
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
