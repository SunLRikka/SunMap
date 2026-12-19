'use strict';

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

function evacuationETA({ position, trail, raidExtracts, mapId }, map, now) {
  if (!position || !map || map.id !== mapId) return Infinity;
  const distance = p => Math.hypot(p.x - position.x, p.z - position.z);
  const prev = trail?.at(-2), last = trail?.at(-1);
  const speed = prev && last.at > prev.at && now - last.at < 15000 ? distance(prev) * 1000 / (last.at - prev.at) : 0;
  const available = raidExtracts?.mapId === map.id ? raidExtracts.entries : null;
  const exits = (map.extracts || []).filter(e => e.position && !e.condition && !e.conditions && !e.switches?.length &&
    !e.transferItem && !e.chance && (available ? available.some(r => r.id === e.id && r.status === 'available') : e.faction !== 'scav'));
  return Math.min(...exits.map(e => distance(e.position))) / (speed > .2 && speed <= 10 ? speed : 4.5);
}

function createRaidClock() {
  let deadline = null;
  const warned = new Set();
  return {
    reset() { deadline = null; warned.clear(); },
    start(at, map, overrides) {
      const minutes = overrides?.[map.id];
      return deadline ??= at + 60000 * (Number.isInteger(minutes) && minutes > 0 && minutes <= 120 ? minutes : map.raidDuration || 40);
    },
    sync(at, seconds) { return deadline = at + 1000 * seconds; },
    check(now, mode, state, map) {
      if (!deadline || deadline <= now || warned.has(mode) || mode === 'off') return false;
      const remaining = (deadline - now) / 1000;
      const eta = mode === 'fixed' ? null : evacuationETA(state, map, now);
      if (mode === 'fixed' ? remaining >= 300 : !Number.isFinite(eta) || remaining > eta + 90) return false;
      warned.add(mode);
      return true;
    },
  };
}

function endRaidPatch(state, keep, at) {
  return { raidDeadline: null, raidWarning: null, raidEndedAt: at, raidMapId: null, raidExtracts: null,
    trail: keep ? state.trail : [], position: null, quaternion: null, headingDeg: null, positionAt: null,
    floor: 'auto', lastFile: null, localRoute: null, preflight: null, raidStallAlert: null };
}
module.exports = { createRaidClock, readClock, evacuationETA, endRaidPatch };
