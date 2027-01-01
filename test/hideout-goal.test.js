'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
const { goalRequirements, goalRecipes, goalPlan } = require('../renderer/common/hideout-goal');
const { hideoutLevelPlan, RUB_ID } = require('../renderer/common/library-collection');
const progress = require('../renderer/common/stock-progress');

const need = (item,count,fir=false)=>({item,count,fir});
const recipe = (product, amount, inputs)=>({
  mode:'pve', taskUnlock:null, level:1, stationId:'bench', duration:60,
  reward:[need(product,amount)], require:inputs,
});
function calculate(levels, {inventory={}, prices={}, crafts=[], barters=[], combine=true}={}) {
  const collection = {mode:'pve', pmcLevel:35, inventory:{byMode:{pve:inventory}},stashBalances:{rub:500}};
  const itemById = id=>({id,minFlea:0,p:{pve:{last:prices[id]||0}}});
  const context = {playerStatus:{pmcLevel:35,traders:{[globalThis.AquaPlayerState.TRADER_IDS.prapor]:{level:2}}},hideoutLevels:{bench:1}};
  const index = goalRecipes({crafts,barters},'pve',m=>m);
  return goalPlan(levels,{collection,context,index,itemById,combine,
    planUpgrade:lv=>hideoutLevelPlan(lv,collection,new Map(),itemById,item=>prices[item.id])});
}

test('合并目标等级只分配一次仓库库存，带勾与不限不可互换，前置取最高',()=>{
  const levels = [
    {requirements:[need('a',2,true)],stationLevels:[{station:'bench',level:1}]},
    {requirements:[need('a',3)],stationLevels:[{station:'bench',level:2}]},
  ];
  assert.deepEqual(goalRequirements(levels).stationLevels,[{station:'bench',level:2}]);
  const {rows:[row]}=calculate(levels,{inventory:{a:{total:8,fir:1}}});
  assert.equal(row.stock.missing,1);
  assert.match(progress(row.progress),/4 \/ 5.*带√ 1 \/ 2.*不限 3 \/ 3.*还缺 1/);
  assert.match(progress({total:5,fir:4,totalRequired:5,firRequired:2}),/已满足|不限 3 \/ 3/);
  assert.match(progress({total:200,totalRequired:3000},{rub:true}),/200 \/ 3,000 ₽.*class="stock-gap">还缺 2,800 ₽/);
});

test('工具跨批次和配方复用，消耗品先留给直接升级需求',()=>{
  const levels=[{requirements:[need('part',1),need('a',3,true),need('b',1,true),need(RUB_ID,600)]}];
  const inputs = [need('part',2),{...need('tool',1),tool:true}];
  const options={inventory:{part:{total:3}},prices:{part:10,tool:30},crafts:[
    recipe('a',2,inputs),recipe('b',1,inputs),{...recipe('a',5,inputs),level:2}]};
  const plan=calculate(levels,options);
  assert.equal(plan.rows[1].best.runs,2);
  assert.equal(plan.rows[1].best.duration,120);
  assert.equal(plan.rows[1].best.price,50);
  assert.equal(plan.rows[2].best.price,20);
  assert.equal(plan.budget,670);
  assert.equal(plan.gaps.length,0);
  const direct=calculate(levels,{...options,combine:false});
  assert.equal(direct.budget,600);
  assert.equal(direct.gaps.length,2);
});

test('兑换只能补普通缺口，仓库没有勾时保留战局进度，禁售又无配方的材料不计价',()=>{
  const levels=[{requirements:[need('x',1,true),need('x',2),need('y',1)]}];
  const plan=calculate(levels,{prices:{x:100,part:20},barters:[{
    ...recipe('x',2,[need('part',1)]),stationId:null,traderId:'Prapor'}]});
  assert.equal(plan.budget,20);
  assert.equal(plan.rows[0].best.kind,'barter');
  assert.equal(plan.rows[0].separate.firRequired,1);
  assert.equal(plan.gaps.length,2);
  assert.equal(plan.gaps[1].best,undefined);
});
