import { completionBlocker } from './route-planner.js';

const normalize = title => String(title || '').normalize('NFKC').replace(/\s+/g, '');
const localTypes = new Set(['visit', 'findQuestItem', 'plantItem', 'mark', 'useItem', 'plantQuestItem']);

// 地堡截图的黄字只有任务名。同一处放水、放口粮是两个目标，不能按路线顺序猜。
// 先检查所有未完成目标，再看是否参与本局，避免把暂停或手动跳过的目标误算给另一项。
export function noticeTarget(notice, { tasks, progress, points, floor }) {
  if (!notice?.title || !['objective', 'requirements'].includes(notice.kind)) return null;
  const matches = tasks.filter(t => progress.checked.has(t.id) && !progress.done.has(t.id)
    && normalize(t.name) === normalize(notice.title));
  if (matches.length !== 1) return null;
  const task = matches[0];
  const near = p => Number.isFinite(p.x) && Number.isFinite(p.z) && Math.hypot(p.x - notice.x, p.z - notice.z) <= 10
    && !completionBlocker(p, notice, floor);
  const pending = task.objectives.filter(o => o.id && !progress.completedObjectives.has(o.id));
  const local = pending.filter(o => [...(o.spots || []), ...(o.zones || [])].some(p => p.map === notice.mapId && near(p)));
  if (local.length !== 1) return null;
  // 同任务的击杀、收集等无坐标目标也能在此刻触发相同黄字。只有明确属于别图才排除。
  // 「邪教」找到线人时仍要求幸存撤离。无坐标的撤离结算不会在局内触发同一条到点通知。
  if (notice.kind === 'objective' && pending.some(o => o !== local[0] && !localTypes.has(o.type) &&
      !(o.type === 'extract' && !o.zones?.length && !o.spots?.length) &&
      (!o.maps?.length || o.maps.includes(notice.mapId)))) return null;
  const [objective] = local;
  if (!localTypes.has(objective.type) || objective.count > 1 || objective.optional ||
      progress.pausedObjectives?.has(objective.id) || progress.hiddenObjectives?.has(objective.id)) return null;
  if (notice.kind === 'requirements' && pending.some(o => o !== objective && !o.optional)) return null;
  return points().find(p => !p.peerOnly && p.taskId === task.id && p.objectiveId === objective.id &&
    p.mapId === notice.mapId && near(p)) || null;
}
