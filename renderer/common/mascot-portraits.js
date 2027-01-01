const directory = 'app://data/trader-portraits/';
let traderCostume = false;
// 仅在随包提供整套商人贴纸时开放画风选择。
export const chibiInstalled = true;
let chibi = false;

export function traderPortraitSlug(url) {
  if (!url?.startsWith(directory)) return '';
  const name = url.slice(directory.length);
  const slug = name.match(/^cos_([a-z]+(?:-[a-z]+)*)\.svg$/)?.[1] ||
    name.match(/^(?:chibi-)?([a-z]+(?:-[a-z]+)*)\.webp$/)?.[1] || '';
  return slug.startsWith('chibi-') ? '' : slug;
}

export function mascotActive(config) {
  return config?.mascotBossUnlocked === true && config.mascotPaused !== true;
}

export function traderPortraitUrl(slug) {
  // 幸存者只有换装立绘，普通模式沿用无头像的任务样式。
  if (!/^(?!chibi-)[a-z]+(?:-[a-z]+)*$/.test(slug || '') || (slug === 'survivor' && !traderCostume)) return '';
  if (traderCostume && chibi) return directory + 'chibi-' + slug + '.webp';
  return directory + (traderCostume ? 'cos_' + slug + '.svg' : slug + '.webp');
}

// 各窗口各自保留开关。只更新已经挂载的商人图片，避免重建任务表或覆盖角色页的编辑草稿。
export function syncTraderCostume(config, root, cachedEditor) {
  if (!config) return;
  const enabled = mascotActive(config) && config.mascotTrader === true;
  const next = enabled && chibiInstalled && config.mascotTraderStyle !== 'vector';
  if (enabled === traderCostume && next === chibi) return;
  chibi = next;
  traderCostume = enabled;
  for (const scope of [root, !cachedEditor?.isConnected && cachedEditor]) {
    if (!scope) continue;
    for (const img of scope.querySelectorAll('img[src^="' + directory + '"]')) {
      const slug = traderPortraitSlug(img.getAttribute('src'));
      const url = traderPortraitUrl(slug);
      if (url && img.src !== url) img.src = url;
    }
  }
}
