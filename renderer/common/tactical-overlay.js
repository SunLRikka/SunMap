import './display-names.js';
import { zoneLabel } from './zone-names.js';

export const tacticalGroups = {
  bossStay: { label: 'BOSS 驻留点', color: '#ffbf45' },
  guardPost: { label: '护卫常见站位', color: '#ff9178' },
  patrol: { label: '巡逻路径与推荐架枪线', color: '#66dbc2' },
};

export function addTacticalMarkers(detail, push, communityNames) {
  function add(group, p, entry = p, routeIndex) {
    const { x, y, z } = p.position;
    const boss = detail.bosses?.find(it => it.boss?.id === entry.bossId)?.boss;
    const owner = entry.bossId ? globalThis.AquaDisplayNames.bossName(
      boss?.normalizedName, boss?.name || entry.bossId, communityNames) : '';
    const region = [detail.name, zoneLabel(entry.zone), owner].filter(Boolean).join(' · ');
    const note = group === 'fieldHoliday'
      ? (p.kind === 'mainTree' ? '活动主树候选。' : '节日装饰树候选。') + '活动开启时可见，彩球掉落不固定。'
      : group === 'patrol'
        ? (entry.kind === 'sightLine' ? '推荐架枪方向。' : '箭头表示场景节点顺序，实际寻路可能绕行。')
        : (group === 'guardPost' ? '侦察护卫' : 'BOSS') + '单点巡逻配置。未惊动时的实际停留情况尚未核实。';
    const label = owner ? owner+' · '+p.name : group === 'fieldHoliday' ? p.name+'（SPT 待核对）' : p.name;
    push(group, x, z, y, label, {
      tactical: { id:p.id, region, note, confidence:p.confidence, kind:p.kind, source:p.source },
      patrolRoute: group === 'patrol' ? entry : null, routeIndex,
    });
  }
  if (!detail.fieldNotes?.some(p => p.kind === 'holiday')) {
    for (const p of detail.eventPoints || []) add('fieldHoliday', p);
  }
  for (const p of detail.bossStays || []) add('bossStay', p);
  for (const p of detail.guardPosts || []) add('guardPost', p);
  for (const route of [...(detail.patrolRoutes || []), ...(detail.sightLines || []).map(line=>({...line,kind:'sightLine'}))]) {
    route.points.forEach((p, i) => add('patrol', p, route, i));
  }
}

// 只连接原始引用序列中的相邻可见节点，楼层过滤不能产生跨层捷径。
export function drawPatrolSegments(parent, markers, project) {
  const visible = new Set(markers.filter(m=>m.patrolRoute).map(m=>m.tactical.id));
  for (const m of markers) {
    if (!m.patrolRoute) continue;
    const next = m.patrolRoute.points[m.routeIndex+1];
    if (!next || !visible.has(next.id)) continue;
    const a = project(m), b = project(next.position);
    if (!a || !b || ![a.x,a.y,b.x,b.y].every(Number.isFinite)) continue;
    const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
    if (length < 1) continue;
    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    const mid = length / 2;
    path.setAttribute('class','tactical-segment');
    path.setAttribute('transform',`translate(${a.x} ${a.y}) rotate(${Math.atan2(dy,dx)*180/Math.PI})`);
    path.setAttribute('d',`M0 0H${length}` + (length > 16 ? ` M${mid+2} 0l-5 -4 M${mid+2} 0l-5 4` : ''));
    path.setAttribute('fill','none');
    path.setAttribute('stroke',m.patrolRoute.kind === 'sightLine' ? '#ffbf45' : m.color);
    path.setAttribute('stroke-width','2');
    path.setAttribute('stroke-dasharray','8 4');
    path.setAttribute('opacity',m.offFloor ? '.3' : '.78');
    path.setAttribute('pointer-events','none');
    parent.appendChild(path);
  }
}

export function tacticalCard(m, escapeHtml) {
  const { region, note, confidence } = m.tactical;
  const xyz = ['x','y','z'].map(k=>k+' '+m[k].toFixed(2)).join('　');
  return `<div class="row tactical-region">${escapeHtml(region)}</div>
    <div class="row tactical-xyz">${xyz}</div>
    <div class="row">${escapeHtml(note)}</div>
    <div class="row muted">${m.group === 'fieldHoliday' ? 'SPT 场景候选 · 待核对' : 'SPT 场景提取 · ' + (confidence==='high'?'高':'中') + '置信度'}</div>`;
}
