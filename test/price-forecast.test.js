'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPriceModel, describePrice, compactEconomy } = require('../src/price-model');
const { forecastPrice, marketObservations } = require('../src/price-brief');
const { backtest } = require('../tools/audit-price-forecast');
const hour = 3600000, at = h=>Date.UTC(2026,11,29) + h*hour;
const iso = h=>new Date(at(h)).toISOString();
const points = prices=>prices.map((price,i)=>[at(i),price,1000]);
function snapshot(prices, extra = {}) {
  const regular = { base:1000, scan:iso(prices.length-1), offers:4, last:prices.at(-1), sell:[{t:'trader',p:50}],
    scanHistory:points(prices.slice(0,-1)), ...extra };
  return { fetchedAt:regular.scan, source:'json.tarkov.dev', items:[
    { id:'x', name:'样品', types:[], minFlea:0, p:{regular} },
  ] };
}
function describe(economy) {
  return describePrice(buildPriceModel({ economy:compactEconomy(economy),market:{barters:[],crafts:[]} },'regular'),'x');
}

test('预测中值按比例缩放，单次尖峰和极低甩卖有限，连续变价可跟随', () => {
  const predict = xs => forecastPrice(points(xs));
  assert.equal(predict([12000,12000]), null);
  assert.equal(predict([12000,12000,12000]).mid,12000);
  assert.equal(predict([100,100,200]).mid,predict([100,100,1000000]).mid);
  assert.equal(predict([100,100,1]).mid,predict([100,100,50]).mid);
  assert.ok(predict([100,200,200]).mid>180);
  assert.ok(predict([10000,12000,15000]).mid>predict([15000,12000,10000]).mid);
  assert.ok(Math.abs(predict([10000,12000,15000]).mid*2-predict([20000,24000,30000]).mid)<=1);
  const sparse=points([1,2,3]); sparse[0][0]-=30*hour;
  assert.equal(forecastPrice(sparse),null);
});

test('详情含最新扫描，同小时不重复，异常提示与稳定估值分开', async () => {
  const economy=snapshot([10000,10000,10000,500000]);
  const p=economy.items[0].p.regular;
  p.scan=iso(3.5); economy.fetchedAt=p.scan;
  p.scanHistory.push([at(3),30000,1000],[at(4),90000,1000],[at(2.5),90000,999]);
  const result=describe(economy), b=result.report.brief;
  assert.equal(b.scans.length,4);
  assert.deepEqual(b.scans.at(-1), {at:at(3.5),price:p.last,offers:p.offers});
  assert.equal(b.forecast.clipped,true);
  assert.equal(b.forecast.mid,forecastPrice(points([10000,10000,500000])).mid);
  const { priceReasonHtml } = await import('../renderer/common/price-reason.js');
  assert.match(priceReasonHtml(result,String),/短期预测.*3 个有效采样小时.*波动较大/);
  assert.match(priceReasonHtml(result,String),/短期预测.*截至.*\d\d:\d\d/);
  const stale=describe({...economy,fetchedAt:iso(28)}).report.brief;
  assert.ok(stale.active);
  assert.equal(stale.forecast,null);
  assert.equal(describe(snapshot([10000,10000])).report.brief.forecast,null);
  const noBase=describe(snapshot([100,110,120],{base:null})).report.brief;
  assert.deepEqual(noBase.scans,[{at:at(2),price:120,offers:4}]);
  assert.equal(noBase.forecast,null);
});

test('禁售、无挂单、错误币种、来源不明、PvE 镜像和失效数据不产生预测', () => {
  for (const extra of [{currency:'EUR'},{offers:0},{wikiFlea:{offers:0}}]) {
    assert.equal(describe(snapshot([100,100,105,110],extra)).report.brief.forecast,null);
  }
  const s=snapshot([100,100,105,110]), i=s.items[0];
  i.p.pve={...i.p.regular};
  assert.equal(marketObservations(i,'pve',s).length,3);
  assert.deepEqual(marketObservations(i,'pvps',s),[]);
  assert.deepEqual(marketObservations({...i,fleaAllowed:false},'regular',s),[]);
  assert.deepEqual(marketObservations(i,'regular',{...s,source:'unknown'}),[]);
  assert.equal(describe({...s,fetchedAt:iso(55)}).report.brief.forecast,null);
});

test('按共同时间截断，不让下一小时和后续离群挂价进入训练，评分方法同样本', () => {
  const audit = xs => backtest(snapshot(xs),'regular',at(3));
  assert.equal(audit([100,100,100,200,200]).all.count,0);
  const score=audit([100,100,100,200,200,99999,50000]);
  assert.equal(score.all.count,1);
  for (const key of ['last','historical','forecast']) assert.equal(score.all[key].mdape,50);
  assert.deepEqual(score,audit([100,100,100,200,200,200,1]));
  const economy=snapshot([100,100,100,200,200,200]);
  assert.equal(backtest(economy,'regular',at(2)).all.count,0);
  assert.throws(()=>backtest(economy,'regular',at(2.5)),/整小时/);
});

test('回测区间以同一物品配对，方向为上次价误差减去预测误差', () => {
  const sample = snapshot([100,100,1000,100,100,100]);
  assert.equal(backtest(sample,'regular',at(3)).mdapeGainVsLast95pp,null);
  sample.items = Array.from({length:40},(_,i)=>({...sample.items[0],id:String(i)}));
  const result=backtest(sample,'regular',at(3));
  const gain=result.all.last.mdape-result.all.forecast.mdape;
  assert.ok(gain>0);
  assert.deepEqual(result.mdapeGainVsLast95pp,[gain,gain]);
});
