import * as progressData from './progress-data.js';

const { levels } = globalThis.SunMapProgress || progressData.default;

// 游戏档案保存累计经验，进度条只显示当前级的部分。等级与累计值不符时不推断。
export function levelProgress(level, xp) {
  if (!Number.isInteger(level) || level < 1 || level > levels.length || !Number.isInteger(xp)) return null;
  const start = levels.slice(0,level).reduce((a,b) => a+b,0);
  if (xp < start || xp >= start + levels[level]) return null;
  return { current:xp-start, required:levels[level] || 0, left:levels[level] ? start+levels[level]-xp : 0 };
}

export function forecastLevel(status, reward) {
  const { pmcLevel, pmcXp } = status || {};
  const before = levelProgress(pmcLevel, pmcXp);
  if (!before?.required || !Number.isSafeInteger(reward) || reward <= 0) return null;
  let level = pmcLevel;
  let current = before.current + reward;
  while (levels[level] && current >= levels[level]) current -= levels[level++];
  const after = levelProgress(level, pmcXp + reward);
  return { before, after, level };
}
