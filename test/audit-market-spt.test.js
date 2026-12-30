'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { materials, prepare, snapshotRows, barterRows, craftRows, classify, audit } = require('../tools/audit-market-spt');

const row = { id:'1', kind:'barter', site:'jaeger', product:'scope', count:1, level:4, task:null,
  needs:materials([{item:'axe',count:2}]) };
const prep = rows => prepare(rows, new Set(['preset']));

test('材料忽略顺序、合并同类项，数量、工具及成品份数独立比较', () => {
  const repeated = materials([{item:'axe',count:1},{item:'axe',count:1}]);
  assert.deepEqual(repeated,row.needs);
  const a = [{item:'a',count:1},{item:'a',count:1,tool:true}];
  assert.deepEqual(materials(a),materials(a.reverse()));
  assert.equal(materials(a).length,2);
  for (const change of [{count:2},{level:3},{needs:materials([{item:'axe',count:2,tool:true}])},
    {needs:materials([{item:'axe',count:1}])},{task:'task'}]) {
    assert.equal(classify([row],[{...row,...change}]).status,'different');
  }
  assert.equal(classify([row],[{...row,task:'?'}]).status,'taskUnknown');
});

test('商人和产物隔离，备选材料逐组比较，重复报价不覆盖其他配方', () => {
  const pickles = {...row,id:'2',needs:materials([{item:'pickles',count:2}])};
  assert.equal(classify([row,pickles],[pickles,row,row]).status,'same');
  assert.equal(classify([row,pickles],[pickles]).status,'different');
  const result = audit(prep([row,pickles,{...row,site:'other'}]),prep([row,{...row,product:'lamp'}]),
    new Map(),new Map());
  assert.equal(result.counts.different,1);
  assert.equal(result.counts.marketOnly,1);
  assert.equal(result.counts.sptOnly,1);
  assert.equal(result.groups.find(g => g.status === 'different').market.length,2);
  const blocked = audit(prep([{...row,product:'preset'}]),prep([row]),new Map(),new Map(),{preset:'scope'});
  assert.equal(blocked.counts.incomparablePreset,1);
  assert.equal(blocked.counts.sptOnly,0);
});

test('SPT 兑换展开所有备选，扣除纯货币及带附件预设，弹药按模板数量而非库存', () => {
  const templates = {box:{_props:{StackSlots:[{_name:'cartridges',_max_count:25,_props:{filters:[{Filter:['ammo']}]}}]}}};
  const a = {items:[{_id:'o',_tpl:'box',upd:{StackObjectsCount:9999}},{_id:'gun',_tpl:'rifle'},
      {_id:'part',parentId:'gun'},{_id:'bullet',parentId:'o'}],
    barter_scheme:{o:[[{_tpl:'axe',count:2}],[{_tpl:'pickle',count:2}],[{_tpl:'5449016a4bdc2d6f028b456f',count:5}],
      [{_tpl:'5d235b4d86f7742e017bc88a',count:10}]],gun:[[{_tpl:'axe',count:1}]]},
    loyal_level_items:{o:4,gun:3}};
  const result = prep(barterRows('jaeger',a,{success:{o:'quest'}},templates,{quest:{}}));
  assert.deepEqual(result.reasons,{money:1,gp:1,preset:1});
  assert.deepEqual(result.included.map(r => [r.product,r.count,r.task,r.needs[0].item]),
    [['ammo',25,'quest','axe'],['ammo',25,'quest','pickle']]);
});

test('市场快照分模式且弹药包及拆发记录只记一次', () => {
  const base = {id:'offer',mode:'pve',traderId:row.site,level:4,require:row.needs,reward:[{item:'box',count:1}]};
  const result = prep(snapshotRows({barters:[base,{...base,mode:'pvps'},{...base,id:'offer-ammo',
    reward:[{item:'ammo',count:25}]}]},'pve','barter',{}));
  assert.deepEqual(result.reasons,{expandedPack:1});
  assert.equal(result.included.length,1);
  assert.equal(result.included[0].count,25);
});

test('藏身处按设施 ID、工具和资源百分比归一，只比较可核实的任务条件', () => {
  const craft = { _id:'x', areaType:21, endProduct:'SJ6', count:1,
    requirements:[{type:'Area',areaType:21,requiredLevel:2},{type:'Item',templateId:'ornament',count:2},
      {type:'Tool',templateId:'tool'},{type:'Resource',templateId:'filter',resource:66},{type:'QuestComplete'}] };
  const result = prep(craftRows([craft],[{type:21,_id:'tree'}],{filter:{_props:{MaxResource:100}}},{}));
  assert.equal(result.included[0].site,'tree');
  assert.equal(result.included[0].level,2);
  assert.equal(result.included[0].task,'?');
  assert.deepEqual(result.included[0].needs,materials([{item:'ornament',count:2},
    {item:'filter',count:0.66},{item:'tool',tool:true,count:1}]));
});
