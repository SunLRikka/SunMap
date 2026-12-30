import * as data from './progress-data.js';
import * as player from './player-state.js';
import { skillRecords } from './skill-records.js';

const { skills, training } = globalThis.SunMapProgress || data.default;
const { skillXpTarget } = globalThis.AquaPlayerState || player.default;

// 允许从旧档案跳到未列入常规分类的技能，但不推测其解锁条件。
export function skillInfo(id) {
  if (!Object.hasOwn(skills, id)) return null;
  return { id, name:skills[id], training:training[id] || '', description:'', ...skillRecords[id] };
}

// 缺字段的截图仍可核对已识别的部分。进度不能把空白经验计为零或把精英技能显示成还差 100 点。
export function skillProgress(level, xp) {
  const target = skillXpTarget(level);
  if (!target) return null;
  if (level === 51) return { elite:true, current:target, target, left:0 };
  if (!Number.isFinite(xp) || xp < 0 || xp > target) return null;
  return { elite:false, current:xp, target, left:Number((target - xp).toFixed(4)) };
}
