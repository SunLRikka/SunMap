'use strict';
const { skills, levels } = require('../renderer/common/progress-data');
const { skillXpTarget } = require('../renderer/common/player-state');
const names = Object.entries(skills).sort((a,b) => b[1].length-a[1].length);

// “总览”同时出现在多个角色分页。经验分类统计能把总览正文和顶部导航区分开。
function isPlayerOverview(text) {
  const s = String(text || '').normalize('NFKC').replace(/\s/g, '');
  return /总览|概览/.test(s) &&
    ['击杀经验', '掠夺经验', '治疗经验', '幸存经验'].filter(label => s.includes(label)).length >= 2;
}

function overviewProgress(points) {
  // 角色总览没有技能页的“剩余经验”。只读左上等级徽章和左下 EXP 同行的数字，
  // 再对照等级表，避免取到右侧的战局数、击杀数或分项经验。
  const badges = points.filter(p => p.x < .12 && p.y > .04 && p.y < .15 && /^\d{1,2}$/.test(p.text));
  const tags = points.filter(p => p.x < .25 && p.y > .78 && p.y < .91 && /^EXP:?[\d,]*$/i.test(p.text));
  if (badges.length !== 1 || tags.length !== 1) return null;
  const tag = tags[0], level = Number(badges[0].text);
  const parts = points.filter(p => p.x > tag.x && p.x - tag.x < .12 && Math.abs(p.y-tag.y) < .015 &&
    /^\d[\d,]*$/.test(p.text)).sort((a,b) => a.x - b.x);
  const digits = tag.text.replace(/^EXP:?/i, '') + parts.map(p => p.text).join('');
  if (!/^(?:\d{1,10}|\d{1,3}(?:,\d{3}){1,3})$/.test(digits)) return null;
  const xp = Number(digits.replaceAll(',', ''));
  const start = levels.slice(0, level).reduce((sum, delta) => sum + delta, 0);
  // 等级表记录升到下一级所需的增量，满级只有累计经验下限。
  if (!level || level > levels.length || xp > 1e9 || xp < start ||
      (level < levels.length && xp >= start + levels[level])) return null;
  return { pmcLevel:level, pmcXp:xp, skills:{}, traders:[] };
}

function parsePlayerProgress({ lines, width, height }) {
  if (!Array.isArray(lines) || !width || !height) return null;
  const points = lines.flatMap(line => {
    if (typeof line?.text !== 'string' || line.box?.length !== 4 || !line.box.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return [];
    const x = line.box[0][0]/width, y = line.box[0][1]/height;
    return [{ x,y,text:line.text.normalize('NFKC').replace(/\s/g,'') }];
  });
  if (isPlayerOverview(points.map(p => p.text).join(''))) return overviewProgress(points);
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
module.exports = { isPlayerOverview, parsePlayerProgress };
