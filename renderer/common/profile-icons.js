import * as progressData from './progress-data.js';
import { missingSkillIcons } from './missing-skill-icons.js';

const { skills } = globalThis.SunMapProgress || progressData.default;
const symbols = new Set(['pmc', 'experience', 'locked', 'unlocked', 'loyalty', 'standing', 'flea']);

// 设置、识别核对与清单浮窗共用同一组本地图标。只接受白名单里的资源名。
export function profileIcon(id) {
  if (!symbols.has(id) && !Object.hasOwn(skills, id)) return '';
  if (missingSkillIcons.includes(id)) id = 'skill';
  return '<img class="profile-icon" src="app://data/profile-icons/' + id + '.webp" alt="">';
}
