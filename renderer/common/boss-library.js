import { bossCostume, bossKey } from './boss-costume.js';
import { sentryGear, bossWeapons } from './boss-gear.js';
import { findBossDetails } from './boss-wiki-details.js';
import { withBossSupplement, povodyrReportHtml } from './boss-supplement.js';
import { wikiButtonsHtml } from './wiki-links.js';

// 上游刷新表会随活动移除整行，保留已收录的资料和头像，不从旧 Wiki 推断当前刷新概率。
const references = [
  ['bossKolontay', 'kollontay'], ['gifter', 'santa-claus'], ['followerBirdEye', 'birdeye'],
  ['followerBigPipe', 'big-pipe'], ['bossKillaAgro', 'vengeful-killa'], ['blackDivision', 'black-div'],
];

export function libraryBossRows(list, snapshot, povodyr) {
  const rows = withBossSupplement(list, povodyr).map(b => ({
    ...b, page: findBossDetails(snapshot, b.normalizedName, null, b.maps?.[0]?.mapKey),
  }));
  for (const [portrait, slug] of references) {
    const page = findBossDetails(snapshot, slug);
    if (!page || rows.some(b => b.page?.wikiId === page.wikiId)) continue;
    rows.push({ id: page.wikiId, normalizedName: slug, name: page.name, page, portrait,
      maps: [], maxSpawnChance: null });
  }
  return rows;
}

export function bossPortrait(boss, costumes, escapeHtml, hero = false) {
  const slug = boss.normalizedName;
  const costume = costumes && bossKey(slug);
  const portrait = boss.portrait || boss.id;
  const file = portrait === 'gifter' ? 'gifter.png' : portrait + '.webp';
  const thumb = costume ? 'app://data/icons/' + bossCostume(slug) : 'app://data/boss-portraits/' + file;
  // 矢量图可直接放大。只有位图要为详情加载大图，加载失败时退回同一人物的缩略图。
  const src = costume && hero && !thumb.endsWith('.svg') ? 'app://data/boss-portraits/cos_' + costume + '.webp' : thumb;
  return '<img class="' + (hero ? 'boss-hero' : 'thumb') + '" src="' + escapeHtml(src) + '"' +
    (src === thumb ? '' : ' data-fallback="' + escapeHtml(thumb) + '"') +
    (hero ? '' : ' loading="lazy"') + (costume ? ' title="中键放大"' : '') +
    ' alt="' + escapeHtml((costume ? '林瞳阳 · ' : '') + boss.name) + '" />';
}

function gearItem(entry, { itemById, itemIconHtml, escapeHtml }) {
  const id = entry.path?.match(/^\/item\/([a-f0-9]{24})$/)?.[1];
  const item = id && itemById(id);
  const name = escapeHtml(entry.name || item?.name || '未收录');
  if (item) {
    return '<button type="button" class="boss-item" data-act="item-detail" data-id="' + id +
      '" title="查看物品详情">' + itemIconHtml(item) + '<span data-item-copy="'+escapeHtml(item.name || entry.name)+'">' + name + '</span></button>';
  }
  // 不能跳转到不存在的行情行。专用武器在本页展开资料，其余缺失项保留可核验的 Wiki 入口。
  const weapon = bossWeapons[id];
  const symbol = weapon ? '<img class="thumb" src="app://renderer/common/boss-' + weapon.symbol +
    '.svg" alt="武器示意图" />' : '';
  return '<details class="boss-exclusive"><summary>' + symbol + name + '</summary>' +
    (weapon ? '<div class="detail-note">武器示意图 · SPT 资料</div>' + escapeHtml(weapon.description) : '') +
    '<div class="detail-actions">' + wikiButtonsHtml({ type: 'item', id }, 'link-btn') + '</div></details>';
}

function gearGroup(group, options) {
  const weapons = group.items.some(item => item.ammo?.length);
  const cards = group.items.map(item => {
    const card = gearItem(item, options);
    if (!weapons) return card;
    const ammo = (item.ammo || []).map(round => gearItem(round, options)).join('');
    return '<div class="boss-gun">' + card + (ammo ? '<div class="boss-rounds">' + ammo + '</div>' : '') + '</div>';
  }).join('');
  return '<h4>' + options.escapeHtml(group.title) + '</h4><div class="boss-items">' + cards + '</div>';
}

export function bossDetailHtml(boss, name, options) {
  const { escapeHtml, costumes, mapLinks } = options;
  const { page, normalizedName: slug } = boss;
  const sections = page?.sections || [];
  const title = '<div class="detail-title">' + bossPortrait(boss, costumes, escapeHtml, true) +
    '<div><div class="detail-name">' + escapeHtml(name) + '</div>';
  const renderGroup = g => gearGroup(g, options);
  if (boss.report) {
    return povodyrReportHtml(boss.report, escapeHtml, { heading: title + '</div></div>', renderGroup });
  }
  const health = page?.health || [];
  const total = health.find(([key]) => key === '总血量')?.[1];
  let html = title + (total ? '<div class="boss-hp">总生命值 ' + escapeHtml(total) + '</div>' : '') +
    '<div class="detail-actions">' + wikiButtonsHtml({ type: 'boss', id: page?.wikiId, slug }, 'link-btn') +
    '</div>' + (mapLinks || '') + '</div></div>';
  if (health.length) {
    html += '<h4>部位生命值</h4><dl class="boss-health">' +
      health.filter(([part]) => part !== '总血量').map(([part, value]) =>
        '<div><dt>' + escapeHtml(part) + '</dt><dd>' + escapeHtml(value) + '</dd></div>').join('') + '</dl>';
  }
  const spawns = sections.flatMap(s => s.spawns || []);
  if (spawns.length) {
    html += '<h4>活动区域 · 中文 Wiki</h4>' + spawns.map(spawn =>
      '<div><b>' + escapeHtml(spawn.name) + '</b>　' +
      (spawn.facts || []).map(([key, value]) => escapeHtml(key + ' ' + value)).join(' · ') + '</div>').join('');
  }
  const relations = sections.flatMap(s => s.relations || []);
  if (relations.length) html += '<div class="detail-note">相关角色　' + escapeHtml(relations.map(r => r.name).join('、')) + '</div>';
  const tasks = sections.flatMap(s => s.tasks || []);
  if (tasks.length) html += '<h4>相关任务</h4>' + tasks.map(task => {
    const id = task.path?.match(/^\/task\/([a-f0-9]{24})$/)?.[1];
    if (!id) return escapeHtml(task.name);
    return '<button type="button" class="tag requirement-link" data-act="map-detail" data-kind="task" data-id="' +
      id + '">' + escapeHtml(task.name) + ' ↗</button>';
  }).join(' ');
  const groups = sections.flatMap(s => s.gear || []);
  if (groups.length) {
    html += '<div class="detail-note">装备和战利品来自中文 Wiki 快照，点击物品查看详情。枪械下方列出对应弹药。</div>' +
      groups.map(renderGroup).join('');
  } else if (slug === 'af') {
    html += '<div class="detail-note">装备来自 SPT 守军候选池，供参考。实际携带物品可能不同。</div>' +
      sentryGear.map(renderGroup).join('');
  } else {
    html += '<div class="detail-note">暂未收录装备资料。</div>';
  }
  return html;
}
