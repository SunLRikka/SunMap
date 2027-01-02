'use strict';

const { recipeMode } = require('./game-mode');
const { taskAllowed, taskDemands } = require('./item-demand');
const { mapBringList } = require('../renderer/common/quest-bring');
const { taskChoices, selectedChoices } = require('./quest-choices');

// 进图清单和上交可能指向同一个目标。按任务和产物合并，开锁只需有一把。
// 直接沿用地图的携带规则，以免遗漏只有文案提醒的标记器、摄像头等。
function carryByProduct(tasks, options, stock) {
  const available = tasks.filter(t=>!options.done.has(t.id) && taskAllowed(t,options));
  const {items,keys} = mapBringList(available, null, {
    allMaps:true, hiddenObjectives:options.completed, itemName:id=>id,
  });
  const index = new Map();
  function put(id, taskId, count, key) {
    if (!index.has(id)) index.set(id,new Map());
    const entries = index.get(id);
    if (!entries.has(taskId) || !key) entries.set(taskId,{count,key});
  }
  for (const item of items) {
    if (item.alt) continue; // 备选项不能把清单里展示的第一件当作必需品。
    for (const [taskId,count] of item.taskCounts) put(item.id,taskId,count,false);
  }
  for (const group of keys) {
    if (group.ids.some(id=>stock[id]?.total>0)) continue;
    for (const id of group.ids) for (const task of group.taskIds) put(id,task,1,true);
  }
  return index;
}

function productNeeds(id, ctx) {
  const { tasks, rows, stock, options, timed, active, carry, byId } = ctx;
  const base = rows[id] || [];
  const needs = [];
  for (const demand of taskDemands(tasks,id,base,options)) {
    if (demand.category==='key') {
      if (!demand.doorStatus?.owned) needs.push({...demand, key:true, carry:true});
      continue;
    }
    if (demand.category==='pool') {
      // 仅使用玩家已分配的候选项。任意食物不能触发所有食物的制作与交换。
      const chosen = base.find(r=>r.questId===demand.questId && r.anyItem);
      if (!chosen || !taskChoices(byId.get(demand.questId)).some(g=>selectedChoices(g,options.choices).includes(id))) continue;
      needs.push({...demand,count:chosen.count,fir:chosen.fir});
    } else needs.push(demand);
  }
  for (const [questId,entry] of carry.get(id) || []) {
    const existing = needs.find(r=>r.questId===questId);
    if (existing) {
      existing.carry = true;
      existing.count = Math.max(existing.count,entry.count);
    } else needs.push({questId,name:byId.get(questId)?.name,count:entry.count,carry:true,key:entry.key});
  }
  for (const daily of timed) if (daily.itemId===id) {
    needs.push({name:daily.name,count:daily.remaining,fir:daily.fir===true,daily:true});
  }
  // 金勾只抵一次，先满足带勾任务，再把余量分给普通需求。相同条件优先当前任务。
  const priority = row=>Number(!!row.fir)*2+Number(row.daily || active.has(row.questId));
  needs.sort((a,b)=>priority(b)-priority(a));
  let total = stock[id]?.total || 0, fir = Math.min(total,stock[id]?.fir || 0);
  const missing = [];
  for (const row of needs) {
    const used = Math.min(row.count, row.fir ? fir : total);
    if (!row.key) total -= used;
    if (row.fir) fir -= used;
    if (used < row.count) missing.push({taskId:row.questId, name:row.name, missing:row.count-used,
      fir:!!row.fir, carry:!!row.carry, key:!!row.key});
  }
  return missing;
}

// 只保护能直接产出任务物品的当前配方。多条备选路线分别展示，不叠加预扣库存。
function taskMaterialIndex({crafts=[],barters,hasSeasonBarters,items,inventory,activeTree,...ctx}) {
  const result = new Map();
  const {mode} = ctx.options;
  const stock = inventory?.byMode?.[mode] || {};
  const craftMode = recipeMode(mode, crafts.some(r=>r.mode==='pvps'));
  const barterMode = recipeMode(mode, hasSeasonBarters);
  const lookup = new Map();
  const context = {...ctx, options:{...ctx.options,stock}, stock, byId:new Map(ctx.tasks.map(t=>[t.id,t])), carry:carryByProduct(ctx.tasks,ctx.options,stock)};
  function add(recipe, reward, kind) {
    const id = reward.item;
    if (!id || !(reward.count>0) || !recipe.id) return;
    if (!lookup.has(id)) lookup.set(id,productNeeds(id,context));
    const needs = lookup.get(id).filter(n=>kind==='craft' || !n.fir);
    if (!needs.length) return;
    const count = needs.reduce((sum,n)=>sum+(n.key?0:n.missing),0) || 1;
    const batches = Math.ceil(count/reward.count);
    const inputs = new Map();
    for (const r of recipe.require || []) {
      if (!r.item || r.item===id || r.tool || !(r.count>0)) continue;
      inputs.set(r.item,(inputs.get(r.item)||0)+r.count);
    }
    for (const [material,units] of inputs) {
      if (!result.has(material)) result.set(material,[]);
      result.get(material).push({kind,recipeId:recipe.id,productId:id,name:items?.get(id)?.name || id,
        yield:reward.count, batches, count:units, needs});
    }
  }
  for (const recipe of crafts) {
    if (recipe.mode!==craftMode || (!activeTree && recipe.stationId==='christmas-tree')) continue;
    for (const reward of recipe.reward || []) add(recipe,reward,'craft');
  }
  for (const [id,recipes] of barters || []) for (const recipe of recipes) {
    if (recipe.mode!==barterMode) continue;
    const output = recipe.reward?.find(r=>r.item===id);
    if (output) add(recipe,output,'barter');
  }
  return result;
}

module.exports = { taskMaterialIndex };
