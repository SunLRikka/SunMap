const directory = 'app://data/trader-portraits/';
let traderCostume = false;

export function mascotActive(config) {
  return config?.mascotBossUnlocked === true && config.mascotPaused !== true;
}

export function traderPortraitUrl(slug) {
  // 幸存者只有换装立绘，普通模式沿用无头像的任务样式。
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(slug || '') || (slug === 'survivor' && !traderCostume)) return '';
  return directory + (traderCostume ? 'cos_' + slug + '.svg' : slug + '.webp');
}

// 各窗口各自保留开关。只更新已经挂载的商人图片，避免重建任务表或覆盖角色页的编辑草稿。
export function syncTraderCostume(config, root, cachedEditor) {
  if (!config) return;
  const enabled = mascotActive(config) && config.mascotTrader === true;
  if (enabled === traderCostume) return;
  traderCostume = enabled;
  for (const scope of [root, !cachedEditor?.isConnected && cachedEditor]) {
    if (!scope) continue;
    for (const img of scope.querySelectorAll('img[src^="' + directory + '"]')) {
      const slug = img.getAttribute('src').slice(directory.length).match(/^(?:cos_)?([a-z-]+)\.(?:webp|svg)$/)?.[1];
      const url = traderPortraitUrl(slug);
      if (url && img.src !== url) img.src = url;
    }
  }
}
