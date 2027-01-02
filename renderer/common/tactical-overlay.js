import './display-names.js';
import { zoneLabel } from './zone-names.js';

export const tacticalGroups = {
  bossStay: { label: 'BOSS 驻留点', color: '#ffbf45' },
  guardPost: { label: '护卫常见站位', color: '#ff9178' },
};

export function addTacticalMarkers(detail, push, communityNames) {
  function add(group, p, entry = p) {
    const { x, y, z } = p.position;
    const boss = detail.bosses?.find(it => it.boss?.id === entry.bossId)?.boss;
    const owner = entry.bossId ? globalThis.AquaDisplayNames.bossName(
      boss?.normalizedName || entry.bossKey, boss?.name || entry.bossId, communityNames) : '';
    const region = [detail.name, zoneLabel(entry.zone), owner].filter(Boolean).join(' · ');
    const note = group === 'fieldHoliday'
      ? (p.kind === 'mainTree' ? '活动主树候选。' : '节日装饰树候选。') + '活动开启时可见，彩球掉落不固定。'
      : (group === 'guardPost' ? '侦察护卫' : 'BOSS') + '单点巡逻配置。未惊动时的实际停留情况尚未核实。';
    const label = owner ? owner+' · '+p.name : group === 'fieldHoliday' ? p.name+'（SPT 待核对）' : p.name;
    push(group, x, z, y, label, {
      tactical: { id:p.id, region, note, confidence:p.confidence, kind:p.kind, source:p.source },
    });
  }
  if (!detail.fieldNotes?.some(p => p.kind === 'holiday')) {
    // 旧版场景同时保留多棵节日装饰树，缺少实地覆盖层时也只显示一个活动主树候选。
    const tree = detail.eventPoints?.find(p => p.kind === 'mainTree');
    if (tree) add('fieldHoliday', tree);
  }
  for (const p of detail.bossStays || []) add('bossStay', p);
  for (const p of detail.guardPosts || []) add('guardPost', p);
}

export function tacticalCard(m, escapeHtml) {
  const { region, note, confidence } = m.tactical;
  const xyz = ['x','y','z'].map(k=>k+' '+m[k].toFixed(2)).join('　');
  return `<div class="row tactical-region">${escapeHtml(region)}</div>
    <div class="row tactical-xyz">${xyz}</div>
    <div class="row">${escapeHtml(note)}</div>
    <div class="row muted">${m.group === 'fieldHoliday' ? 'SPT 场景候选 · 待核对' : 'SPT 场景提取 · ' + (confidence==='high'?'高':'中') + '置信度'}</div>`;
}
