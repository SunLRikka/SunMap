'use strict';
// 资料库列出所有可能用途，F3 只看当前档案所选路线中尚未完成的步骤。
(function () {
  function buildStoryItems(data, branches) {
    const result = new Map();
    for (const sl of data?.storylines || []) {
      const variants = branches?.variants?.[sl.id] || [];
      const pages = [sl, ...variants];
      const conditions = pages.map(page => page.when || {});
      for (const [page, entry] of pages.entries()) {
        for (const step of entry.steps || []) {
          if (!step.objId || !step.title) continue;
          for (const item of step.items || []) {
            if (!item.id || !item.name) continue;
            if (!result.has(item.id)) {
              const stub = { id: item.id, name: item.name, types: ['quest'], storyOnly: true,
                icon: item.id + '-icon.webp', grid: item.id + '-grid.webp',
                storyUses: [], fleaAllowed: false };
              if (item.name === '坠毁飞机的飞行记录仪') {
                stub.short = '飞行记录仪';
                stub.nameEn = "Crashed plane's flight recorder";
              }
              result.set(item.id, stub);
            }
            const uses = result.get(item.id).storyUses;
            const key = sl.id + ':' + step.objId;
            let use = uses.find(u => u.key === key && u.count === item.count && u.title === step.title);
            if (!use) {
              const maps = [...new Set((step.maps || [step.map]).map(m => m?.mapName).filter(Boolean))];
              use = { key, name: sl.name, title: step.title, count: item.count, maps, conditions, pages: [] };
              uses.push(use);
            }
            if (!use.pages.includes(page)) use.pages.push(page);
          }
        }
      }
    }
    return result;
  }

  async function loadStoryItems(read) {
    const [data, branches] = await Promise.all(['storylines.json', 'storylines-branches.json']
      .map(file => read(file).catch(() => null)));
    return buildStoryItems(data, branches);
  }

  function pendingStoryUses(item, config, mode) {
    if (!item?.storyUses?.length) return [];
    const profile = config?.byMode && Object.keys(config.byMode).length ? config.byMode[mode] : config;
    return item.storyUses.filter(use => {
      if (profile?.checked?.includes(use.key)) return false;
      let page = 0, score = -1;
      // 与剧情面板一致，优先最具体的匹配分支，没有选择时回退到默认页。
      for (let i = 1; i < use.conditions.length; i++) {
        const when = Object.entries(use.conditions[i]);
        if (when.length > score && when.every(([key, value]) => profile?.choices?.[key] === value)) {
          page = i;
          score = when.length;
        }
      }
      return use.pages.includes(page);
    });
  }

  const api = { buildStoryItems, loadStoryItems, pendingStoryUses };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapStoryItems = api;
})();
