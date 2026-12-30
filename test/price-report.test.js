'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { priceReport } = require('../src/price-report');
const { recipeGroups,buildPriceModel,describePrice,compactEconomy } = require('../src/price-model');
const { listingOutcome } = require('../renderer/common/flea-market');

function fixture() {
  const rows = new Map();
  for (const [id,last] of [['input',150],['rest',200],['alt',800],['result',1200]]) {
    rows.set(id,{ id,q:{last,base:120},item:{ name:id,types:[] },sources:[],actions:[],
      upgrades:[],tasks:[],direct:0,facilities:0 });
  }
  const row = rows.get('input');
  const [group] = recipeGroups([
    ['trade','vendor',1,'result',1,[['input',2],['rest',1]]],
    ['trade','vendor',1,'result',1,[['alt',1]]],
  ]).values();
  row.actions.push({b:2,group,after:group});
  return { row, model:{rows,mode:'pve',economy:{source:'json.tarkov.dev'},short:id=>id} };
}

test('互斥兑换限制产物价值，先扣除其他耗材，再除以用量', () => {
  const {row,model} = fixture();
  const quote = () => priceReport(model,row,{mid:900,peers:10});
  assert.equal(quote().fair,300);
  assert.equal(quote().assessed,1);
  assert.equal(quote().candidates,1);
  model.rows.delete('result');
  assert.equal(quote().fair,300);
  model.rows.delete('rest');
  assert.equal(quote().assessed,0);
  assert.match(quote().demand,/缺少报价/);
  assert.equal(priceReport(model,row,null).fair,null);
});

test('带勾交付不增加可购买件数，商人限价不使用其他模式或外币', () => {
  const {row,model} = fixture();
  row.tasks.push({name:'交付',foundInRaid:true,count:8});
  row.item.p = {pve:{buy:[{p:110,level:3},{p:2,currency:'USD'}]},regular:{buy:[{p:15}]}};
  const quote = () => priceReport(model,row,{mid:400,peers:20});
  assert.equal(quote().fair,110);
  assert.match(quote().demand,/8 件要求带勾/);
  assert.doesNotMatch(quote().demand,/可用购买品/);
  row.item.types.push('noFlea');
  assert.equal(quote().fair,null);
  assert.equal(quote().sale,'');
  model.mode = 'pvps';
  assert.match(quote().headline,/欧元/);
  assert.equal(quote().fair,null);
});

test('快照 T-7 用商人供给解释价差，管理技能仅在情报中心三级生效', () => {
  const economy = compactEconomy(require('../data/economy-dump.json'));
  const item = economy.items.find(i=>i.short==='T-7');
  const model = buildPriceModel({economy,market:require('../data/market-dump.json')},'pve');
  const price = (intel,skill)=>describePrice(model,item.id,true,intel,skill);
  const { report } = price(3,15);
  assert.match(report.demand,/热成像/);
  assert.doesNotMatch(report.demand,/仪式圈/);
  assert.ok(report.fair <= item.p.pve.buy[0].p);
  assert.equal(price(2,15).report.sale,price(2,0).report.sale);
  const { base,last } = item.p.pve;
  assert.ok(report.sale.includes(listingOutcome(base,last,3,.045).net.toLocaleString('zh-CN')));
  assert.notEqual(price(3,0).report.sale,report.sale);
});

test('直购成本正向穿过多级配方，产物回收额反推原料保底，不计工具及本品挂价', () => {
  const { priceConstraints } = require('../src/price-constraints');
  const { row,model } = fixture();
  const direct = (id,p) => { model.rows.get(id).item.p={pve:{buy:[{t:'jaeger',p,level:2}]}}; };
  direct('input',100);
  direct('rest',20);
  const groups = recipeGroups([
    ['trade','v',2,'alt',1,[['input',2],['rest',1]]],
    ['craft','bench',1,'result',2,[['alt',1],['rest',2]]],
    ['trade','v',1,'input',1,[['result',1]]],
  ]);
  row.actions = [...groups.values()].map(group=>({ group,after:group }));
  model.rows.get('result').sell = 110;
  const index = priceConstraints(model);
  assert.equal(index.upper.get('result').price,130);
  assert.equal(index.lower.get('alt').price,180);
  assert.equal(index.lower.get('input').price,80);
  const old = index.independent('input').get('result').price;
  row.q.last = 1;
  assert.equal(priceConstraints(model).independent('input').get('result').price,old);
  assert.equal(priceConstraints(model).lower.get('input').price,80);
});

