'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildPriceModel, describePrice } = require('../src/price-model');
const { createPriceInsights } = require('../src/price-insight');
const { bestBackpackPrice } = require('../src/backpack-value');
const { stashOffer, stashEstimate, conditionIndex } = require('../src/stash-assets');
const { listingOutcome } = require('../renderer/common/flea-market');

const time = Date.UTC(2026,11,29,14,20), hour = 3600000;
const stamp = new Date(time).toISOString();
function item(id, last, history = [], extras = {}) {
  const scanHistory = history.map((price,i) => [time - (i+1)*hour, price, 15000]);
  return {id, name:id, short:id, minFlea:0, types:['meds'], p:{pve:{
    scanHistory, scan:stamp, last, avg:last, base:15000, offers:17, sell:[{t:'a',p:8882}],
  }}, ...extras};
}
function model(items, mode='pve', source='json.tarkov.dev') {
  return buildPriceModel({economy:{items, source, fetchedAt:stamp},market:{barters:[],crafts:[],fetchedAt:stamp}},mode);
}
test('无训练集时按回收保底，当前、历史、重复、超龄及未来报价都不参与稳定价', () => {
  for (const last of [20000,900000]) {
    const row = item('sample',last,[38000,39000,40000,41000,2000000]);
    row.p.pve.scanHistory.push([time-hour-1,300,15000],[time+hour,900,15000],[time,800,15000],
      [time-6*hour,700,14999],[time-8*24*hour,600,15000]);
    const m = model([row]);
    const {low,mid,high} = m.stableFor(m.rows.get(row.id));
    assert.deepEqual([low,mid,high],[8882,8882,8882]);
  }
});
test('布洛芬按 8 次止痛折算，无扫描时采用多次装的商人采购成本，单次装不抬高参考', () => {
  const med = (id,uses,seconds,price,buy) => {
    const result=item(id,price,[],{painkiller:{uses,seconds}});
    if (buy) result.p.pve.buy=[{t:'merchant',p:buy}];
    return result;
  };
  const m = model([med('布洛芬',8,280,30000),med('凡士林',3,300,45000,12000),
    med('单次',1,150,100000,100000),med('金星',5,350,50000,50000)]);
  const report = describePrice(m,'布洛芬').report;
  const s = report.stable;
  assert.equal(s.medical[0].price,null);
  assert.equal(report.ask / s.medical[0].uses,3750);
  assert.equal(s.medical.find(x=>x.name==='凡士林').equivalent,Math.round(12000*2240/900));
  assert.equal(s.medical.find(x=>x.name==='单次').equivalent,null);
  assert.equal(s.mid, Math.round((29867+64000)/2));
  assert.ok(s.low > report.floor && s.high > s.mid);
  assert.equal(report.floor,8882);
  assert.equal(report.net,listingOutcome(15000,30000,0,0).net);
});
test('证据不足、禁售、赛季、外币和不受信任的快照不输出稳定价', () => {
  const empty = item('a',15000), good = item('a',15000,[17000,18000,19000]);
  empty.p.pve.sell = [];
  const euro = structuredClone(good);
  euro.p.pve.currency='EUR';
  for (const m of [model([empty]),model([{...good,fleaAllowed:false}]),model([good],'pvps'),model([euro]),model([good],'pve','unknown')]) {
    assert.equal(m.stableFor(m.rows.get('a')),null);
  }
});
test('工作线程批量估值与详情相同，重复 ID、无效 ID、赛季不产生额外报价', async t => {
  const worker=createPriceInsights({workerPath:require.resolve('../src/price-model-worker'),fileFor:n=>path.join(__dirname,'../data',n)});
  t.after(worker.reset);
  const id = require('../data/economy-dump.json').items.find(i=>i.short==='布洛芬').id;
  const [values,detail] = await Promise.all([worker.prices('pve',[id,id,'missing']),worker.query({mode:'pve',itemId:id})]);
  assert.deepEqual(values,{[id]:detail.report.stable.mid});
  assert.equal(values[id],detail.mid);
  assert.equal(detail.report.stable.medical[0].uses,8);
  assert.deepEqual(await worker.prices('pvps',[id]),{});
});
test('背包手动价优先，卖价遵守上架限制，仓库逐件折算未知、过期和部分耐久', () => {
  const a = item('a',30000);
  const stable = {a:49000};
  assert.equal(bestBackpackPrice(a,'pve',{stable}).unitPrice,49000);
  assert.equal(bestBackpackPrice(a,'pve',{strategy:'latest',stable}).unitPrice,30000);
  assert.equal(bestBackpackPrice(a,'pve',{stable,manual:{pve:{a:500}},preferManual:true}).unitPrice,500);
  assert.equal(bestBackpackPrice({...a,fleaAllowed:false},'pve',{stable}).unitPrice,8882);
  assert.equal(stashOffer(a,'pve',{stable,pmcLevel:1}).unitPrice,8882);
  const offer = stashOffer(a,'pve',{stable,pmcLevel:52,intelligence:0,management:0});
  assert.equal(offer.unitPrice,listingOutcome(15000,49000,0,0).net);
  const slots = conditionIndex([{slots:[1,2,null].map(current => ({id:'a',recorded:3,count:1,condition:current && {current,max:8}}))}]).get('a');
  const row = stashEstimate(offer,3,slots);
  assert.equal(row.fullUnitPrice,offer.unitPrice);
  assert.equal(row.subtotal,Math.round(offer.unitPrice*11/8));
  assert.match(row.conditionText,/1\/8 ×1.*2\/8 ×1.*未识别/);
  assert.equal(stashEstimate(offer,2,slots).subtotal,offer.unitPrice*2);
  slots[0].uncertain=true;
  assert.equal(stashEstimate(offer,3,slots).subtotal,offer.unitPrice*3);
});
test('配方卡读取本地毛利，材料和折叠标题转义，缺报价时不展示利润', async () => {
  const { priceReasonHtml }=await import('../renderer/common/price-reason.js');
  const id='01234567890123456789abcd';
  const report = {headline:'估值', evidence:[{title:'<商人>',kind:'trade',itemId:id,units:1,materials:[[id,3]]}]};
  const html = complete => priceReasonHtml({report},s=>String(s).replaceAll('<','&lt;'),false,{
    image:()=> 'app://data/item-icons/a.webp', item:()=>'<测试>', recipe:()=>({complete,profit:1234,cost:2000,value:3234})});
  assert.match(html(true),/price-material product.*毛利 \+1,234 ₽/s);
  assert.match(html(true),/src="app:\/\/data\/item-icons\/a.webp"/);
  assert.doesNotMatch(html(true),/<商人>|<测试>/);
  assert.doesNotMatch(html(false),/price-batch/);
});
