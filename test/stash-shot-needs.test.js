'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { requiresFirOnly } = require('../src/stash-shot-needs');

test('仓库智能过滤只在所有当前需求均需 FIR 时使用带√数量', () => {
  const fir = { count: 2, fir: true }, ordinary = { count: 3, fir: false };
  assert.equal(requiresFirOnly([fir, { count: 1, foundInRaid: true }], []), true);
  assert.equal(requiresFirOnly([], [fir]), true);
  assert.equal(requiresFirOnly([fir, ordinary], []), false);
  assert.equal(requiresFirOnly([fir], [ordinary]), false);
  assert.equal(requiresFirOnly([fir, { count: 0 }], []), true);
  assert.equal(requiresFirOnly([], []), false);
});

test('可卖仅限没有剩余需求的物品，忽略库存是否足量，兼顾开门、备选和设施后续升级', () => {
  const { stashNeedLookup } = require('../src/stash-shot-needs');
  const setup = (overrides = {}) => stashNeedLookup({ enabled:true, mode:'pve', dump:{modes:{pve:{ a:[] }}},
    tasks:[{id:'chem',name:'化学实验',objectives:[
      {id:'plant',type:'plantItem',itemIds:['hose'],requiredKeys:[['door1','door2']]},
      {id:'food',type:'giveItem',itemIds:['bread','juice'],count:2},
    ]}], done:new Set(), completed:new Set(), submitted:{}, prestigeLevel:0,
    hideoutIndex:new Map([['wire',[{module:'bench',level:2,count:4}]]]), levels:{bench:1}, ...overrides });
  const { implicitCarryIds } = require('../renderer/common/implicit-carry');
  const objectives = [{id:'a', type:'mark', text:'标记车辆'}, {id:'b', type:'plantItem', text:'放置摄像头'}];
  const tools = objectives.flatMap(implicitCarryIds);
  assert.equal(tools.length, 2);
  const tasks = [{id:'cam', name:'安放工具', objectives}];
  for (const id of tools) {
    assert.ok(!setup({tasks})(id).canSell);
    assert.ok(setup({tasks, completed:new Set(['a','b'])})(id).canSell);
  }
  const items = new Map([['case',{types:['container']}],['drink',{propsType:'ItemPropertiesFoodDrink'}]]);
  assert.match(setup({items})('case').keepReason,/容器/);
  assert.equal(setup({items, keepFood:true})('drink').keepReason,'自留吃喝');
  assert.ok(setup({items, keepFood:true, foodExceptions:['drink']})('drink').canSell);
  const lookup = setup();
  for (const id of ['door1','door2','hose','wire','juice']) assert.ok(!lookup(id).canSell, id);
  assert.ok(lookup('spare').canSell);
  assert.ok(setup({done:new Set(['chem'])})('hose').canSell);
  assert.ok(setup({completed:new Set(['plant'])})('door1').canSell);
  assert.ok(setup({levels:{bench:2}})('wire').canSell);
  for (const bad of [{enabled:false},{tasks:[]},{hideoutIndex:null},{levels:null}]) assert.ok(!setup(bad)('spare').canSell);
});

test('任务金勾只看已接和未交目标，与自定义保留和卖出开关独立',async()=>{
  const {stashNeedLookup} = require('../src/stash-shot-needs');
  const {slotBadge} = await import('../renderer/common/library-stash.js');
  const setup = (more={})=>stashNeedLookup({tasks:[{id:'t',name:'上交',objectives:[
    {id:'o',type:'giveItem',itemIds:['chip'],foundInRaid:true,count:5}
  ]}],mode:'pve',enabled:true,checked:['t'],done:new Set(),completed:new Set(),submitted:{},taskRows:{a:[]},
  hideoutIndex:new Map([['wire',[]]]),levels:{},...more});
  const fir={fir:true};
  assert.equal(slotBadge(setup()('chip'),fir),'task');
  assert.equal(slotBadge(setup()('chip'),{}),'');
  assert.equal(slotBadge(setup({checked:[]})('chip'),fir),'fir');
  assert.equal(slotBadge(setup({tasks:null})('chip'),fir),'fir');
  assert.equal(slotBadge(setup({completed:new Set(['o'])})('chip'),fir),'fir');
  assert.equal(slotBadge(setup({enabled:false,customKeep:['chip']})('chip'),fir),'task');
  const held=setup({customKeep:['spare']})('spare');
  assert.ok(held.customKeep && !held.canSell);
  assert.equal(setup()('spare').canSell,true);
});
