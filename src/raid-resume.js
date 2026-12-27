'use strict';
const { createHash } = require('node:crypto');
const { sanitizeQuestPlan } = require('../server/protocol');

// 一张图可能连续进很多局。只凭完整战局编号恢复，不能拿地图名或短码猜测。
function raidKey(identity, mode, map) {
  if (!identity?.sid || !mode || !map) return null;
  return createHash('sha256').update(JSON.stringify([identity.sid, mode, map])).digest('hex');
}

function readRaidResume(saved, key, map, now) {
  if (!key || saved?.key !== key || !Number.isFinite(saved.at) || now < saved.at || now - saved.at > 90 * 60_000) return null;
  const plan = sanitizeQuestPlan(saved.plan);
  if (plan && plan.map !== map) return null;
  const role = ['scav','pmc'].includes(saved.role) ? saved.role : null;
  return plan || role ? { plan, role } : null;
}
module.exports = { raidKey, readRaidResume };
