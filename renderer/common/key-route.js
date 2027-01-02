import { routeWithStops } from './route-planner.js';
import { taskSpawnKey } from './fieldfix-contract.js';
import { isRoutePoint } from './route-planner-contract.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, Number.isFinite(a.y) && Number.isFinite(b.y) ? a.y - b.y : 0);

// 同一把钥匙可能开多扇门。优先用任务点已校对的入口，其次只采用唯一的同图门锁。
export function doorFor(plan, tasks, locks) {
  if (plan.keyPickup?.door) return plan.keyPickup.door;
  const related = tasks.filter(t => plan.objectiveIds.includes(t.objectiveId));
  const entrance = related.map(t => t.entrancePoint).find(p =>
    isRoutePoint(p) && plan.ids.includes(p.keyId) && p.source === 'auto-lock');
  if (entrance) return entrance;
  const doors = locks.filter(m => isRoutePoint(m) && plan.ids.includes(m.keyId));
  if (doors.length === 1) return doors[0];
  return null;
}

// 刷点是概率刷新，不能因走到附近就假设已拿到。一次只排一个候选，玩家确认后再决定下一站。
export function keyRouteStep({ plans, tasks, start, mapId, spawns, locks, decisions }) {
  const blocked = new Set();
  const groups = [];
  const exhausted = [];
  for (const plan of plans) {
    const { key, ids, found, keyPickup } = plan;
    if (!tasks.some(t => plan.objectiveIds.includes(t.objectiveId))) continue;
    if (!found) {
      for (const id of plan.objectiveIds) blocked.add(id);
      if (keyPickup) blocked.add(keyPickup.insideId);
    }
    const door = doorFor(plan, tasks, locks);
    const targets = found ? [door] : keyPickup ? [keyPickup.point]
      : spawns.filter(m => m.keyItems?.some(item => ids.includes(item.id)));
    const candidates = [];
    const label = !found && keyPickup ? keyPickup.label : (found ? '去开门 · ' : '搜钥匙 · ') + plan.names.join(' 或 ');
    for (const point of targets) {
      if (!isRoutePoint(point)) continue;
      const kind = found ? 'door' : 'search';
      const spawnKey = taskSpawnKey(mapId, key, kind, point);
      if (decisions.has(spawnKey)) continue;
      candidates.push({ x: point.x, y: point.y, z: point.z, mapId, spawnKey, carryKey: key, kind,
        locationHint:point.wikiDetails?.description || point.shortLabel || point.locationHint,
        ...(keyPickup && { keyName:plan.names.join(' 或 ') }),
        pickup: !!keyPickup, label: label + (plan.neededBy ? ' · 需' + plan.neededBy : '') });
    }
    if (candidates.length) groups.push({ plan, candidates, door:door || tasks.find(t=>plan.objectiveIds.includes(t.objectiveId)) });
    if (!found && !candidates.length && targets.some(isRoutePoint)) exhausted.push(plan.names.join(' 或 '));
  }
  return { groups, tasks: tasks.filter(t => !blocked.has(t.objectiveId)), exhausted };
}

function project(a, b, point) {
  const x = b.x-a.x, z = b.z-a.z;
  const raw = ((point.x-a.x)*x+(point.z-a.z)*z) / (x*x+z*z || 1);
  const t = Math.min(1,Math.max(0,raw));
  const y = Number.isFinite(a.y) && Number.isFinite(b.y) ? a.y+(b.y-a.y)*t : undefined;
  return { raw, t, away:distance(point, {x:a.x+x*t, z:a.z+z*t, y}) };
}

// 先排未锁目标和出口，门锁仅作截止位置。仅剩一道锁、又没有出口时才借门的方向判断顺路。
export function addRouteKeys(route, step, adjust = p => p, mapId, first = null) {
  if (!route || !step?.groups.length) return route;
  const stops = [...route.tasks];
  const start = route.points[0];
  const places = [];
  for (const {plan, candidates, door} of step.groups) {
    if (!isRoutePoint(door)) continue;
    const dest = adjust(door);
    if (plan.found) {
      // 办公室和室内硬盘共用一扇门，距离排序可能先排到硬盘。
      const inside = plan.keyPickup?.insideId;
      const index = stops.findIndex(p=>plan.objectiveIds.includes(p.objectiveId) || (inside && p.objectiveId === inside));
      if (index >= 0) places.push({index, t:1, point:{...candidates[0],...adjust(candidates[0])}});
      continue;
    }
    const path = [start, ...stops, ...(route.end ? [route.end] : [])];
    if (path.length === 1) continue;
    let until = 0, nearest = Infinity;
    for (let i = 1; i<path.length; ++i) {
      const {t,away} = project(path[i-1],path[i],dest);
      if (away < nearest) { nearest = away; until = i-1+t; }
      if (away < 4) break;
    }
    let best;
    // 手选首站前不插入可选的搜钥匙绕路。上面的必经开门步骤仍保留。
    for (let i = first ? 1 : 0; i<until && !best; ++i) {
      const a = path[i], b = path[i+1];
      for (const candidate of candidates) {
        const point = {...candidate,...adjust(candidate)};
        const {raw:t,away} = project(a,b,point);
        if (t < 0 || t > 1 || i+t >= until || away > 15) continue;
        const extra = distance(a,point)+distance(point,b)-distance(a,b);
        if (extra > 20 || extra > Math.max(4,distance(a,b)*.2)) continue;
        if (!best || t < best.t || t === best.t && extra < best.extra) best = {index:i,t,point,extra};
      }
    }
    if (best) places.push(best);
  }
  if (!places.length) return route;
  for (const {index,point} of places.sort((a,b)=>b.index-a.index || b.t-a.t)) stops.splice(index,0,point);
  return routeWithStops(start,stops,route.end,mapId,false);
}
