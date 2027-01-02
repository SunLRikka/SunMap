const directory = 'app://data/trader-portraits/';
export function mascotActive(config) {
  return config?.mascotBossUnlocked === true && config.mascotPaused !== true;
}

export function traderPortraitUrl(slug) {
  return /^(?!chibi-)[a-z]+(?:-[a-z]+)*$/.test(slug||'') && slug!=='survivor' ? directory+slug+'.webp' : '';
}
