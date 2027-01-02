import { forecastLevel } from './level-progress.js';

const SECTIONS = /^(商人好感|经验值|游戏币|物品|解锁购买配方|解锁交换配方|解锁藏身处制作|解锁商人|技能等级)\s*/;
const ITEM = /<a data-item="([a-f0-9]{24})" href="#">([^<]*)<\/a>\s*(?:<span>\s*(×[^<]*)<\/span>)?/g;
const escapeText = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = n => n.toLocaleString('zh-CN');
const chip = (text) => '<span class="qg-reward-chip">' + text + '</span>';

function xpBar(status, reward) {
  const forecast = forecastLevel(status, reward);
  if (!forecast) return '';
  const { before, after, level } = forecast;
  const pc = p => p.required ? 100 * p.current / p.required : 100;
  const label = (lv,p) => lv + ' 级 ' + (p.required ? pc(p).toFixed(1)+'%' : '满级');
  const start = pc(before);
  const end = level === status.pmcLevel ? pc(after) : 100;
  const track = (current, gain) => '<span class="qg-xp-track"><i style="width:'+current+'%"></i>' +
    '<i style="width:'+gain+'%"></i></span>';
  return '<span class="qg-xp-forecast">预计 ' + label(status.pmcLevel,before) + ' → ' + label(level,after) +
    (after.left ? ' · 还差 '+fmt(after.left)+' 经验升级' : '') + track(start,end-start) +
    (level !== status.pmcLevel && after.required ? track(0,pc(after)) : '') + '</span>';
}

function itemChip(id, name, count, offer, recipe, tab) {
  const attr = name.replaceAll('"', '&quot;');
  const icon = '<button type="button" class="quest-item-icon" data-quest-item="' + id + '" aria-label="查看' + attr +
    '"><img class="qg-reward-icon" alt="" loading="lazy" src="app://data/item-icons/' + id + '-icon.webp"></button>';
  const link = '<a data-item-copy="' + attr + '" href="#">' + name + '</a>';
  const buttons = (recipe || []).map((key,index) =>
    '<button type="button" class="qg-recipe" data-quest-recipe="' + escapeText(key) + '" data-tab="' + tab +
    '">配方' + (recipe.length > 1 ? ' ' + (index + 1) : '') + '</button>').join('');
  return chip(icon + link + (count ? '<span>' + count + '</span>' : '')
    + (offer ? '<span class="qg-reward-offer">' + offer + '</span>' : '') + buttons);
}

/** 本地奖励按模式核对；旧攻略中独有的项目保留，不能用另一模式的奖励填空。 */
export function questRewardsHtml(rewardsHtml, names, { snapshot, taskId, mode, player } = {}) {
  const data = snapshot?.[mode]?.[taskId] || snapshot?.common?.[taskId];
  const groups = new Map();
  const put = (label, html) => groups.set(label, (groups.get(label) || '') + html);
  const items = new Set((data?.baseItems || []).map(id=>'物品'+id));
  for (const [label, values] of Object.entries(data || {})) {
    if (!Array.isArray(values) || label === 'baseItems') continue;
    for (const value of values) {
      if (label === '经验值') put(label, chip('+'+fmt(value)+' EXP') + xpBar(player,value));
      else if (typeof value === 'string') put(label, chip(escapeText(value)));
      else if (/^[a-f0-9]{24}$/i.test(value.id)) {
        const { id, count, detail, recipe } = value;
        items.add((label.startsWith('解锁') ? '解锁' : label)+id);
        const name = escapeText(snapshot.names?.[id] || names?.[id] || '任务物品');
        put(label, itemChip(id, name, count ? '×'+fmt(count) : '', detail && escapeText(detail), recipe,
          label === '解锁交换配方' ? 'barter' : 'craft'));
      }
    }
  }
  // rewardsHtml 已由 fetch-task-guides.js 的富文本白名单清洗。
  for (const part of (rewardsHtml || '').split('<i></i>')) {
    const text = part.trim();
    if (!text || text === '奖励') continue;
    const match = text.match(SECTIONS);
    const label = match?.[1] || '其他';
    const content = text.slice(match?.[0].length || 0);
    if (!content || (data?.[label] && !content.includes('data-item='))) continue;
    let offset = 0;
    for (const item of content.matchAll(ITEM)) {
      const [full, id, title, count] = item;
      const offer = content.slice(offset, item.index).trim();
      offset = item.index + full.length;
      if (items.has((label.startsWith('解锁') ? '解锁' : label)+id)) continue;
      const name = title.trim() === id ? escapeText(names?.[id] || '任务物品') : title;
      put(label,itemChip(id,name,count,offer));
    }
    const rest = content.slice(offset).trim();
    if (rest) {
      const xp = label === '经验值' && Number(rest.match(/\+([\d,]+)/)?.[1].replaceAll(',',''));
      put(label,chip(rest) + (xp ? xpBar(player,xp) : ''));
    }
  }
  const note = data?.reference ? '<div class="qg-reward-label">英文 Wiki 同名任务参考</div>' : '';
  return note + [...groups].map(([label, html])=>'<div class="qg-reward-row"><span class="qg-reward-label">' + label +
    '</span><div class="qg-reward-values">' + html + '</div></div>').join('');
}
