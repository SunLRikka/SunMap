import { taskSpawnKey } from './fieldfix-contract.js';
import { isRoutePoint } from './route-planner-contract.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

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
  const candidates = [];
  const exhausted = [];
  for (const plan of plans) {
    const { key, ids, found, keyPickup } = plan;
    if (!tasks.some(t => plan.objectiveIds.includes(t.objectiveId))) continue;
    if (!found) {
      for (const id of plan.objectiveIds) blocked.add(id);
      if (keyPickup) blocked.add(keyPickup.insideId);
    }
    const targets = found ? [doorFor(plan, tasks, locks)] : keyPickup ? [keyPickup.point]
      : spawns.filter(m => m.keyItems?.some(item => ids.includes(item.id)));
    const before = candidates.length;
    const label = !found && keyPickup ? keyPickup.label : (found ? '去开门 · ' : '搜钥匙 · ') + plan.names.join(' 或 ');
    for (const point of targets) {
      if (!isRoutePoint(point)) continue;
      const kind = found ? 'door' : 'search';
      const spawnKey = taskSpawnKey(mapId, key, kind, point);
      if (decisions.has(spawnKey)) continue;
      candidates.push({ x: point.x, y: point.y, z: point.z, mapId, spawnKey, carryKey: key, kind,
        pickup: !!keyPickup, label: label + (plan.neededBy ? ' · 需' + plan.neededBy : '') });
    }
    if (!found && before === candidates.length) exhausted.push(plan.names.join(' 或 '));
  }
  candidates.sort((a,b) => Number(a.kind === 'search') - Number(b.kind === 'search')
    || distance(start, a) - distance(start, b));
  return { first: candidates[0], tasks: tasks.filter(t => !blocked.has(t.objectiveId)), exhausted };
}
