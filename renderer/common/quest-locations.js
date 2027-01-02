import { extractsForMode, extractName, raidExtractAllowed } from './extract-merge.js';
import { questExitTargets } from './quest-exit-targets.js';

// 只给列表和手动定位补点。抵达撤离区不代表已幸存，不能把它作为顺路踩点自动完成。
export function taskWithExitTargets(task, exits) {
  if (!exits || !task.objectives?.some(o => questExitTargets[o.id])) return task;
  const objectives = task.objectives.map(o => {
    const ids = questExitTargets[o.id];
    if (!ids || o.type !== 'extract' || o.zones?.length || o.spots?.length) return o;
    const zones = [];
    for (const map of new Set(o.maps?.length ? o.maps : task.maps)) {
      for (const exit of exits(map, 'pmc') || []) {
        if (!ids.includes(exit.id) || exit.available === false || exit.faction === 'scav') continue;
        const p = exit.position;
        if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
        zones.push({ ...p, map, label:exit.name, exitId:exit.id });
      }
    }
    return zones.length ? { ...o, zones } : o;
  });
  return { ...task, objectives };
}

// 支线沿用旧图例键，已有玩家的开关和缩放可以原样恢复。
export const QUEST_KINDS = { story:'剧情', operation:'行动', side:'支线' };
export function questLegendKey(kind, part, peerId) {
  if (peerId) part += ':peer:' + peerId;
  return kind === 'story' || kind === 'operation' ? 'quest:' + kind + ':' + part : 'quest:' + part;
}

export function operationLocations(rows, map, role, hasRaidExits = false) {
  const refs = new Map();
  for (const { row, detail } of rows) {
    const side = detail.role.toLowerCase();
    if (role && role !== side || detail.map && detail.map !== map) continue;
    if (!detail.map && !/^任意地(?:图|点)$/.test(detail.location)) continue;
    for (const g of detail.goals) {
      if (g.progress?.remaining === 0) continue;
      if (g.pickup && g.item?.id) refs.set('item:' + g.item.id, row);
      if ((!detail.map && !hasRaidExits) || !(g.extraction || g.singleRaid) || g.unresolved) continue;
      if (g.exit && detail.map) refs.set('exit:' + side + ':' + g.exit.id, row);
      else if (g.anyExit || g.singleRaid || /任意撤离点|^(?:以幸存状态|成功|生存并|幸存)?撤离$/.test(g.label))
        refs.set('escape:' + side, row);
    }
  }
  return refs;
}

// 没有本局信息与已识别但无可用出口不同。房间里每个人的出生侧不同，不能套用本机的列表。
export function questExitIds(map, raid, peers) {
  const rows = [];
  if (map && raid?.mapId === map && Array.isArray(raid.entries)) {
    rows.push(['', raid.entries.filter(e => e?.id && e.status === 'available').map(e => e.id).sort()]);
  }
  for (const p of peers || []) {
    if (p.id && (p.map || p.pos?.map) === map && Array.isArray(p.extracts))
      rows.push([p.id, [...p.extracts].sort()]);
  }
  return rows.sort(([a], [b]) => a.localeCompare(b));
}

export function questExitContext(detail, mode, showPveCoopExtracts, ids) {
  const byRole = new Map();
  return {
    available: new Map(ids),
    exits(map, role) {
      if (map !== detail?.id) return [];
      if (!byRole.has(role)) byRole.set(role, extractsForMode(detail.extracts, mode)
        .filter(e => e && e.available !== false && raidExtractAllowed(e, { mode, raidRole:role, showPveCoopExtracts }))
        .map(e => ({ ...e, name:extractName(e, mode, role) })));
      return byRole.get(role);
    }
  };
}

export function questExitGroups({ exits, available }, map, participants, role, type, exitId) {
  const groups = new Map();
  for (const e of exits(map, role)) {
    const p = e.position;
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
    // 指定出口始终只画原目标。行动任务保留局外预览，支线待识别后才补动态区域。
    const active = [...participants].filter(owner => type === 'exit' ? e.id === exitId :
      (available?.get(owner)?.includes(e.id) ?? type === 'escape'));
    if (!active.length) continue;
    const key = JSON.stringify(active);
    if (!groups.has(key)) groups.set(key, { owners:new Set(active), zones:[], spots:[] });
    const outline = (e.outline || []).filter(q => Number.isFinite(q.x) && Number.isFinite(q.z)).map(q => [q.x,q.z]);
    groups.get(key).zones.push({ ...p, map, outline, label:e.name });
  }
  return [...groups.values()];
}

// 房间只交换目标标识。名称、点位和轮廓均取自自己的本地图，未收录的目标不猜位置。
export function mapQuestLocations({ map, mine, peers, storyStage, exits, available, loose, itemName, ownersText }) {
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
      for (const { owners, zones } of questExitGroups({ exits, available }, map, participants, id, type, exitId)) {
        const local = owners.has('');
        label = (id === 'pmc' ? 'PMC' : 'Scav') + ' 撤离 · ' + (type === 'exit' ? zones[0].label : '任选一处');
        results.push({ id:key, kind:'operation', role:id, label, zones, spots, mine:local,
          operation:local ? mine.get(key) : null, peers:[...owners].filter(Boolean), ownersText:ownersText(owners) });
      }
      continue;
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
