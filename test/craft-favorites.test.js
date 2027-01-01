'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { favoriteMatches, toggleFavorite } = require('../renderer/common/craft-favorites');
const { normalizeLibraryFilters, createLibraryFilterStore } = require('../renderer/common/library-filters');
const { stashNeedLookup, buildCraftMaterialIndex } = require('../src/stash-shot-needs');
const { stashAdvice } = require('../src/stash-assets');

const recipe = { id:'r1', mode:'regular', stationId:'bench', reward:[{item:'box',count:1}],
  require:[{item:'wire',count:2},{item:'tool',count:1,tool:true},{item:'fuel',count:0.66}] };
const saved = toggleFavorite([recipe], 'regular', [], recipe);
const items = new Map([['box',{name:'工具箱'}],['case',{name:'药箱'}]]);

test('收藏及快速筛选按玩家模式持久化，仓库筛选和取消收藏互不覆盖',async()=>{
  let data = { regular:{station:'bench'}, pve:{stashFilter:'craft'} };
  const store = createLibraryFilterStore(data, ({libraryFilters}) => {
    data = normalizeLibraryFilters(data,libraryFilters);
  });
  await store('pvps').saveFilters({ favoriteCrafts:saved, favoriteCraftsOnly:true });
  await store('pvps').saveFilters({ stashFilter:'sell' });
  const restored = createLibraryFilterStore(JSON.parse(JSON.stringify(data)),()=>{});
  assert.deepEqual(restored('pvps').filters, {favoriteCrafts:saved,favoriteCraftsOnly:true,stashFilter:'sell'});
  assert.deepEqual(restored('regular').filters,{station:'bench'});
  assert.deepEqual(restored('pve').filters,{stashFilter:'craft'});
  await store('pvps').saveFilters({favoriteCrafts:[{id:'bad'}],favoriteCraftsOnly:1});
  assert.deepEqual(data.pvps,restored('pvps').filters);
  await store('pvps').saveFilters({favoriteCrafts:[]});
  assert.deepEqual(data.pvps,{favoriteCrafts:[],favoriteCraftsOnly:true,stashFilter:'sell'});
});

test('旧赛季表回退普通模式，同 ID 不跨模式取料，换 ID 仅匹配唯一配方',()=>{
  const season = { ...recipe, mode:'pvps', require:[{item:'season',count:1}] };
  const pve = { ...recipe, mode:'pve', require:[{item:'pve',count:2}] };
  const index = crafts => buildCraftMaterialIndex(crafts,'pvps',saved,items);
  assert.deepEqual([...index([recipe,pve]).keys()],['wire','fuel']);
  assert.deepEqual([...index([season,recipe,pve]).keys()],['season']);
  assert.equal(index([pve]).size,0);
  const changed = { ...recipe, id:'replacement', require:recipe.require.slice().reverse() };
  const reused = { ...recipe, reward:[{item:'different'}], require:[{item:'wrong',count:1}] };
  assert.equal(index([reused,changed]).get('wire')[0].recipeId,changed.id);
  assert.equal(index([reused]).size,0);
  assert.equal(index([changed,{...changed,id:'ambiguous'}]).size,0);
  assert.deepEqual(toggleFavorite([changed],'regular',saved,changed),[]);
  const noId = { ...recipe, id:undefined };
  const old = toggleFavorite([noId],'regular',[],noId);
  assert.equal(favoriteMatches([changed],'regular',old).has(changed),true);
});

const other = { ...recipe, id:'r2', reward:[{item:'case'}],
  require:[{item:'wire',count:1},{item:'wire',count:2},{item:'wire',count:1,tool:true}] };
const both = toggleFavorite([recipe,other],'regular',saved,other);
const craftMaterials = buildCraftMaterialIndex([recipe,other],'regular',both,items);
function lookup(extra={}) {
  return stashNeedLookup({ enabled:true,mode:'regular',craftMaterials,items,
    tasks:[{id:'q',name:'任务',objectives:[]}],taskRows:{sentinel:[]},
    done:new Set(),completed:new Set(),submitted:{},hideoutIndex:new Map([['none',[]]]),levels:{},...extra });
}

test('仓库逐配方展示单次消耗，归还工具和取消收藏后的耗材仍可卖出',()=>{
  const needs = lookup();
  const wire = stashAdvice(needs('wire'),{unitPrice:100});
  assert.equal(wire.craftMaterial,true);
  assert.equal(wire.keepReason,'配方材料');
  assert.ok(!wire.canSell);
  assert.deepEqual(wire.craftNeeds,[
    {recipeId:'r1',stationId:'bench',name:'工具箱',count:2},
    {recipeId:'r2',stationId:'bench',name:'药箱',count:3},
  ]);
  assert.match(wire.keepDetails.join(' '),/工具箱.*×2.*药箱.*×3/);
  assert.equal(wire.reserved,0);
  assert.equal(needs('fuel').craftNeeds[0].count,0.66);
  assert.ok(needs('tool').canSell);
  assert.ok(lookup({craftMaterials:new Map()})('wire').canSell);
  assert.equal(lookup({enabled:false})('wire').craftMaterial,true);
});

test('任务、限时任务、藏身处和自定义保留优先，收藏不影响金勾与预留数量',()=>{
  const task = { taskRows:{wire:[{questId:'q',name:'任务',count:2,fir:true}]}, checked:['q'] };
  const upgrade = { hideoutIndex:new Map([['wire',[{module:'bench',level:2,count:3}]]]),levels:{bench:1} };
  for (const [options,reason] of [
    [task,'任务'],[upgrade,'藏身处'],[{...task,...upgrade},'任务和藏身处'],
    [{customKeep:['wire']},'自定义保留'],
    [{now:1,operations:[{itemId:'wire',expiresAt:2,name:'收集',remaining:1}]},'行动任务 · 收集'],
    [{tasks:[{id:'q',name:'开锁',objectives:[{id:'door',type:'plantItem',requiredKeys:[['wire']]}]}]},'任务'],
  ]) {
    const row = lookup(options)('wire');
    assert.equal(row.keepReason,reason);
    assert.ok(!row.craftMaterial && !row.canSell);
    assert.equal(row.craftNeeds.length,2);
  }
  const demand = lookup(task)('wire');
  assert.equal(demand.reserved,2);
  assert.equal(demand.reservedFir,2);
  assert.equal(demand.requiresFirOnly,true);
  assert.ok(lookup({customKeep:['wire']})('wire').customKeep);
  assert.equal(lookup({...upgrade,levels:{bench:2}})('wire').craftMaterial,true);
});
