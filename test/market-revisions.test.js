'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPriceModel,compactEconomy,describePrice } = require('../src/price-model');
const { marketTaskNeeds } = require('../src/market-task-needs');
const { packs,applyAmmoPackBases } = require('../renderer/common/ammo-pack-bases');
const { listingOutcome } = require('../renderer/common/flea-market');
const { taskKeys,targetContainer } = require('../tools/build-key-economy');
const data = { economy:require('../data/economy-dump.json'), market:require('../data/market-dump.json'),
  supply:require('../data/market-supply.json'), baseline:require('../data/market-baseline.json'),
  requirements:marketTaskNeeds(require('../data/requirements-dump.json')) };
const models = ['regular','pve'].map(mode=>buildPriceModel({...data,economy:compactEconomy(data.economy)},mode));

test('整包计费用同模式子弹手册价，原始包装价、收购和历史基准不改',()=>{
  const id='6570265bcfc010a0f5006a56', [bullet,count]=packs[id];
  assert.equal(count,100);
  const items=[{id,p:{regular:{base:1000},pve:{base:43600}}},{id:bullet,p:{regular:{base:426},pve:{base:426}}}];
  applyAmmoPackBases(items);
  applyAmmoPackBases(items);
  assert.deepEqual(items[0].p,{regular:{base:1000,feeBase:43600},pve:{base:43600}});
  assert.equal(Object.keys(packs).length,data.economy.items.filter(i=>i.types.includes('ammoBox')).length);
  for (const m of models) {
    const p=m.rows.get(id).q;
    assert.equal(p.base,1000);
    assert.equal(p.feeBase,43600);
    const stable=m.stableFor(m.rows.get(id));
    assert.equal(stable.structure.anchor,43600);
    assert.equal(describePrice(m,id).report.net,listingOutcome(43600,p.last).net);
    for (const [item,[ammo,n]] of Object.entries(packs)) {
      const q=m.rows.get(item).item.p[m.mode];
      assert.equal(q.feeBase,q.base+n*m.rows.get(ammo).item.p[m.mode].base);
    }
  }
});

test('95 发弹鼓的现行兑换与材料反查一致，清洁剂只出现在历史配方',()=>{
  for (const m of models) {
    const drum='5bed625c0db834001c062946', fish='57347d9c245977448b40fa85';
    const old=[...m.rows.values()].find(r=>r.item.name==='碱性换热器表面洗涤剂');
    const change=describePrice(m,old.id).report.brief.change;
    assert.equal(change.recipe.itemId,drum);
    assert.deepEqual(change.previousRecipe.materials,[[old.id,2]]);
    assert.deepEqual(change.recipe.materials,[[fish,2]]);
    for (const id of [fish,drum]) assert.ok(describePrice(m,id).report.evidence.some(x=>x.recipeId===change.recipe.recipeId));
    assert.ok(!describePrice(m,old.id).report.evidence.some(x=>x.itemId===drum));
  }
});

test('圣诞晚餐制作满足带勾，站稳脚跟的可购针剂原料全是参考，工具和兑换成品不能满足带勾',()=>{
  for (const m of models) {
    const paths=[...m.rows.values()].flatMap(r=>r.taskPaths);
    const dinner=paths.find(p=>p.task==='圣诞晚餐' && p.steps.at(-1).id==='635a758bfefc88a93f021b8a');
    assert.equal(dinner.category,'fir');
    assert.equal(dinner.steps.at(-2).recipe.batches,2);
    assert.equal(dinner.steps.at(-1).count,5);
    assert.ok(paths.filter(p=>p.foundInRaid).every(p=>p.steps.at(-2).recipe.kind==='craft'));
    const needles=paths.filter(p=>p.task==='站稳脚跟');
    assert.ok(needles.length);
    assert.ok(needles.every(p=>p.category==='optional' && !p.foundInRaid));
    assert.ok(paths.some(p=>p.category==='scarce' && p.task.includes('引路之手')));
    for (const row of m.rows.values()) if (row.taskPaths.every(p=>p.category==='optional')) assert.equal(row.indirect,0);
  }
});

test('Kite 按工作台每批 120 发 HP 买入成本核算，排除工具和回收价',()=>{
  for (const m of models) {
    const row=m.rows.get('590c5a7286f7747884343aea');
    const craft=m.market.crafts.find(r=>r.mode===m.mode && r.reward[0].item===row.id);
    const [hp]=craft.require.filter(r=>!r.tool);
    const buy=Math.min(...m.rows.get(hp.item).item.p[m.mode].buy.map(o=>o.p));
    const {structure,mid}=m.stableFor(row);
    assert.equal(structure.alternative,buy*hp.count/craft.reward[0].count);
    assert.ok(structure.timed);
    assert.ok(mid>12000 && mid<22000);
  }
});

test('钥匙按完整耐久摊销，房内、任务和未知三类不混算，C-3 不把第二台分析仪当保底',()=>{
  for (const m of models) {
    const c=describePrice(m,'69bb3f7df94327bc0f0230c9').report;
    const {key}=c;
    assert.equal(key.uses,1);
    assert.deepEqual(key.loot.items.map(i=>i.count),[4,1]);
    assert.equal(key.loot.total,key.loot.items.reduce((sum,i)=>sum+i.count*i.unit,0));
    assert.equal(key.loot.total,c.stable.mid);
    assert.equal(key.netTotal,key.loot.total-key.price);
    assert.match(key.loot.note,/无保证/);
    const register=describePrice(m,'5ad7217186f7746744498875').report.key;
    assert.equal(register.uses,40);
    assert.equal(register.loot.total,40*register.loot.perUse);
    assert.equal(register.netPerUse,register.loot.perUse-register.perUseCost);
    const room=describePrice(m,'591382d986f774465a6413a7').report.key;
    assert.equal(room.loot.kind,'room');
    assert.equal(room.loot.boxes[0].name,'保险箱');
    assert.equal(room.loot.total,room.uses*room.loot.perUse);
    assert.equal(describePrice(m,'68c165f1903341d88b092b2a').report.key.loot,null);
    const door=describePrice(m,'5448ba0b4bdc2d02308b456c').report.key;
    assert.ok(door.tasks.length);
    assert.equal(door.loot,null);
    assert.equal(door.netPerUse,null);
    assert.ok([...m.rows.values()].some(r=>r.key?.unlimited && r.key.perUseCost===null));
    assert.ok([...m.rows.values()].some(r=>r.key && r.key.uses==null && !r.key.unlimited));
  }
});

test('开门任务按任务去重且区分任选，不能把靠近保险箱的门算成保险箱钥匙',()=>{
  const tasks=[{id:'q',name:'目标',objectives:[{requiredKeys:[['a','b']]},{requiredKeys:[['a']]}]}];
  const result=taskKeys(tasks,{},new Set(['a','b']));
  assert.equal(result.a.length,1);
  assert.equal(result.a[0].alternative,false);
  assert.equal(result.b[0].alternative,true);
  assert.equal(targetContainer({nameEn:'Cottage back door key'},'shoreline'),null);
  assert.equal(targetContainer({nameEn:'Cottage safe key'},'woods'),null);
});
