'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startedOffers } = require('../tools/build-started-offers');
const { TRADER_IDS, unlockOnStart, missingUnlocks } =
  globalThis.AquaPlayerState = require('../renderer/common/player-state');
const { carrySupply } = require('../src/carry-supply');
const { createBackpackPurchaseLookup, cashOffers, purchaseConditions } = require('../src/backpack-purchase');
const { adviseHandover } = require('../src/handover');
const { cashQuotes } = require('../src/price-constraints');
const { edgeGate } = require('../src/price-evidence');
const economy = require('../data/economy-dump.json');
const snapshot = require('../data/cash-offer-unlocks.json');
const bomber = economy.items.find(i => i.short === 'Bomber');
const task = require('../data/quests-dump.json').tasks.find(t => t.name === '花花公子');
const traderId = TRADER_IDS.ragman;
const gate = { itemId:bomber.id, traderId, level:2, taskUnlock:task.id };
const names = { traderName:() => '服装商', taskName:id => id === task.id ? task.name : id };
const progress = (level, checked = false, done = false) => ({
  playerStatus:{ traders:{ [traderId]:{ level } } },
  checkedTaskIds:checked ? [task.id] : [], doneTaskIds:done ? [task.id] : [],
});

test('接取奖励只取目标商品，排除配件、非报价和同任务完成奖励', () => {
  const offer = { type:'AssortmentUnlock', traderId, loyaltyLevel:2, target:'hat',
    items:[{ _id:'part', _tpl:'attachment' }, { _id:'hat', _tpl:bomber.id }] };
  assert.deepEqual(startedOffers({ [task.id]:{ rewards:{
    Started:[offer, { ...offer,type:'Item' }, { ...offer,target:'unknown' }],
    Success:[{ ...offer,target:'part' }],
  } } }), { [task.id]:[[bomber.id,traderId,2]] });
});

test('接取花花公子只放行相应物品、商人和报价等级，其他前置仍须完成', () => {
  const context = progress(4, true);
  assert.ok(unlockOnStart(task.id,bomber.id,'ragman',2));
  assert.deepEqual(missingUnlocks(gate,context), []);
  for (const override of [{itemId:'other'}, {itemId:undefined}, {level:3}, {traderId:TRADER_IDS.jaeger}]) {
    assert.deepEqual(missingUnlocks({...gate,...override},context).filter(m => m.type==='task'),
      [{type:'task',id:task.id}]);
  }
  assert.deepEqual(missingUnlocks({...gate,taskUnlock:[task.id,'other']},context), [{type:'task',id:'other'}]);
  assert.deepEqual(missingUnlocks({...gate,itemId:'other'},progress(4,false,true)), []);
  assert.deepEqual(missingUnlocks(gate,progress(1,true)), [{type:'trader',id:traderId,level:2}]);
  assert.deepEqual(missingUnlocks(gate,progress(2)), [{type:'task',id:task.id,onStart:true}]);
});

test('Bomber 直购的资料库、携带补购、背包买价和估值证据采用同一任务与信任度条件', async () => {
  const { selectCashOffer, unlockContext } = await import('../renderer/common/offer-unlocks.js');
  for (const mode of ['pve','regular','pvps']) {
    const cash = item => cashOffers(item,mode,economy.fetchedAt,snapshot);
    const offer = cash(bomber).find(o => o.t===traderId);
    assert.equal(offer.level,2);
    assert.equal(offer.taskUnlock,task.id);
    assert.equal(purchaseConditions({...offer,itemId:bomber.id}, names.taskName),'信任度 II · 接取「花花公子」');
    assert.equal(purchaseConditions({...offer,itemId:'other'}, names.taskName),'信任度 II · 完成「花花公子」');
    for (const [level,checked,done,ready] of [[2,false,false,false], [1,true,false,false],
      [2,true,false,true], [4,true,false,true], [2,false,true,true], [1,false,true,false]]) {
      const context = progress(level,checked,done);
      const selected = selectCashOffer([offer],unlockContext(context),true,bomber.id);
      assert.equal(!!selected,ready);
      const result = carrySupply({ids:[bomber.id],items:new Map([[bomber.id,bomber]]),mode,
        context,stock:{},cash,...names})[bomber.id];
      const source = result.sources.find(s => s.kind==='buy' && s.traderId===traderId);
      assert.equal(source.ready,ready);
      assert.match(source.label,/接取「花花公子」/);
      assert.deepEqual(source.tasks,[{id:task.id,name:task.name,done,accepted:checked,onStart:true}]);
      const lookup = createBackpackPurchaseLookup({mode,context,snapshot,fetchedAt:economy.fetchedAt,...names});
      const buy = lookup(bomber).find(s => s.source==='trader');
      assert.equal(buy.state,ready ? 'available' : 'locked');
      if (!checked && !done) assert.equal(buy.reason,'接取任务「花花公子」');
      const access = {traders:{[traderId]:level},done:context.doneTaskIds,checked:context.checkedTaskIds};
      const quote = cashQuotes({id:bomber.id,item:bomber},{mode,economy},true,access).find(s => s.vendor===traderId);
      assert.equal(quote.locked,!ready);
    }
  }
});

test('同一任务的另一件商品在背包买价和携带补购中仍须完成任务', () => {
  const other = {...bomber,id:'other'};
  const mode = 'pve', context = progress(2,true);
  const lookup = createBackpackPurchaseLookup({mode,context,...names});
  assert.equal(lookup(other).find(s=>s.source==='trader').state,'locked');
  const supply = carrySupply({ids:[other.id],items:new Map([[other.id,other]]),mode,context,stock:{},...names});
  const quote = supply[other.id].sources.find(s=>s.kind==='buy');
  assert.equal(quote.ready,false);
  assert.match(quote.label,/完成「花花公子」/);
});

test('商人上交按实际可卖价值评估，不能把接取后可用的直购买价当成回收价', () => {
  const mode = 'pve', context = progress(2,true);
  const offer = bomber.p[mode].buy.find(o=>o.t===traderId);
  const evaluate = buy => {
    const item = {...bomber,p:{[mode]:{...bomber.p[mode],buy}}};
    return adviseHandover([{item,row:1,col:1,fir:false}], {
      mode, pricing:{status:context.playerStatus,traders:economy.traders}, getNeeds:()=>({rows:[]}),
    })[0];
  };
  const baseline = evaluate([]);
  assert.ok(baseline.price>0);
  assert.deepEqual(evaluate([{...offer,p:baseline.price * 10}]),baseline);
});

test('F3 原始兑换配方与估值证据识别接取解锁，多前置未满足时仍标未解锁', () => {
  const recipe = require('../data/market-dump.json').barters.find(r=>r.mode==='pve' &&
    unlockOnStart(r.taskUnlock,r.reward[0].item,r.traderId,r.level));
  const {traderId:vendor,level,taskUnlock:id,reward} = recipe;
  const context = {playerStatus:{traders:{[vendor]:{level}}},checkedTaskIds:[id],doneTaskIds:[]};
  assert.deepEqual(missingUnlocks(recipe,context),[]);
  const access = {traders:{[vendor]:level},checked:[id],done:[]};
  const check = taskUnlock => edgeGate({}, {signature:'offer',group:{vendor,level,output:reward[0].item,
    offers:new Map([['offer',[{taskUnlock}]]])}}, access);
  assert.match(check([id]).status,/^已解锁.*已接取任务/);
  assert.match(check([id,'other']).status,/^未解锁.*前置任务未完成/);
  access.done.push(id);
  assert.match(check(id).status,/^已解锁.*前置任务已完成/);
});
