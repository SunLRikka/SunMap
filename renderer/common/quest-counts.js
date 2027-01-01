import { isAnyMapObjective, optionalObjective } from './quest-filter.js';
import { stageMaps } from './story-stage-maps.js';

// 已接任务与图层分开统计。地图归属可以来自目标文字数据，关闭击杀区绘制不代表取消接取。
function activeMaps(task, hidden, showOptional, mapIds) {
  const maps = new Set();
  let active = false, scoped = false;
  for (const o of task.objectives || []) {
    const ids = [...o.maps || [], ...(o.zones || []).map(p => p.map), ...(o.spots || []).map(p => p.map)];
    const anywhere = isAnyMapObjective(o);
    if (ids.length || anywhere) scoped = true;
    if (hidden?.has(o.id) || (!showOptional && optionalObjective(o))) continue;
    active = true;
    for (const id of anywhere ? mapIds : ids) if (id) maps.add(id);
  }
  if (!active && task.objectives?.length) return null;
  // 只剩交付目标时，不能用整项任务的地图列表把已完成或已暂停的地点重新加回去。
  return scoped ? maps : new Set(task.maps || []);
}

function bucket() {
  return { side:new Set(), story:new Set(), operation:0, peer:new Set(), sources:new Map() };
}

export function questCounts({ tasksById, members, stages = [], operations = [], role, mode, mapIds, showOptional }) {
  const all = bucket(), byMap = new Map(mapIds.map(id => [id, bucket()]));
  const add = (maps, fn) => {
    fn(all);
    for (const id of maps) if (byMap.has(id)) fn(byMap.get(id));
  };
  const peers = role === 'scav' ? [] : members.filter(m => m.peerId);
  if (role !== 'scav') {
    for (const { peerId, options } of members) {
      for (const id of options.checked) {
        const task = tasksById.get(id);
        if (!task || options.doneIds?.has(id) || options.ignoredIds?.has(id) || options.failedIds?.has(id) ||
            (mode && task.modes?.length && !task.modes.includes(mode))) continue;
        const maps = activeMaps(task, options.hiddenObjectives, showOptional, mapIds);
        if (!maps) continue;
        add(maps, row => {
          if (!peerId) return row.side.add(id);
          row.peer.add(id);
          row.sources.set(peerId, (row.sources.get(peerId) || 0) + 1);
        });
      }
    }
    for (const { sl, step } of stages) {
      add(new Set(stageMaps(step).map(m => m.mapId)), row => row.story.add(sl.id));
    }
  }
  for (const op of operations) {
    if (role && op.role !== role) continue;
    add(op.anyMap ? mapIds : [op.map], row => row.operation++);
  }
  function summary(row) {
    const mine = row.side.size + row.story.size + row.operation;
    const shared = [...row.peer].filter(id => row.side.has(id)).length;
    const sources = peers.map(p => ({ name:p.name, badge:p.badge, count:row.sources.get(p.peerId) || 0 }));
    return { mine, side:row.side.size, story:row.story.size, operation:row.operation,
      peer:row.peer.size, shared, unique:mine + row.peer.size - shared, sources };
  }
  return { all:summary(all), byMap:new Map([...byMap].map(([id, row]) => [id, summary(row)])) };
}

export function countLabel(row, accepted = false) {
  return (accepted ? '我已接 ' : '我 ') + row.mine + (row.sources.length ? ' · 队友 ' + row.peer : '');
}

export function countHint(row) {
  const lines = ['我已接 ' + row.mine + '（支线 ' + row.side + ' · 剧情 ' + row.story + ' · 行动 ' + row.operation + '）'];
  if (row.sources.length) {
    lines.push('队友共享支线 ' + row.peer + '（' + row.sources.map(s => s.name + ' ' + s.count).join('、') + '）',
      '共同支线 ' + row.shared + ' · 去重合计 ' + row.unique,
      '队友的剧情和行动任务未共享');
  }
  return lines.join('\n');
}
