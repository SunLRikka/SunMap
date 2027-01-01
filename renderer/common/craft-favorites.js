'use strict';

// 资料库和仓库共用匹配规则。只存配方身份，每次从当前快照取实际消耗量。
(function () {
  function craftOutput(recipe) {
    const output = (recipe.reward || []).map(r => r.item).sort();
    return JSON.stringify([recipe.stationId, output]);
  }
  function craftRef(recipe) {
    const inputs = (recipe.require || []).map(r => [r.item, r.count, !!r.tool]).sort();
    return { id: recipe.id || '', output: craftOutput(recipe), inputs: JSON.stringify(inputs) };
  }

  function uniqueIndex(recipes, keyOf) {
    const index = new Map();
    for (const recipe of recipes) {
      const key = keyOf(recipe);
      if (key) index.set(key, index.has(key) ? null : recipe);
    }
    return index;
  }
  function favoriteMatches(crafts, scope, saved) {
    const matches = new Map();
    if (!saved?.length) return matches;
    const recipes = crafts.filter(r => !r.mode || r.mode === scope);
    const byId = uniqueIndex(recipes, r => r.id);
    let byFormula;
    for (const ref of saved) {
      let recipe = byId.get(ref.id);
      // 同一设施有多种配方产出同一物品。只有 ID 失效才比对用料，且只接受唯一匹配。
      if (!recipe || craftOutput(recipe) !== ref.output) {
        byFormula ||= uniqueIndex(recipes, r => {
          const key = craftRef(r);
          return key.output + key.inputs;
        });
        recipe = byFormula.get(ref.output + ref.inputs);
      }
      if (!recipe) continue;
      if (!matches.has(recipe)) matches.set(recipe, new Set());
      matches.get(recipe).add(ref);
    }
    return matches;
  }

  function toggleFavorite(crafts, scope, saved, recipe) {
    const old = favoriteMatches(crafts, scope, saved).get(recipe);
    return old ? saved.filter(ref => !old.has(ref)) : [...saved, craftRef(recipe)];
  }

  const api = { favoriteMatches, toggleFavorite };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapCraftFavorites = api;
})();
