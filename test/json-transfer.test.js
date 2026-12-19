'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { exportJSON, importJSON } = require('../renderer/common/json-transfer.mjs');
const plan = prices => ({ name:'默认', id:'one', prices:{regular:prices} });
test('价格方案覆盖与合并，冲突保留本地', () => {
  const file = exportJSON('prices',[plan({ a:3,b:4 })]);
  const existing = [plan({a:1})];
  assert.deepEqual(importJSON(file,'prices',existing,'merge')[0].prices.regular,{a:1,b:4});
  assert.deepEqual(importJSON(file,'prices',existing,'replace'),[plan({a:3,b:4})]);
  assert.deepEqual(existing,[plan({a:1})]);
  assert.throws(()=>importJSON(file,'ignored',[],'merge'));
  for(const price of [-1,0,1.5,'100',1e10]) assert.throws(()=>exportJSON('prices',[plan({a:price})]));
});
test('忽略名单去重、仪式圈限量、标注按地图隔离', () => {
  const list = exportJSON('ignored',['b','a']);
  assert.deepEqual(importJSON(list,'ignored',['a'],'merge'),['a','b']);
  const ritual = {id:'r',name:'仪式',threshold:400000,limit:5,items:[{itemId:'a',count:5}]};
  const file = exportJSON('ritual',[ritual]);
  assert.deepEqual(importJSON(file,'ritual',[ritual],'merge'),[ritual]);
  assert.throws(()=>exportJSON('ritual',[{...ritual,limit:3}]));
  const stroke = {id:'s',kind:'pen',color:'#123456',width:2,pts:[{x:0,z:0},{x:1,z:3}]};
  const strokes = exportJSON('annotations',[stroke],'a');
  assert.deepEqual(importJSON(strokes,'annotations',[],'replace','a'),[stroke]);
  assert.throws(()=>importJSON(strokes,'annotations',[],'replace','b'));
  assert.throws(()=>exportJSON('annotations',[{...stroke,pts:[{},{}]}],'a'));
  assert.throws(()=>importJSON('{"version":1,"kind":"ignored","data":["__proto__"]}','ignored',[],'merge'));
});
