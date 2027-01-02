import { itemPages, skillPages, taskPages } from './wiki-pages.js';

const zhSite = 'https://www.eftarkov.com';
const enSite = 'https://escapefromtarkov.fandom.com/wiki/';
const categories = {
  boss: ['boss', 'Bosses'], task: ['task', 'Quests'], item: ['item', 'Loot'],
  story: ['storyline', 'Story_chapters'],
  key: ['item', 'Keys_%26_Intel'], map: ['map', 'Maps'], skill: ['skill', 'Character_skills'],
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
    if (url.protocol !== 'https:' || url.username || url.password || !hosts.includes(url.host) ||
        !pattern.test(url.pathname)) return null;
    if (url.hostname === 'escapefromtarkov.fandom.com') {
      const title = decodeURIComponent(url.pathname.slice(6)).replaceAll('_', ' ').trim();
      if (!title || /^(?:Special|File|User|Template|Talk|Category|MediaWiki):/i.test(title) ||
          /[\p{Cc}\\<>]/u.test(title)) return null;
      // 丢弃编辑、预览和追踪参数，保留攻略条目的位置锚点。
      url.search = '';
    }
    return url.href;
  } catch {}
  return null;
}

// 刷新筛选会重建数百个任务名。按任务对象缓存提示，补录或转生信息改变时重新解析。
const taskHints = new WeakMap();
export function taskWikiHint(task, provisional = task.wikiBrief?.provisional) {
  const prev = taskHints.get(task);
  if (prev && prev.id === task.id && prev.wiki === task.wiki && prev.provisional === provisional &&
      prev.nameEn === task.nameEn && prev.original === task.wikiBrief?.original && prev.stage === task.prestigeStage) return prev.text;
  const text = wikiLinks(taskWikiOptions(task, provisional)).filter(l => !l.fallback).map(l => l.url).join('\n');
  taskHints.set(task, { id:task.id, wiki:task.wiki, provisional, nameEn:task.nameEn,
    original:task.wikiBrief?.original, stage:task.prestigeStage, text });
  return text;
}

export function taskWikiOptions(task, provisional = task.wikiBrief?.provisional) {
  return { type: 'task', id: provisional ? null : task.id, en: task.wiki, taskId: task.id,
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

export function wikiLinks({ type = 'map', id, taskId, slug, zh, en, nameEn, original, prestigeStage, sourcesOnly = false } = {}) {
  const [zhPath, enPage] = categories[type] || categories.map;
  const suppliedZh = detailUrl(zh, ['www.eftarkov.com', 'eftarkov.com'], /^\/(?:boss|task|item|map|storyline)\/[^/]+/);
  const suppliedEn = detailUrl(en, ['escapefromtarkov.fandom.com'], /^\/wiki\/[^/]+/);
  const keyedZh = zhPath !== 'map' && /^[a-f0-9]{24}$/i.test(id) ? zhSite + '/' + zhPath + '/' + id : null;
  const bossPage = type === 'boss' && Object.hasOwn(bossPages, slug) ? enSite + bossPages[slug] : null;
  const zhDetail = type === 'goon' ? zhSite + '/goon?mode=pve' : suppliedZh || keyedZh;
  const storyPage = type === 'story' && Object.hasOwn(storyPages, id) ? enSite + storyPages[id] : null;
  const pages = type === 'task' ? taskPages : type === 'skill' ? skillPages :
    type === 'key' || type === 'item' ? itemPages : null;
  const key = type === 'task' ? taskId || id : id;
  const mapped = pages && Object.hasOwn(pages, key) && enSite + encodeURIComponent(pages[key].replaceAll(' ', '_'));
  const enDetail = type === 'goon' ? enSite + bossPages['the-goons'] : mapped || suppliedEn || bossPage || storyPage ||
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
