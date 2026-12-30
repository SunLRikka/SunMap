'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPriceModel,describePrice } = require('../src/price-model');
const { seasonalIndex } = require('../src/season-price');
const { fleaProfit, listingOutcome } = require('../renderer/common/flea-market');
const { build } = require('../tools/build-market-baseline');
const { marketTaskNeeds } = require('../src/market-task-needs');

const now = Date.UTC(2026,11,30,20), iso = t => new Date(t).toISOString();
const source = 'json.tarkov.dev';
const item = (id,price=20000) => ({id,short:id,name:id,minFlea:0,types:['barter'],
  p:{pve:{base:10000,last:price,offers:5,scan:iso(now),avg:price,high24:price*2,low24:price/2,sell:[{t:'a',p:4400}]}}});
function sample(quote=31000,history=[]) {
  const items = Array.from({length:18},(_,i)=>item('row'+i,quote));
  items[0].p.pve.scanHistory = history.map((price,i)=>[now-(i+1)*3600000,price,10000]);
  const economy = {items,source,fetchedAt:iso(now)};
  const baseline = {source,season:3,schema:1,s2:{economyAt:iso(now-86400000),marketAt:iso(now-86400000)},
    prices:Object.fromEntries(items.map(r=>[r.id,[null,8000]])),
    reference:{pve:Object.fromEntries(items.map(r=>[r.id,[13000,10000]]))}};
  const market = {source,fetchedAt:iso(now),barters:[],crafts:[]};
  return {economy,baseline,market};
}
const stable = d => {
  const model = buildPriceModel(d,'pve');
  return model.stableFor(model.rows.get('row0'));
};
test('冻结参照和本品留出。全部实时报价变动、缺单时参考区间不动，基线不能穿越时间',()=>{
  const a = sample(), b=sample(9999999);
  assert.match(stable(a).anchors[0].label,/S2 → S3/);
  for (const i of b.economy.items) i.p.pve.offers = 0;
  assert.deepEqual(stable(a),stable(b));
  b.baseline.s2.economyAt = iso(now+1);
  assert.equal(stable(b),null);
  assert.throws(()=>build({season:1}),/赛季/);
  assert.throws(()=>build({season:3,previous:'bad'}),/快照/);
});
test('多次本品历史修正长期偏差，单次或分歧很大的两次报价无法冲高估值',()=>{
  const empty = stable(sample()).mid;
  assert.equal(stable(sample(80000,[300000])).mid,empty);
  assert.equal(stable(sample(80000,[200000,10000])).mid,empty);
  const s=stable(sample(10,[99000,100000,100000,101000,9000000]));
  assert.equal(s.low,100000);
  assert.equal(s.mid,100000);
  assert.equal(s.high,101000);
  assert.equal(stable(sample(10,[95000,95000])).mid,95000);
});
test('跨季回归留出整组商品，样本不足时无估算',()=>{
  const rows=Array.from({length:360},(_,i)=>({id:i.toString(16).padStart(4,'0'),old:10000,
    premium:0,growth:0,trade:1,craft:0,supply:1,buy:true,direct:0,facilities:0,reference:20000}));
  assert.equal(seasonalIndex(rows.slice(0,100))(rows[0]),null);
  const expect=seasonalIndex(rows)(rows[0]);
  assert.equal(expect.amount,20000);
  rows.forEach((r,i)=>{if(i%4===0) r.reference=500000;});
  assert.deepEqual(seasonalIndex(rows)(rows[0]),expect);
});
test('按批次追溯任务的两级可选路径，排除重复报价、工具、带出和闭环，不影响库存',()=>{
  function recipe(output,units,input,count,mode='pve') {
    return {mode,traderId:'v',level:1,reward:[{item:output,count:units}],
      require:[{item:input,count},{item:'tool',count:1,tool:true}]};
  }
  const d=sample();
  d.economy.items=['a','b','c','tool'].map(id=>item(id));
  d.economy.items.find(i=>i.id==='c').fleaAllowed=false;
  d.market.barters=[recipe('c',2,'b',3),recipe('c',2,'b',2),recipe('c',2,'b',3),
    recipe('b',4,'a',5),recipe('b',1,'c',8),recipe('c',1,'a',100,'regular')];
  d.requirements={modes:{pve:{c:[{name:'埋设',count:3,placement:true},{name:'带出',foundInRaid:true,count:70}]}}};
  const m=buildPriceModel(d,'pve');
  const a=m.rows.get('a');
  assert.equal(a.taskPaths.length,1);
  assert.deepEqual(a.taskPaths[0].steps.map(s=>s.count),[10,6,3]);
  assert.equal(a.tasks.length,0);
  assert.equal(m.rows.get('tool').indirect,0);
  assert.equal(m.rows.get('c').indirect,0);
  assert.equal(m.rows.get('b').indirect,6);
});
test('杀手锋刃三处安放的原料和可展开的任务路径按模式一致',async()=>{
  const d={economy:require('../data/economy-dump.json'),market:require('../data/market-dump.json'),
    requirements:marketTaskNeeds(require('../data/requirements-dump.json'))};
  const {priceReasonHtml}=await import('../renderer/common/price-reason.js');
  for (const mode of ['pve','regular']) {
    const model=buildPriceModel(d,mode);
    const result=describePrice(model,'573475fb24597737fb1379e1');
    const smoke=model.rows.get('573475fb24597737fb1379e1');
    assert.ok(smoke.indirect>=6 && smoke.indirect<100);
    assert.ok(smoke.optionalUses>=1);
    const path=result.report.paths.find(p=>p.task.includes('引路之手'));
    assert.deepEqual(path.steps.map(s=>s.count),[12,3,3]);
    assert.equal(path.placement,true);
    assert.equal(path.steps.at(-1).id,'6afee583485e0a6ca804e6bc');
    const html=priceReasonHtml(result,s=>String(s));
    assert.match(html,/任务用料路径.*引路之手.*阿波罗 ×12.*6Kh5 刺刀 ×3.*杀手锋刃 ×3/);
  }
});
test('理论上限仅根据手续费变化，商人出价只改变比较差额',()=>{
  const none=fleaProfit(2500,1000,2,10), discount=fleaProfit(2500,1000,3,10);
  assert.equal(none.discount,0);
  assert.equal(discount.discount,33);
  assert.ok(discount.net>none.net);
  assert.equal(discount.net,fleaProfit(2500,40000,3,10).net);
  assert.equal(discount.gain,discount.net-1000);
  for (const delta of [-10000,-1,0,1,10000])
    assert.ok(listingOutcome(2500,discount.price+delta,3,.03).net<=discount.net);
  assert.equal(fleaProfit(0,20,3,50),null);
});
