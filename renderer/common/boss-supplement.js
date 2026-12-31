import { wikiButtonsHtml } from './wiki-links.js';
import { findBossDetails } from './boss-wiki-details.js';

// 英文 Wiki 有活动区域，中文 Wiki 有三种单位的装备和血量。作者实测另列，不推算坐标或人数。
const source = 'https://www.bilibili.com/opus/1286383966913298454';
const notes = '护卫可搜身。幻影会补充，击败后消失。作者观察到幻影命中时可能触发受击语音，但不会造成伤害。';
const location = 'End of the Line · 地堡上层';
const parts = ['头部', '胸腔', '胃部', '左手', '右手', '左腿', '右腿', '总血量'];
const labels = ['头部', '胸部', '腹部', '左臂', '右臂', '左腿', '右腿', '总生命值'];

function unitDetails(page, name) {
  const health = Object.fromEntries(page.health);
  const groups = page.sections.flatMap(section => section.gear || []).map(group => ({
    title: group.title,
    items: group.items,
    lines: group.items.map(item => item.name + (item.ammo?.length ? ' · ' + item.ammo.map(a => a.name).join('、') : '')),
  }));
  return { name, hp: parts.map(key => health[key] || '—'), groups };
}

export function buildPovodyrReport(snapshot) {
  const page = findBossDetails(snapshot, 'povodyr');
  if (!page) return null;
  const units = [unitDetails(page, '本体')];
  const related = page.sections.flatMap(section => section.relations || []);
  for (const name of ['护卫', '幻影']) {
    const relation = related.find(r => r.name === page.name + name);
    const id = relation?.path?.match(/^\/boss\/([a-f0-9]{24})$/)?.[1];
    const unit = id && snapshot.entries[id];
    if (unit && unit.name === relation.name) units.push(unitDetails(unit, name));
  }
  return {
    wikiId: page.wikiId, location, units,
    summary: units.map(unit => unit.name + ' ' + unit.hp.at(-1)).join(' · '),
    search: [page.name, '活动 Boss', location, notes, ...units.flatMap(unit =>
      [unit.name, ...unit.groups.flatMap(g => [g.title, ...g.lines])])].join(' '),
  };
}

export function withBossSupplement(rows, report) {
  if (!report) return rows;
  const existing = rows.find(boss => [boss.normalizedName, boss.name, boss.id].some(value =>
    /^(?:boss[-_ ]?)?povodyr$/i.test(String(value || '').trim())));
  if (existing) {
    if (existing.report === report) return rows;
    return rows.map(row => row === existing ? { ...row, report } : row);
  }
  return [...rows, { id: 'bossPovodyr', name: 'Povodyr', normalizedName: 'povodyr',
    maxSpawnChance: null, maps: [], report }];
}

export function povodyrReportHtml(report, escapeHtml, { heading, renderGroup } = {}) {
  const { units, wikiId } = report;
  const body = labels.map((name, index) =>
    '<tr><th>' + name + '</th>' + units.map(unit =>
      '<td class="num">' + escapeHtml(unit.hp[index]) + '</td>').join('') + '</tr>').join('');
  const gear = units.map(unit => {
    const groups = unit.groups.map(renderGroup || (g => '<h4>' + escapeHtml(g.title) + '</h4>' +
      g.lines.map(line => escapeHtml(line)).join('<br>'))).join('');
    return unit.name === '本体' ? groups : '<details><summary>' + unit.name + '装备</summary>' + groups + '</details>';
  }).join('');
  return (heading || '<div class="detail-name">Povodyr</div>') +
    '<div class="detail-note">' + escapeHtml(location) + '。护卫会利用掩体，本体在生活区潜行。</div>' +
    '<div class="detail-actions">' + wikiButtonsHtml({ type: 'boss', id: wikiId, slug: 'povodyr' }, 'link-btn') + '</div>' +
    '<h4>部位生命值</h4><table class="mini-table"><thead><tr><th>部位</th>' +
    units.map(unit => '<th class="num">' + unit.name + '</th>').join('') +
    '</tr></thead><tbody>' + body + '</tbody></table>' +
    '<h4>交战提示 · 中文 Wiki 作者实测</h4>' + escapeHtml(notes) +
    ' <button type="button" class="link-btn" data-act="open-url" data-url="' + escapeHtml(source) + '">作者动态 ↗</button>' +
    '<h4>本体装备与战利品</h4>' + gear;
}
