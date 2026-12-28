// 保留原来各组的业务 ID 和图例开关，只调整多人时的容器。任务开关仍按 peerId 同步。
export function teamLayers(legend) {
  const count = legend.find(group => group.id === 'g-room-pos')?.items.length || 0;
  if (count < 2) return { groups: legend, count: 0 };
  const groups = [], layers = [];
  for (const group of legend) {
    if (['g-room-pos','g-room-trail','g-room-anno'].includes(group.id)) layers.push(group);
    else if (group.id === 'g-quest') {
      const peer = item => item.id.startsWith('quest:peer:');
      const items = group.items.filter(peer);
      const own = group.items.filter(item => !peer(item));
      if (own.length) groups.push({ ...group, items: own });
      if (items.length) layers.push({ id: 'g-team-quests', label: '队友勾选任务', items });
    } else groups.push(group);
  }
  const at = groups.findIndex(g => g.id === 'g-quest') + 1;
  groups.splice(at, 0, ...layers.map(group => ({ ...group, team: true })));
  return { groups, count };
}

export function teamSection(count, open) {
  const section = document.createElement('details');
  section.className = 'team-layers';
  section.open = !!open;
  const summary = document.createElement('summary');
  summary.textContent = '队友图层 · ' + count + ' 人';
  section.append(summary);
  return section;
}
