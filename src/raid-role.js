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

// 1.4 的街区连接行没有 Side。只在同一游戏会话内比较主档和出战档，原始 ID 不进入广播或存盘。
function createProfileTracker() {
  let selected;
  return (line, event) => {
    if (!event) return;
    if (event.type === 'profile-selected' && /\bCompleteSelectedProfile\b/i.test(line)) {
      selected = line.match(/\bProfileId:\s*([a-f\d]{24})\b/i)?.[1].toLowerCase();
      if (selected) event.profileLoaded = true;
    }
    if (!selected || event.raidRole || !['network-game-create', 'reconnect'].includes(event.type)) return;
    const profile = line.match(/\bprofileStatus:\s*['"]?Profileid:\s*([a-f\d]{24})\b/i)?.[1].toLowerCase();
    if (profile) {
      event.raidRole = profile === selected ? 'pmc' : 'scav';
    }
  };
}

module.exports = { logRaidRole, inferRaidRole, createProfileTracker };
