'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadAdvice, loadReminder, loadAnchor } = require('../src/backpack-load');

test('重量只按数值触发步行档与严重超重，颜色不会单独告警', () => {
  for (const kg of [0, NaN, -1, 26, 30, 44.99]) assert.equal(loadAdvice({kg, maxKg:77,color:'yellow'}),null);
  for (const maxKg of [0, NaN, undefined]) assert.equal(loadAdvice({kg:50, maxKg}),null);
  assert.equal(loadAdvice({kg:45,maxKg:77}).excess,.1);
  assert.equal(loadAdvice({kg:48,maxKg:83}),null);
  assert.equal(loadAdvice({kg:49.4,maxKg:83}).excess,.9);
  assert.equal(loadAdvice({kg:83,maxKg:83}).severe,true);
  assert.deepEqual(loadAnchor(1080),{x:28,y:882,w:158,h:48});
});
test('只推荐本人低价且无缺口物品，优先每格重量，再按单格低价', () => {
  const entry = { source:'rig', name:'整瓶', itemId:'water', count:1, advice:'low',
    width:1, height:2, perSlot:1200, weightKg:2 };
  const stack = { ...entry, source:'pockets', name:'叠放', count:4, height:1, weightKg:1.5 };
  const unsafe = [{source:'right'},{source:'gear'},{advice:'keep'},{insured:true},{lowNeed:true},
    {needsReview:true},{requirements:[{}]},{firPending:true},{perSlot:NaN},{width:0},{itemId:null}];
  const result = loadAdvice({kg:50,maxKg:77},[entry,stack,{...stack,perSlot:1900},
    ...unsafe.map(p=>({...entry, weightKg:12, ...p}))]);
  assert.deepEqual(result.best,{name:'叠放',source:'pockets',count:4,kg:1.5,price:1200,perCell:1.5});
});
test('陪伴只在背包页最终结果显示，受开关控制', () => {
  const p = {status:'inventory',load:{kg:49.4,maxKg:83},display:{mascotHealth:true}};
  for (const update of [{status:'handover'},{phase:'provisional'},{display:{}},{load:null}])
    assert.equal(loadReminder({...p,...update}),null);
  assert.equal(loadReminder(p).art,'burden');
  assert.equal(loadReminder({...p,load:{kg:91,maxKg:83}}).art,'overload');
});
