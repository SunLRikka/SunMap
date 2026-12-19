'use strict';

// 本地中文攻略「黑边版本专属任务线」与 Our Own Land / Counteraction，按 ID 匹配，避免译名变化。
const restrictions = {
  "666314b4d7f171c4c20226c3": {
    "edition": "黑边"
  },
  "666314b0acf8442f8b0531a1": {
    "edition": "黑边"
  },
  "666314b696a9349baa021bac": {
    "edition": "黑边"
  },
  "666314b8312343839d032d24": {
    "edition": "黑边"
  },
  "666314bafd5ca9577902e03a": {
    "edition": "黑边"
  },
  "666314bc1d3ec95634095e77": {
    "edition": "黑边"
  },
  "666314bd920800278d0f6748": {
    "edition": "黑边"
  },
  "666314bf1cd52e3d040a2e78": {
    "edition": "黑边"
  },
  "666314c10aa5c7436c00908c": {
    "edition": "黑边"
  },
  "666314c3acf8442f8b0531a3": {
    "edition": "黑边"
  },
  "666314c5a9290f9e0806cca5": {
    "edition": "黑边"
  },
  "666314b2a9290f9e0806cca3": {
    "edition": "黑边"
  },
  "6179b5b06e9dd54ac275e409": {
    "faction": "BEAR"
  },
  "6179b5eabca27a099552e052": {
    "faction": "USEC"
  }
};

function stashLocked(settings) {
  return ['黑边', '蓝边', '黑边+蓝边'].includes(settings?.gameEdition);
}

function effectiveLevels(levels, settings) {
  return stashLocked(settings) ? { ...levels, stash: 4 } : levels;
}

function profileKey(settings, mode) {
  const faction = mode === 'pve' ? settings?.pveFaction : settings?.pvpFaction;
  return { edition: settings?.gameEdition || '白边', faction: faction === 'BEAR' ? 'BEAR' : 'USEC' };
}

function allowed(task, profile) {
  const { edition, faction } = restrictions[task.id] || task;
  return (!edition || profile.edition.split('+').includes(edition)) && (!faction || profile.faction === faction);
}

module.exports = { restrictions, stashLocked, effectiveLevels, profileKey, allowed };
