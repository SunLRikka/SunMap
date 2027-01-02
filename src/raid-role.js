'use strict';

const { factionKind, isCooperativeExtract } = require('../renderer/common/extract-eligibility');

function logRaidRole(line) {
  const side = line.match(/\b(?:Side|PlayerSide|ProfileSide|PlayerType|Role)["']?\s*[:=]\s*["']?(Savage|Scav|Usec|Bear|PMC)\b/i)?.[1];
  if (side) return /^(savage|scav)$/i.test(side) ? 'scav' : 'pmc';
  if (/\bTRACE-NetworkGame(?:Create|Reconnect)\b/i.test(line) &&
      /\b(?:IsScav|IsSavage)["']?\s*[:=]\s*["']?true\b/i.test(line)) return 'scav';
  return null;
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

// 计时和公共出口都不能判断身份。自动开启时也要等到新证据，才能覆盖刚刚手选的值。
function hudRaidRole(state, logged, inferred) {
  const locked = state.autoRaidRole === false;
  const override = (locked || !inferred) ? state.raidRoleOverride || null : null;
  return { raidRoleOverride: override, raidRole: locked ? override : override || logged || inferred || state.raidRole || null };
}

// 1.4 的街区连接行没有 Side。只在同一游戏会话内比较主档和出战档，原始 ID 不进入广播或存盘。
function profileId(text) {
  return text.match(/\bProfileId["']?\s*[:=]\s*["']?([a-f\d]{24})\b/i)?.[1].toLowerCase();
}

function createProfileTracker() {
  let selected;
  return (line, event) => {
    // 有些回补窗口只剩准备行。它能提供本人档案，但不代表上一局已经结束。
    if (/\|application\|\s*PrepareSelectedProfileLocally\b/i.test(line)) {
      selected = profileId(line);
      return;
    }
    if (!event) return;
    if (event.type === 'profile-selected' && /\bCompleteSelectedProfile\b/i.test(line)) {
      selected = profileId(line);
      if (selected) event.profileLoaded = true;
    }
    if (!selected || event.raidRole || !['network-game-create', 'reconnect', 'raid-role'].includes(event.type)) return;
    const status = line.match(/\bprofileStatus["']?\s*[:=]\s*([^\r\n]+)/i);
    const profile = status && profileId(status[1]);
    if (profile) {
      event.raidRole = profile === selected ? 'pmc' : 'scav';
    }
  };
}

module.exports = { logRaidRole, inferRaidRole, hudRaidRole, createProfileTracker };
