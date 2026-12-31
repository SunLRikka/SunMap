'use strict';
const { travelSeconds } = require('../renderer/common/travel-time');
const { preferredExits, raidExtractAllowed, factionKind, seasonCheck, extractsForMode, withSeasonRules } = require('../renderer/common/extract-eligibility');

function readClock(lines = []) {
  for (const { text, box, confidence } of lines || []) {
    if (!(confidence >= .8 && box?.[0]?.[1] < 130 && box[0][0] > 260)) continue;
    const m = /^(?:(\d):)?(\d{1,2}):([0-5]\d)$/.exec(String(text).normalize('NFKC').replace(/\s/g, ''));
    if (!m || (m[1] && +m[2] >= 60)) continue;
    const seconds = (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    if (seconds <= 7200) return seconds;
  }
  return null;
}

function evacuationETA({ position, trail, raidExtracts, mapId, localRoute, raidRole, gameMode, showPveCoopExtracts, extractPreferences, travelProfile }, map, now, faction = 'pmc') {
  if (!position || !map || map.id !== mapId) return Infinity;
  const distance = p => Math.hypot(p.x - position.x, p.z - position.z);
  const prev = trail?.at(-2), last = trail?.at(-1);
  const speed = prev && last.at > prev.at && now - last.at < 15000 ? distance(prev) * 1000 / (last.at - prev.at) : 0;
  const available = raidExtracts?.mapId === map.id ? raidExtracts.entries : null;
  const route = localRoute?.mapId === mapId ? localRoute : null;
  const side = raidRole || route?.faction || faction;
  // 提醒用个人区间较慢一侧，宁可多预留时间。Scav 不借用 PMC 的速度。
  const matched = travelProfile?.byMap?.[mapId] || travelProfile;
  const profile = side !== 'scav' && travelProfile?.mode === gameMode && matched ? { ...matched, speed: matched.slow } : null;
  const all = (map.extracts || []).filter(e => e.position);
  const candidates = extractsForMode(all, gameMode)
    .filter(e => raidExtractAllowed(e, { mode: gameMode, raidRole, showPveCoopExtracts }));
  const fixed = route?.fixedExit && route.points.at(-1);
  if (fixed) {
    const atEnd = all.filter(e => Math.hypot(e.position.x - fixed.x, e.position.z - fixed.z) < 3);
    // 手选只决定路程估算。阵营与 PVE 合作设置仍然生效，识别结果不替玩家改终点。
    if (atEnd.some(e => candidates.some(c => c.position === e.position)) || (!atEnd.length && !available && raidRole !== 'scav')) return travelSeconds(distance(fixed), speed, profile);
  }
  const exits = preferredExits(candidates.filter(e => available || ['shared', side].includes(factionKind(e)))
    .map(e => ({ ...withSeasonRules(e, gameMode, side), seasonCheck: seasonCheck(map, gameMode), status: available ? available.find(r => r.id === e.id)?.status || 'absent' : null })),
    extractPreferences);
  return travelSeconds(Math.min(...exits.map(e => distance(e.position))), speed, profile);
}

function createRaidClock() {
  let deadline = null;
  const warned = new Set();
  // GameStarting 只给进场预估，不能抢先锁定 GameStarted 的起点或覆盖截图校时。
  function estimate(at, map, overrides) {
    const minutes = overrides?.[map.id];
    return deadline ?? at + 60000 * (Number.isInteger(minutes) && minutes > 0 && minutes <= 120 ? minutes : map.raidDuration || 40);
  }
  return {
    reset() { deadline = null; warned.clear(); },
    estimate,
    start(at, map, overrides) { return deadline = estimate(at, map, overrides); },
    sync(at, seconds) { return deadline = at + 1000 * seconds; },
    check(now, mode, state, map, faction) {
      if (!deadline || deadline <= now || warned.has(mode) || mode === 'off') return false;
      const remaining = (deadline - now) / 1000;
      const eta = mode === 'fixed' ? null : evacuationETA(state, map, now, faction);
      // 没有符合偏好的出口也没有稳定出口时，沿用赛季的五分钟提醒。
      const fallback = mode !== 'fixed' && !Number.isFinite(eta) && (seasonCheck(map, state?.gameMode) ||
        (state?.position && state.mapId === map?.id && map?.extracts?.length));
      if (mode === 'fixed' || fallback ? remaining >= 300 : !Number.isFinite(eta) || remaining > eta + 90) return false;
      warned.add(mode);
      return true;
    },
  };
}

function endRaidPatch(state, keep, at) {
  return { raidDeadline: null, raidWarning: null, raidEndedAt: at, raidMapId: null, raidExtracts: null, raidRole: null,
    trail: keep ? state.trail : [], position: null, quaternion: null, headingDeg: null, positionAt: null,
    floor: 'auto', lastFile: null, localRoute: null, preflight: null, raidStallAlert: null };
}
module.exports = { createRaidClock, readClock, evacuationETA, endRaidPatch };
