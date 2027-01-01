const zhSite = 'https://www.eftarkov.com';
const enSite = 'https://escapefromtarkov.fandom.com/wiki/';
const categories = {
  boss: ['boss', 'Bosses'], task: ['task', 'Quests'], item: ['item', 'Loot'],
  story: ['storyline', 'Story_chapters'],
  key: ['item', 'Keys_%26_Intel'], map: ['map', 'Locations'], skill: ['skill', 'Character_skills'],
};
const bossPages = {
  reshala: 'Reshala', knight: 'Knight', 'cultist-priest': 'Cultists', cultists: 'Cultists',
  'big-pipe': 'Big_Pipe', birdeye: 'Birdeye', 'the-goons': 'The_Goons',
  glukhar: 'Glukhar', partisan: 'Partisan', rogue: 'Rogues', raider: 'Scav_Raiders',
  killa: 'Killa', tagilla: 'Tagilla', shturman: 'Shturman', sanitar: 'Sanitar',
  kaban: 'Kaban', kollontay: 'Kollontay', zryachiy: 'Zryachiy', povodyr: 'Povodyr',
};
// 剧情快照只有本地标题。用章节 ID 区分同名的剧情和地图（尤其是 The Labyrinth）。
const storyPages = {
  '68cbd33676fe74b1e80bfd91': 'Tour',
  '68cbcdc4c964ab83cc0c928e': 'Falling_Skies',
  '6900927ab7d28358f80b9421': 'The_Unheard',
  '68e784b7fa3f1fa3770094ba': 'Blue_Fire',
  '6903d779fdfc4078740a4bd0': 'They_Are_Already_Here',
  '69052e18e680c2d3e3034d3a': 'Accidental_Witness',
  '68e3a35002661eb2d30ce387': 'The_Labyrinth_(story_chapter)',
  '68da36cf7cff54fc6109874a': 'Batya',
  '69d38381cea4b428690ea1d9': 'Boreas',
  '68da33fe00868edcb6025ac4': 'The_Ticket',
};

function detailUrl(raw, hosts, pattern) {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password &&
        hosts.includes(url.host) && pattern.test(url.pathname)) return url.href;
  } catch {}
  return null;
}

export function taskWikiOptions(task, provisional = task.wikiBrief?.provisional) {
  return { type: 'task', id: provisional ? null : task.id, en: task.wiki,
    nameEn: task.nameEn, original: task.wikiBrief?.original, prestigeStage: task.prestigeStage };
}

function taskPage(name, prestigeStage) {
  if (typeof name !== 'string') return null;
  // 补录里的模式尾注不属于英文页名。taskOriginal 在缺英文时会返回中文名，不能拿它拼链接。
  let title = name.trim().replace(/\s*\[(?:PVE ZONE|Season PvP)\]$/i, '');
  if (!/[a-z]/i.test(title) || /[\p{Script=Han}\p{Cc}\p{Cs}:\\<>{}|\[\]]/u.test(title) || title.includes('//')) return null;
  if (title === 'New Beginning' && Number.isInteger(prestigeStage) && prestigeStage > 0) {
    title += ' (Prestige ' + prestigeStage + ')';
  }
  return enSite + encodeURIComponent(title.replace(/\s+/g, '_'));
}

export function wikiLinks({ type = 'map', id, slug, zh, en, nameEn, original, prestigeStage, sourcesOnly = false } = {}) {
  const [zhPath, enPage] = categories[type] || categories.map;
  const suppliedZh = detailUrl(zh, ['www.eftarkov.com', 'eftarkov.com'], /^\/(?:boss|task|item|map|storyline)\/[^/]+/);
  const suppliedEn = detailUrl(en, ['escapefromtarkov.fandom.com'], /^\/wiki\/[^/]+/);
  const keyedZh = zhPath !== 'map' && /^[a-f0-9]{24}$/i.test(id) ? zhSite + '/' + zhPath + '/' + id : null;
  const bossPage = type === 'boss' && Object.hasOwn(bossPages, slug) ? enSite + bossPages[slug] : null;
  const zhDetail = type === 'goon' ? zhSite + '/goon?mode=pve' : suppliedZh || keyedZh;
  const storyPage = type === 'story' && Object.hasOwn(storyPages, id) ? enSite + storyPages[id] : null;
  const enDetail = type === 'goon' ? enSite + bossPages['the-goons'] : suppliedEn || bossPage || storyPage ||
    (type === 'task' && (taskPage(nameEn, prestigeStage) || taskPage(original, prestigeStage)));
  return [
    { label: '中文 Wiki', url: zhDetail || zhSite + '/' + zhPath, fallback: !zhDetail },
    { label: '英文 Wiki', url: enDetail || enSite + enPage, fallback: !enDetail },
  ].filter(link => !sourcesOnly || !link.fallback);
}

export function wikiButtonsHtml(input, className = 'wiki-link') {
  return wikiLinks(input).map(({ label, url, fallback }) =>
    '<button type="button" class="' + className + '" data-act="open-url" data-url="' +
    url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;') + '"' +
    (fallback ? ' title="暂无可靠的详情链接，打开分类页"' : '') + '>' +
    label + (fallback ? '（分类）' : '') + '</button>').join('');
}

export function appendWikiButtons(container, input, openExternal, doc = container.ownerDocument) {
  const holder = doc.createElement('span');
  holder.className = 'wiki-links';
  for (const { label, url, fallback } of wikiLinks(input)) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'wiki-link';
    button.dataset.url = url;
    button.textContent = label + (fallback ? '（分类）' : '');
    if (fallback) button.title = '暂无可靠的详情链接，打开分类页';
    button.addEventListener('click', () => openExternal(url));
    holder.append(button);
  }
  container.append(holder);
}
