'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stashNeedLookup } = require('../src/stash-shot-needs');
const { emptyQuestInventory } = require('../src/quest-inventory-contract');

function setup(options={}) {
  return { mode:'pve', inventory:emptyQuestInventory(), done:new Set(), completed:new Set(),
    submitted:{}, levels:{}, hideoutIndex:new Map([['other',[]]]), enabled:true, checked:['q'],
    items:new Map(), hasSeasonBarters:true, ...options };
}

test('圣诞晚餐缺两根带勾牛肉肠，保留一份白盐，盖革计数器不消耗',()=>{
  const {applyQuestsOverlay, createQuestCatalog}=require('../src/quests-data');
  const {addHolidayNeeds, addHolidayTree}=require('../src/holiday-content');
  const q=structuredClone(require('../data/quests-dump.json'));
  const dump=structuredClone(require('../data/requirements-dump.json'));
  const market=addHolidayTree(structuredClone(require('../data/market-dump.json')));
  const items=new Map(require('../data/economy-dump.json').items.map(i=>[i.id,i]));
  applyQuestsOverlay(q,require('node:path').resolve(__dirname,'../data'));
  addHolidayNeeds(dump);
  const tasks=createQuestCatalog(q.tasks).forMode('pve');
  const dinner=tasks.find(t=>t.name==='圣诞晚餐');
  const id=name=>[...items.values()].find(i=>i.name===name).id;
  const salt=id('罐装白盐'), sausage=id('咸狗牛肉肠'), counter=id('盖革-穆勒计数器');
  const opt=setup({tasks,dump,checked:[dinner.id],items,crafts:market.crafts});
  opt.inventory.byMode.pve[sausage]={total:6,fir:3};
  const lookup=stashNeedLookup(opt), row=lookup(salt);
  assert.ok(row.craftMaterial && !row.canSell);
  const route=row.taskMaterials.find(r=>r.productId===sausage);
  assert.deepEqual([route.kind,route.batches,route.count,route.yield],['craft',1,1,3]);
  assert.ok(route.needs.some(n=>n.taskId===dinner.id && n.missing===2 && n.fir));
  assert.ok(!lookup(counter).taskMaterials?.some(r=>r.recipeId===route.recipeId));
  opt.inventory.byMode.pve[sausage].fir=6;
  const other=stashNeedLookup(opt)(salt).taskMaterials.find(r=>r.productId===sausage);
  assert.ok(!other.needs.some(n=>n.taskId===dinner.id));
  assert.ok(other.needs.some(n=>n.name==='挑衅' && n.carry));
  opt.inventory.byMode.pve[sausage].total+=other.needs.reduce((s,n)=>s+n.missing,0);
  assert.ok(!stashNeedLookup(opt)(salt).taskMaterials?.some(r=>r.productId===sausage));
});

function sample(objectives,extra={}) {
  const recipe={id:'create',mode:'pve',reward:[{item:'out',count:2}],require:[
    {item:'a',count:1},{item:'tool',tool:true,count:1},{item:'a',count:2}]};
  const trade={...recipe,id:'exchange',require:[{item:'b',count:1}]};
  return setup({tasks:[{id:'q',name:'任务',objectives}],taskRows:{other:[]},
    crafts:[recipe,{...recipe,id:'otherSeason',mode:'pvps'}],barters:new Map([['out',[trade]]]),...extra});
}
const hand={id:'give',type:'giveItem',item:'out',count:6};
test('按上交与库存合并缺口，保留自定义原因，完成后解除材料保护',()=>{
  const opt=sample([hand],{submitted:{give:1},customKeep:['a']});
  opt.inventory.byMode.pve.out={total:2,fir:1};
  const lookup=stashNeedLookup(opt), a=lookup('a'), b=lookup('b');
  assert.ok(a.customKeep && a.craftMaterial && !a.canSell);
  assert.equal(a.taskMaterials.length,1);
  assert.deepEqual([a.taskMaterials[0].batches,a.taskMaterials[0].count,a.reserved],[2,3,0]);
  assert.ok(b.barterMaterial && !b.canSell && !b.craftMaterial);
  assert.equal(b.taskMaterials[0].needs[0].missing,3);
  assert.ok(lookup('tool').canSell);
  for (const change of [{done:new Set(['q'])},{completed:new Set(['give'])},{submitted:{give:6}}]) {
    const now=stashNeedLookup({...opt,...change,customKeep:[]});
    assert.ok(now('a').canSell && now('b').canSell);
  }
});
test('交换不抵带勾，过期行动任务不保留',()=>{
  const lookup=stashNeedLookup(sample([{...hand,foundInRaid:true}]));
  assert.ok(lookup('a').craftMaterial && lookup('b').canSell);
  const daily={name:'日常',itemId:'out',expiresAt:123,remaining:1,fir:true};
  const opt=sample([],{operations:[daily],now:122});
  assert.ok(stashNeedLookup(opt)('a').craftMaterial);
  assert.ok(stashNeedLookup({...opt,now:123})('a').canSell);
});
test('进图安放、文字提醒、替代钥匙和可选目标与地图采用同一规则',()=>{
  const put={id:'place',type:'plantItem',item:'out',count:3};
  const opt=sample([put,{...put,id:'optional',optional:true}]);
  const route=stashNeedLookup(opt)('b').taskMaterials[0];
  assert.equal(route.needs[0].missing,3);
  assert.ok(route.needs[0].carry);
  const keys=sample([{id:'door',type:'visit',requiredKeys:[['out','other']]}]);
  assert.ok(stashNeedLookup(keys)('b').taskMaterials[0].needs[0].key);
  keys.inventory.byMode.pve.other={total:1,fir:0};
  assert.ok(stashNeedLookup(keys)('b').canSell);
  const mark={id:'sign',type:'visit',text:'使用 MS2000 标记器标记位置'};
  const implicit=sample([mark]);
  const [marker]=require('../renderer/common/implicit-carry').implicitCarryIds(mark);
  implicit.crafts[0].reward=[{item:marker,count:1}];
  assert.ok(stashNeedLookup(implicit)('a').taskMaterials[0].needs[0].carry);
});
test('只保护已选的任选物品，排除其他阵营和赛季',()=>{
  const opt=sample([{...hand,item:null,itemIds:['out','other'],anyItem:{label:'食物'}}],
    {taskRows:{out:[{questId:'q',count:2,anyItem:{label:'食物'}}]}});
  assert.ok(stashNeedLookup(opt)('a').canSell);
  opt.choices={'q/give':['out']};
  assert.ok(stashNeedLookup(opt)('a').craftMaterial);
  for (const extra of [{modes:['pvps']},{faction:'USEC'}]) {
    const tasks=[{...opt.tasks[0],...extra}];
    assert.ok(stashNeedLookup({...opt,tasks,faction:'BEAR'})('a').canSell);
  }
});
test('跨模式保存材料筛选，客户端拒绝把有路线的材料标为可卖',async()=>{
  const {normalizeLibraryFilters}=require('../renderer/common/library-filters');
  const saved={pve:{stashFilter:'barter'},pvps:{stashFilter:'craft'}};
  assert.deepEqual(normalizeLibraryFilters(saved),saved);
  const {stashModel}=await import('../renderer/common/library-stash.js');
  const stashRows=[{id:'a',name:'交换',canSell:true,barterMaterial:true},{id:'b',name:'制作',canSell:true,craftMaterial:true}];
  const {rows}=stashModel({stashRows,saleStatus:'ready'},'',()=>null);
  assert.ok(rows.length===2 && rows.every(r=>!r.canSell));
});
