'use strict';

const { blockedOnFlea } = require('../renderer/common/flea-market');

const priority = { fir:0, scarce:1, optional:2 };

function recipeStep(source, signature, batches = 1) {
  const offer = source.offers.get(signature)?.[0];
  return { recipeId:offer?.recipeId, taskIds:offer?.taskUnlock, vendor:source.vendor,
    level:source.level, kind:source.kind, units:source.units, itemId:source.output,
    materials:[...source.variants.get(signature)], batches };
}

// 只估算沿某一条配方取得任务物品时的潜在耗材。既不改库存，也不把互斥的报价相加。
// 保留最终物品和中间件，方便玩家自行判断已有库存、商人等级、其他材料是否足够。
function indexTaskMaterials(rows) {
  const uses = new Map();
  function walk(product, task, category, path) {
    // 一条路径只沿不同产物向上追溯，不能把配方环路当成无限需求。
    for (const source of product.sources) {
      // 只有任务要求的最终成品必须带勾。制作它的原料可以兑换或购买，兑换成品本身不带勾。
      if (path.length === 1 && task.foundInRaid && source.kind !== 'craft') continue;
      for (const [signature, materials] of source.variants) {
        if (path.some(step => materials.has(step.id))) continue;
        const batches = Math.ceil(path[0].count / source.units);
        for (const [id,units] of materials) {
          const input = rows.get(id);
          const count = Math.ceil(batches * units);
          if (!input || !Number.isSafeInteger(count) || count <= 0) continue;
          const steps = [{ id, count, recipe: recipeStep(source, signature, batches) }, ...path];
          const key = JSON.stringify([task.questId || task.taskId || task.name,path.at(-1).id,category]);
          if (!uses.has(id)) uses.set(id,new Map());
          const paths = uses.get(id);
          const other = paths.get(key);
          // 同任务和产物优先最短路径，同长度取最大单路径用量，重复报价或两条路线共用原料时只计一次。
          if (!other || steps.length < other.steps.length || (steps.length === other.steps.length && other.steps[0].count < count)) {
            paths.set(key,{task:task.name, taskId:task.questId || task.taskId, placement:!!task.placement,
              foundInRaid:!!task.foundInRaid, category, steps});
            walk(input,task,category,steps);
          }
        }
      }
    }
  }
  for (const product of rows.values()) {
    for (const task of product.tasks) {
      if (!task.name) continue;
      const category = task.foundInRaid ? 'fir' :
        blockedOnFlea(product.item) && !product.buy ? 'scarce' : 'optional';
      walk(product,task,category,[{id:product.id,count:task.count}]);
    }
  }
  for (const row of rows.values()) {
    row.taskPaths = [...(uses.get(row.id)?.values() || [])].sort((a,b) =>
      priority[a.category]-priority[b.category] || Number(b.placement)-Number(a.placement) ||
      b.steps[0].count-a.steps[0].count);
    // 可直接购入的成品只统计备选路线。即使任务要交 30 支针，也不能当作必须制作 30 支。
    row.indirect = 0;
    const optional = new Set();
    for (const {task,steps,category} of row.taskPaths) {
      if (category === 'optional') optional.add(task);
      else row.indirect += steps[0].count / (steps.length-1);
    }
    row.optionalUses = optional.size;
  }
}

module.exports = {indexTaskMaterials,recipeStep};