test('配方闭环没有独立买卖依据时不能自己证明自己的价格', () => {
  const { priceConstraints } = require('../src/price-constraints');
  const { row,model } = fixture();
  const groups = recipeGroups([['trade','v',1,'result',1,[['input',2]]],['craft','bench',1,'input',1,[['result',2]]]]);
  row.actions = [...groups.values()].map(group=>({group,after:group}));
  const index = priceConstraints(model);
  assert.equal(index.lower.size,0);
  assert.equal(index.upper.size,0);
  assert.ok(!index.independent('input').get('result').ids.has('input'));
});

test('伏特加与燃料桶按渠道比较，发电后空桶单独核算制作残值', () => {
  const { recipeValue } = require('../renderer/common/flea-market');
  const economy = compactEconomy(require('../data/economy-dump.json'));
  const model = buildPriceModel({economy,market:require('../data/market-dump.json')},'pve');
  const vodka = economy.items.find(i=>i.short==='伏特加').id;
  const barrel = economy.items.find(i=>i.nameEn==='Metal fuel tank').id;
  const report = describePrice(model,vodka).report;
  assert.equal(report.floor,11000);
  assert.equal(report.ceiling,null);
  assert.equal(report.useMax,47818);
  assert.doesNotMatch(report.headline,/最低价值|待定/);
  assert.equal(report.cash,'商人回收 11,000 ₽');
  assert.match(report.ritual,/25,000.*基准价/);
  const barrelUse = report.evidence.find(e => e.itemId===barrel && e.title.includes('39,824'));
  assert.match(barrelUse.detail,/238,944.*÷ 6/);
  assert.ok(model.market.barters.some(b=>b.mode==='pve' && b.id===barrelUse.recipeId));
  assert.match(report.budget,/31,790.*受兑换条件限制/);
  const route = report.routes[0];
  assert.equal(route.output,'金属燃料桶');
  assert.equal(route.count,6);
  const {options,materialCost} = recipeValue(route,35000,280000);
  assert.equal(materialCost,210000);
  const vendor = options.find(o=>o.source.includes('耶格'));
  assert.equal(vendor.ceiling,39824);
  assert.equal(vendor.saving,28944);
  assert.equal(options.find(o=>o.source==='跳蚤').ceiling,46666);
  assert.match(report.budget,/39,824/);
  const access = {traders:{'5c0647fdd443bc2504c2d371':1,'54cb50c76803fa8b248b4571':2},pmc:18,done:[]};
  const limited = describePrice(model,vodka,true,3,0,access).report;
  const locked = limited.routes[0];
  for (const key of ['floor','ceiling','fair','headline','useMax','ritual']) assert.equal(limited[key],report[key]);
  assert.deepEqual(limited.routes.map(r=>r.ceiling),report.routes.map(r=>r.ceiling));
  assert.ok(limited.evidence.some(e=>e.itemId===barrel && /耶格.*直购/.test(e.title) && /未解锁/.test(e.status)));
  assert.ok(limited.evidence.some(e=>e.recipeId===barrelUse.recipeId && /已解锁/.test(e.status)));
  assert.ok(locked.vendor.locked && locked.marketLocked && !locked.locked);
  const fuel = describePrice(model,barrel).report;
  assert.match(fuel.demand,/发电机.*空桶.*手榴弹箱.*燃料净成本/);
  assert.equal(fuel.routes[0].price,null);
  assert.equal(fuel.routes[0].count,2);
  assert.equal(fuel.ceiling,238944);
  assert.equal(describePrice(model,barrel,true,0,0,access).report.ceiling,238944);
});

test('同一份制造配方保留全部 ID 和解锁任务，个人进度只改变可用性', () => {
  const {row, model} = fixture();
  model.market = {hideout:{modules:[{id:'station',normalizedName:'generator'}]}};
  const [group] = recipeGroups(['first','second'].map(id=>['craft','station',2,'result',1,[['input',2]],'task-'+id,id])).values();
  row.actions=[{group,after:group}];
  model.rows.get('result').item.p={pve:{buy:[{p:500,level:3,t:'vendor',taskUnlock:null},{p:700,level:1,t:'vendor',taskUnlock:null}]}};
  const quote = level => priceReport(model,row,null,true,0,0,{levels:{generator:level},traders:{vendor:1},done:['task-second']});
  const before=quote(1), after=quote(2);
  assert.equal(before.useMax,250);
  assert.equal(after.useMax,250);
  assert.equal(before.routes[0].vendor.price,500);
  assert.ok(before.routes[0].locked && !after.routes[0].locked);
  const first=after.evidence.find(e=>e.recipeId==='first');
  assert.match(first.status,/未解锁.*前置任务未完成/);
  assert.deepEqual(first.taskIds,['task-first']);
  assert.match(after.evidence.find(e=>e.recipeId==='second').status,/已解锁.*前置任务已完成/);
});
