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
              // 快照没有独立的交付和带勾字段。只认物品步骤中明确的交付，排除开锁、阅读、拾取和现金。
              if (step.kind === 'item' && /上交|交给|交付/.test(step.title) && !step.title.includes('现金')) {
                use.delivery = { fir: /战局[中内](?:找到|获取|带出)/.test(step.title) };
              }
              uses.push(use);
            }
            if (!use.pages.includes(page)) use.pages.push(page);
          }
        }
      }
    }
    return result;
  }

  // 任务道具没有市场记录。和剧情补充表一起按 ID 查询，不把它们写进交易/配方快照。
  async function loadStoryItems(read) {
    const [data, branches, tasks, stats] = await Promise.all([
      'storylines.json', 'storylines-branches.json', 'task-items.json', 'story-item-stats.json']
      .map(file => read(file).catch(() => null)));
    const result = buildStoryItems(data, branches);
    for (const [id, item] of result) {
      if (stats?.[id]) Object.assign(item, stats[id]);
    }
    for (const [id, item] of Object.entries(tasks?.items || {})) {
      if (!/^[a-f0-9]{24}$/.test(id) || !item?.name) continue;
      const uses = result.get(id)?.storyUses;
      const icon = item.icon === id + '.webp' ? item.icon : id + '-icon.webp';
      result.set(id, { ...item, id, icon, grid: icon, taskOnly: true, types: ['quest'],
        fleaAllowed: false, categoryName: '任务物品', storyUses: uses || [] });
    }
    return result;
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
