const sorted = values => [...(values || [])].sort();

export function roomQuestRenderSignature(room, peers) {
  const plans = peers.map(peer => [
    peer.id, peer.pos?.map || peer.map || '', peer.plan?.map || '', sorted(peer.plan?.hidden), sorted(peer.plan?.carried), sorted(peer.plan?.locations),
  ]).sort(([a], [b]) => a.localeCompare(b));
  const shared = Object.entries(room?.quests || {}).map(([id, tasks]) => [id, sorted(tasks)])
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([room?.status, room?.self?.id, room?.leaderId, sorted(room?.caps),
    sorted(room?.selfQuests), shared, plans, room?.offlineQuests?.map(p => [p.scope, p.mode, p.id, p.at])]);
}

export function questListRenderSignature(state, filters, ...sets) {
  return JSON.stringify([state, filters, sets.map(sorted)]);
}

export function canReuseQuestRows(prior, next) {
  return !!prior && (prior.groupSignature ?? prior.localSignature) === (next.groupSignature ?? next.localSignature) &&
    prior.detail === next.detail && prior.dump === next.dump &&
    prior.guides === next.guides && prior.filtered?.length === next.filtered.length &&
    next.filtered.every((task, index) => task === prior.filtered[index]);
}

// 以任务对象为键，同 ID 补录不会共用节点。数据或进度变化时不能复用旧的可编辑状态。
export function questFilterRows(prior, next, filterOnly) {
  if (filterOnly && prior?.rows && prior.rowSignature === next.rowSignature &&
      prior.dump === next.dump && prior.guides === next.guides && prior.detail === next.detail) return prior.rows;
  return new Map();
}

// 进度保存后整张列表可能因筛选而重建。只恢复原先打开的组，不能把另一任务的同名地图一起展开。
export function rememberObjectiveGroups(list) {
  const key = group => JSON.stringify([group.closest('.quest-objectives').dataset.taskId,
    group.dataset.mapId, group.dataset.completed]);
  const opened = new Set(Array.from(list.querySelectorAll('.quest-objective-map-group[open]'), key));
  return () => {
    if (!opened.size) return;
    for (const group of list.querySelectorAll('.quest-objective-map-group')) {
      if (opened.has(key(group))) group.open = true;
    }
  };
}
