'use strict';
const { skills, levels } = require('../renderer/common/progress-data');
const { skillXpTarget } = require('../renderer/common/player-state');
const names = Object.entries(skills).sort((a,b) => b[1].length-a[1].length);

function parsePlayerProgress({ lines, width, height }) {
  if (!Array.isArray(lines) || !width || !height) return null;
  const points = lines.flatMap(line => {
    if (typeof line?.text !== 'string' || line.box?.length !== 4 || !line.box.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return [];
    const x = line.box[0][0]/width, y = line.box[0][1]/height;
    return [{ x,y,text:line.text.normalize('NFKC').replace(/\s/g,'') }];
  });
  const header = points.filter(p => p.y < .25).map(p => p.text).join('');
  const xp = Number(/(?:当前经验值?|CurrentEXP(?:erience)?):?([\d,]+)/i.exec(header)?.[1]?.replaceAll(',',''));
  const left = Number(/(?:剩余经验值?|RemainingEXP(?:erience)?):?([\d,]+)/i.exec(header)?.[1]?.replaceAll(',',''));
  if (!Number.isSafeInteger(xp) || !Number.isSafeInteger(left)) return null;
  let sum = 0;
  const level = levels.findIndex(delta => (sum += delta) > xp);
  const verified = level > 0 && sum === xp + left;
  const rows = {};
  for (const p of points) {
    if (p.y < .22) continue;
    const id = names.find(([,label]) => p.text === label || p.text.length === label.length+1 && p.text.endsWith(label))?.[0];
    if (!id) continue;
    // 名称与数值分行，左右两栏的进度数字紧贴相邻栏的等级徽章，只匹配同一栏的分数。
    const nearby = points.filter(q => q.y-p.y > .025 && q.y-p.y < .095);
    const lv = nearby.find(q => Math.abs(q.x-p.x)<.045 && /^等级:?\d{1,2}$/.test(q.text));
    const progress = nearby.find(q => q.x-p.x > .17 && q.x-p.x < .41 && /^\d+(?:[.,]\d+)?\/\d+$/.test(q.text));
    if (!lv || !progress || Math.abs(lv.y-progress.y)>.025) continue;
    const n = Number(lv.text.match(/\d+/)[0]);
    const [current, max] = progress.text.replace(',','.').split('/').map(Number);
    if (current <= max && max === skillXpTarget(n)) rows[id] = { level:n, xp:current };
  }
  if (!verified && !Object.keys(rows).length) return null;
  return { pmcLevel:verified ? level : null, ...(verified ? { pmcXp:xp } : {}), skills:rows, traders:[] };
}
module.exports = { parsePlayerProgress };
