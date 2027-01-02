'use strict';
const { createHash } = require('node:crypto');
const { sanitizeQuestPlan } = require('../server/protocol');

// 一张图可能连续进很多局。只凭完整战局编号恢复，不能拿地图名或短码猜测。
function raidKey(identity, mode, map) {
  if (!identity?.sid || !mode || !map) return null;
  return createHash('sha256').update(JSON.stringify([identity.sid, mode, map])).digest('hex');
}

// 只存用户选过的目标与处理结果。路线、队友昵称、攻略图片以及玩家轨迹都不进备份。
function sanitizeRouteResume(input, map) {
  if (!map || !input || input.map !== map) return null;
  const id = v => typeof v === 'string' && v.length > 0 && v.length <= 160;
  const coord = v => Number.isFinite(v) && Math.abs(v) <= 100000;
  const list = v => Array.isArray(v) ? v.slice(0, 512) : [];
  const point = p => coord(p?.x) && coord(p.z)
    ? { x: p.x, z: p.z, ...(coord(p.y) && { y: p.y }), ...(id(p.markerId) && { markerId: p.markerId }) } : null;
  const decisions = [];
  for (const row of list(input.decisions)) {
    if (!Array.isArray(row) || !['inspect', 'skip', 'peer-skip'].includes(row[1]) ||
        typeof row[0] !== 'string' || row[0].length > 512) continue;
    // 同坐标的不同攻略标记在六字段坐标键后追加标记 ID，续局时两者都要保留。
    const marker = row[0].match(/:[0-9a-f]{24}$/i)?.[0] || '';
    let key;
    try { key = JSON.parse(marker ? row[0].slice(0, -marker.length) : row[0]); } catch { continue; }
    if (!Array.isArray(key) || key.length !== 6 || key[0] !== map || !id(key[1]) ||
        !(id(key[2]) || Number.isInteger(key[2])) || !coord(key[3]) ||
        !(key[4] === null || coord(key[4])) || !coord(key[5])) continue;
    decisions.push([JSON.stringify(key) + marker, row[1]]);
  }
  const t = input.target;
  const target = t?.mapId === map && id(t.taskId) && Number.isInteger(t.index) && t.index >= 0
    ? { mapId: map, taskId: t.taskId, index: t.index, point: point(t.point) } : null;
  const members = input.members === null ? null : list(input.members).filter(v => id(v) && (v === 'self' || v.startsWith('peer:'))).slice(0, 32);
  const marker = m => id(m?.group) && coord(m.x) && coord(m.z)
    ? { group: m.group, x: m.x, z: m.z, ...(coord(m.y) && { y: m.y }) } : null;
  const markers = list(input.markers).map(marker).filter(Boolean).slice(0, 32);
  const direct = marker(input.direct);
  const peerSkipped = [...new Set(list(input.peerSkipped).filter(id))];
  return { map, target, decisions, skipped: [...new Set(list(input.skipped).filter(id))],
    ...(peerSkipped.length && { peerSkipped }),
    ...(markers.length && { markers }), ...(direct && { direct }),
    members: members && !members.length ? ['self'] : members,
    start: point(input.start), end: id(input.end) ? input.end : 'auto' };
}

function savedExtracts(value, map) {
  if (!value || value.mapId !== map || !Array.isArray(value.entries)) return null;
  const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 160;
  const entries = value.entries.slice(0, 128)
    .filter(row => validId(row?.id) && ['available','conditional','unavailable'].includes(row.status))
    .map(({ id, status }) => ({ id, status }));
  const transitIds = Array.isArray(value.transitIds) ? value.transitIds.slice(0, 128).filter(validId) : [];
  return entries.length ? { mapId:map, entries, ...(transitIds.length && { transitIds }) } : null;
}

function readRaidResume(saved, key, map, now) {
  if (!key || saved?.key !== key || !Number.isFinite(saved.at) || now < saved.at || now - saved.at > 90 * 60_000) return null;
  const plan = sanitizeQuestPlan(saved.plan);
  if (plan && plan.map !== map) return null;
  const role = ['scav','pmc'].includes(saved.role) ? saved.role : null;
  const route = sanitizeRouteResume(saved.route, map);
  const locked = saved.autoRole === false;
  const extracts = savedExtracts(saved.extracts, map);
  return plan || role || route || locked || extracts ? { plan, role, ...(locked && { autoRole: false }),
    ...(route && { route }), ...(extracts && { extracts }) } : null;
}
module.exports = { raidKey, readRaidResume, sanitizeRouteResume };
