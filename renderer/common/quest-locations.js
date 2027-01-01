// 支线沿用旧图例键，已有玩家的开关和缩放可以原样恢复。
export const QUEST_KINDS = { story:'剧情', operation:'行动', side:'支线' };
export function questLegendKey(kind, part, peerId) {
  if (peerId) part += ':peer:' + peerId;
  return kind === 'story' || kind === 'operation' ? 'quest:' + kind + ':' + part : 'quest:' + part;
}

export function operationLocations(rows, map, role) {
  const refs = new Map();
  for (const { row, detail } of rows) {
    const side = detail.role.toLowerCase();
    if (role && role !== side || detail.map && detail.map !== map) continue;
    if (!detail.map && !/^任意地(?:图|点)$/.test(detail.location)) continue;
    for (const g of detail.goals) {
      if (g.progress?.remaining === 0) continue;
      if (g.pickup && g.item?.id) refs.set('item:' + g.item.id, row);
      if (!detail.map || !g.extraction || g.unresolved) continue;
      if (g.exit) refs.set('exit:' + side + ':' + g.exit.id, row);
      else if (g.anyExit || /任意撤离点|^(?:以幸存状态|成功|生存并)?撤离$/.test(g.label))
        refs.set('escape:' + side, row);
    }
  }
  return refs;
}

// 房间只交换目标标识。名称、点位和轮廓均取自自己的本地图，未收录的目标不猜位置。
export function mapQuestLocations({ map, mine, peers, storyStage, exits, loose, itemName, ownersText }) {
  const owners = new Map();
  function add(key, owner) {
    if (!owners.has(key)) owners.set(key, new Set());
    owners.get(key).add(owner);
  }
  for (const key of mine.keys()) add(key, '');
  for (const p of peers || []) {
    if (!p.id || p.sharing?.tasks === false || p.plan?.map !== map) continue;
    for (const key of p.plan.locations || []) add(key, p.id);
  }
  const results = [];
  const byRole = new Map();
  let byItem;
  for (const [key, participants] of owners) {
    const [type, id, exitId] = key.split(':');
    let zones = [], spots = [], label, stage;
    if (type === 'story') {
      stage = storyStage(id);
      if (!stage) continue;
      label = stage.label;
      if (stage.item) spots = stage.points;
      else zones = stage.points;
    } else if (type === 'exit' || type === 'escape') {
      if (!byRole.has(id)) byRole.set(id, exits(map, id));
      for (const e of byRole.get(id)) {
        if (type === 'exit' && e.id !== exitId) continue;
        const p = e.position;
        if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
        const outline = (e.outline || []).filter(q => Number.isFinite(q.x) && Number.isFinite(q.z)).map(q => [q.x,q.z]);
        zones.push({ ...p, outline, label:e.name });
      }
      label = (id === 'pmc' ? 'PMC' : 'Scav') + ' 撤离 · ' + (type === 'exit' ? zones[0]?.label : '任选一处');
    } else if (type === 'item') {
      if (!byItem) {
        byItem = new Map();
        for (const point of loose || []) {
          const p = point.position;
          if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
          for (const item of point.items || []) {
            if (!owners.has('item:' + item.id)) continue;
            if (!byItem.has(item.id)) byItem.set(item.id, new Map());
            byItem.get(item.id).set([p.x,p.y,p.z].join(','), p);
          }
        }
      }
      spots = [...(byItem.get(id)?.values() || [])];
      label = '收集 · ' + (itemName(id) || '任务物品');
    }
    if (!zones.length && !spots.length) continue;
    const local = participants.has('');
    results.push({ id:key, kind:stage ? 'story' : 'operation', label, zones, spots, stage,
      operation:stage ? null : mine.get(key), mine:local, peers:[...participants].filter(Boolean),
      ownersText:ownersText(participants) });
  }
  return results;
}
