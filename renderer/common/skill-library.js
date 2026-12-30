import { skillRecords, skillBoosts } from './skill-records.js';
import { skillInfo, skillProgress } from './skill-catalog.js';
import { profileIcon } from './profile-icons.js';
import { wikiButtonsHtml } from './wiki-links.js';
import * as progress from './progress-data.js';

const { skills } = globalThis.SunMapProgress || progress.default;
const categories = { physical:'生理', combat:'战斗', practical:'实用', mental:'精神', other:'其他条目' };
const ids = Object.keys(skillRecords);
const other = Object.keys(skills).filter(id => !Object.hasOwn(skillRecords, id));
const text = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

export function matchSkills(query, category, selected) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  // 旧档案里的占位技能可精确跳转或按名称搜索，不混入 Wiki 的四类常规技能。
  const extras = words.length ? other : other.filter(id => id === selected);
  return [...ids, ...extras].map(skillInfo).filter(row => {
    if (category && row.category !== category) return false;
    const searchable = [row.name, row.id, row.keywords, categories[row.category], row.description, row.training].join(' ').toLowerCase();
    return words.every(word => searchable.includes(word));
  });
}

function meter(skill, value, detail = false) {
  const { level, xp } = value || {};
  const bar = skillProgress(level, xp);
  const levelText = bar?.elite ? '精英 · 51 级' : level != null ? level + ' 级' : xp != null ? '等级待录入' : '未录入';
  const count = bar?.elite ? '' : bar ? bar.current + ' / ' + bar.target : xp != null ? '经验 ' + xp : level != null ? '经验待核对' : '';
  return '<span class="sk-values"><span>' + text(levelText) + '</span><span>' + text(count) + '</span></span>' +
    (bar ? '<progress aria-label="' + text(skill.name) + '经验" max="' + bar.target + '" value="' + bar.current + '"></progress>' : '') +
    (detail && bar && !bar.elite ? '<small>还差 ' + bar.left + ' 点升至 ' + (level + 1) + ' 级</small>' : '');
}

export function skillListHtml(rows, category, selected, values) {
  const filter = (id, label) => '<button type="button" data-act="skill" data-skill-filter="' + id + '" aria-pressed="' +
    (id === category) + '">' + label + '</button>';
  let html = '<div class="sk-filters">' + filter('', '全部') +
    Object.keys(categories).filter(id => id !== 'other').map(id => filter(id, categories[id])).join('') +
    '<span class="muted">' + rows.length + ' 项</span></div>';
  if (!rows.length) return html + '<div class="placeholder">没有匹配的技能，试试其他关键词或分类。</div>';
  for (const [id, label] of Object.entries(categories)) {
    const group = rows.filter(row => (row.category || 'other') === id);
    if (!group.length) continue;
    html += '<section class="sk-section"><h3>' + label + ' <small>' + group.length + '</small></h3><div class="sk-grid">';
    for (const s of group) {
      html += '<button type="button" class="sk-card" data-act="skill" data-skill-id="' + text(s.id) + '" aria-pressed="' +
        (selected === s.id) + '" title="' + text(s.description || s.name) + '">' +
        profileIcon(s.id) + '<span><strong>' + text(s.name) + '</strong>' + meter(s, values?.[s.id]) + '</span></button>';
    }
    html += '</div></section>';
  }
  return html;
}

function boostDescription({ module, stage, percent }) {
  if (module === 'defective-wall') return '2–5 级每级 ' + percent + '%，6 级解除惩罚';
  if (module === 'hall-of-fame') return '放入敌对阵营狗牌，按数量和等级加成';
  return stage + ' 级 · +' + percent + '%' + (module === 'air-filtering-unit' ? '，需装入 FP-100' : '');
}

export function skillDetailHtml(s, context, tasks, names) {
  const value = context?.playerStatus?.skills?.[s.id];
  const done = new Set(context?.doneTaskIds);
  const header = '<div class="detail-title">' + profileIcon(s.id) + '<div><div class="detail-name">' + text(s.name) +
    '</div><div class="detail-sub">' + categories[s.category || 'other'] + ' · ' + text(s.keywords || s.id) + '</div></div></div>';
  const sections = [];
  const section = (label, html) => { if (html) sections.push('<h4>' + label + '</h4>' + html); };
  const facility = (module, label) => '<button type="button" class="sk-ref" data-act="skill" data-skill-module="' + text(module) + '"><span>' +
    text(names[module] || module) + ' ↗</span><small>' + text(label) + '</small></button>';
  const task = (id, label) => {
    const row = tasks?.get(id);
    if (!row) return '';
    return '<button type="button" class="sk-ref" data-act="map-detail" data-kind="task" data-id="' + text(id) + '"><span>' +
      text(row.name) + ' ↗</span><small>' + (done.has(id) ? '已完成' : text(label)) + '</small></button>';
  };
  section('提升方式', text(s.training));
  section('藏身处训练加成', (skillBoosts[s.category] || []).map(b => facility(b.module, boostDescription(b))).join(''));
  section('等级要求', [
    ...(s.facilities || []).map(r => facility(r.module, r.stage + ' 级设施 · 需要' + s.name + ' ' + r.level + ' 级')),
    ...(s.requirements || []).map(r => task(r.taskId, '需要' + s.name + ' ' + r.level + ' 级')),
  ].join(''));
  section('奖励此技能的任务', (s.rewards || []).map(id => task(id, '技能奖励')).join(''));
  return '<article class="sk-detail" data-skill-detail="' + text(s.id) + '">' + header +
    '<p>' + text(s.description || '标准档案和中文 Wiki 技能目录未列出此项，暂无可核实的解锁条件。') + '</p>' +
    '<div class="sk-status"><div>' + meter(s, value, true) +
    '</div><button type="button" data-act="skill" data-skill-edit="' + text(s.id) + '">编辑进度</button></div>' +
    sections.join('') +
    (s.category ? '<details class="sk-rules"><summary>升级规则与资料来源</summary>' +
      '<p>从 0 级升到 1 级需 10 点，每级多 10 点，9 级起每级需 100 点，51 级达到精英。连续训练有疲劳衰减，约 200 秒未获得该技能经验后恢复。</p>' +
      '<p>分类来自中文 Wiki。技能说明、训练方式和任务、设施关联来自本地 SPT 静态资料，实际要求可能随版本变化。</p></details>' : '') +
    '<div class="detail-actions">' + wikiButtonsHtml({type:'skill', id:s.wikiId}, 'link-btn') + '</div></article>';
}
