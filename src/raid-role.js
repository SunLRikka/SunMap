'use strict';

const { factionKind, isCooperativeExtract } = require('../renderer/common/extract-eligibility');

function logRaidRole(line) {
  const side = line.match(/\b(?:Side|PlayerSide|ProfileSide|PlayerType|Role)["']?\s*[:=]\s*["']?(Savage|Scav|Usec|Bear)\b/i)?.[1];
  if (!side) return null;
  return /^(savage|scav)$/i.test(side) ? 'scav' : 'pmc';
}

function inferRaidRole(entries, extracts) {
  const ids = new Set(entries.map(entry => entry.id));
  const pool = extracts.filter(Boolean);
  const sharedOrPmc = pool.filter(e => factionKind(e) !== 'scav' || isCooperativeExtract(e));
  const isSameExit = (a, b) => a.id === b.id || (a.name === b.name && a.position && b.position &&
    Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) <= 15);
  const scavOnly = id => {
    const exit = pool.find(e => e.id === id);
    return exit && !sharedOrPmc.some(other => isSameExit(exit, other));
  };
  return [...ids].filter(scavOnly).length > ids.size / 2 ? 'scav' : null;
}

module.exports = { logRaidRole, inferRaidRole };
