'use strict';

const { blockedOnFlea } = require('../renderer/common/flea-market');

// 只估算沿某一条配方取得任务物品时的潜在耗材。既不改库存，也不把互斥的报价相加。
// 保留最终物品和中间件，方便玩家自行判断已有库存、商人等级、其他材料是否足够。
function indexTaskMaterials(rows) {
  const uses = new Map();
  function walk(product, task, path) {
    // 一条路径只沿不同产物向上追溯，不能把配方环路当成无限需求。
    for (const source of product.sources) {
      for (const [signature, materials] of source.variants) {
        if (path.some(step => materials.has(step.id))) continue;
        const batches = Math.ceil(path[0].count / source.units);
        for (const [id,units] of materials) {
          const input = rows.get(id);
          const count = Math.ceil(batches * units);
          if (!input || !Number.isSafeInteger(count) || count <= 0) continue;
          const offer = source.offers.get(signature)?.[0];
          const steps = [{ id, count, recipe: { recipeId:offer?.recipeId, taskIds:offer?.taskUnlock,
            vendor:source.vendor, level:source.level, kind:source.kind, units:source.units, itemId:product.id,
            materials:[...materials], batches } }, ...path];
          const key = JSON.stringify([task.questId || task.taskId || task.name,path.at(-1).id]);
          if (!uses.has(id)) uses.set(id,new Map());
          const paths = uses.get(id);
          const other = paths.get(key);
          // 同任务和产物优先最短路径，同长度取最大单路径用量，重复报价或两条路线共用原料时只计一次。
          if (!other || steps.length < other.steps.length || (steps.length === other.steps.length && other.steps[0].count < count)) {
            paths.set(key,{task:task.name, taskId:task.questId || task.taskId, placement:!!task.placement, steps});
            walk(input,task,steps);
          }
        }
      }
    }
  }
  for (const product of rows.values()) {
    for (const task of product.tasks) {
      if (!task.foundInRaid && task.name) walk(product,task,[{id:product.id,count:task.count}]);
    }
  }
  for (const row of rows.values()) {
    row.taskPaths = [...(uses.get(row.id)?.values() || [])].sort((a,b) =>
      Number(b.placement)-Number(a.placement) || b.steps[0].count-a.steps[0].count);
    // 可买成品时，一条昂贵的备选路线不能凭理论用量盖过禁售任务道具。
    // 这类路线只记独立任务数，禁售成品另计原料强度，两个特征交给模型分别拟合。
    row.indirect = 0;
    const optional = new Set();
    for (const {task,steps} of row.taskPaths) {
      const target = rows.get(steps.at(-1).id);
      if (blockedOnFlea(target.item)) row.indirect += steps[0].count / (steps.length-1);
      else optional.add(task);
    }
    row.optionalUses = optional.size;
  }
}

module.exports = {indexTaskMaterials};
