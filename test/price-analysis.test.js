'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {syncWikiFlea} = require('../src/wiki-flea');
const {fleaListingFee} = require('../renderer/common/flea-market');
const analysis = import('../renderer/common/price-analysis.js');
const end = Date.parse('2026-01-02T08:00:00Z');
const stamp = hours => new Date(end-hours*3600000).toISOString();
const rub = n => n + ' ₽';

test('Wiki 曲线按时间去重和过滤，跨年、乱序、坏值与当前价不会污染历史区间', async () => {
  const {priceAnalysis,chartHtml} = await analysis;
  const q = {last:90, wikiFlea:{at:end, history:[
    ['01-02 14:00',99,140], ['12-29',70,160], [stamp(1),100,130], [stamp(1),105,135],
    [stamp(170),1,99999], [stamp(-1),5,6], ['02/31',5,6], ['坏值',1,1], ['15:30',110,99],
  ]}};
  const day = priceAnalysis(q,24);
  assert.deepEqual(day.points.map(p=>p.low),[99,105]);
  assert.ok(day.position<0);
  assert.match(day.label,/偏低/);
  const week = priceAnalysis(q,168);
  assert.equal(week.points.length,3);
  assert.deepEqual([week.low,week.high],[70,160]);
  const html = chartHtml(day,rub);
  for(const part of ['<polyline','<polygon','price-current','left:0%','中文 Wiki']) assert.ok(html.includes(part));
  assert.doesNotMatch(html,/NaN|Infinity|坏值/);
});

test('24 小时汇总不能杜撰 7 天曲线，无报价、持平与区间外高价均正确处理', async () => {
  const {priceAnalysis,chartHtml} = await analysis;
  const q = {last:200, low24:80, high24:150, updated:stamp(0)};
  assert.match(priceAnalysis(q,24).label,/慎买/);
  assert.match(chartHtml(priceAnalysis(q,24),rub),/left:100%/);
  assert.doesNotMatch(chartHtml(priceAnalysis(q,168),rub),/range-track|polyline/);
  assert.equal(priceAnalysis({...q,offers:0},24).position,null);
  assert.equal(priceAnalysis({...q,low24:150},24).position,null);
  assert.match(priceAnalysis({...q,sell:[{p:195}]},24).label,/回收价/);
});

test('常规行情只积累不同扫描时间的真实旧价，分模式，过期丢弃，不访问 Wiki', async () => {
  const {priceAnalysis} = await analysis;
  const item = (ago,last) => ({id:'one',p:{regular:{updated:stamp(ago),last},pve:{updated:stamp(ago),last:200}}});
  const current = item(0,120), old = item(3,100);
  old.p.regular.samples = [[end-180*3600000,1],[end-50*3600000,80]];
  await syncWikiFlea([current],[old],{fetchPage:()=>assert.fail()});
  assert.deepEqual(priceAnalysis(current.p.regular,24).points.map(p=>p.low),[100]);
  assert.deepEqual(priceAnalysis(current.p.regular,168).points.map(p=>p.low),[80,100]);
  assert.deepEqual(priceAnalysis(current.p.pve,24).points.map(p=>p.low),[200]);
});

test('商人条形对比计入单件手续费、情报中心折扣，禁止交易和无挂单时省略跳蚤', async () => {
  const {comparisonRows} = await analysis;
  const q={last:10000,sell:[{t:'A',p:9200},{t:'B',p:4700}]};
  const rows=comparisonRows(q,fleaListingFee(10000,10000));
  assert.equal(rows[0].trader,'A');
  assert.equal(rows[0].percent,100);
  assert.equal(rows[1].value,9000);
  assert.equal(comparisonRows(q,fleaListingFee(10000,10000,1,3))[0].flea,true);
  assert.equal(comparisonRows(q,null).length,2);
  assert.equal(comparisonRows({...q,offers:0},100).length,2);
});

test('七天优先使用真实扫描，同小时去重，基价变更、过期、未来及伪时间点不入图', async () => {
  const {priceAnalysis,chartHtml} = await analysis;
  const at = h=>end-h*3600000;
  const record = {scan:stamp(0),updated:stamp(-20),last:180,offers:3,base:90,
    scanHistory:[[at(24),120,90],[at(24.5),118,90],[at(168),100,90],[at(3),140,90],
      [at(3.1),137,90],[at(3.7),110,90],[at(1),1,70],[at(169),1,90],[at(-1),200,90],[end,250,90]],
    samples:[[at(10),50]],wikiFlea:{at:at(-30),history:[[stamp(5),15,999]]}};
  const item = {id:'x',p:{regular:record}};
  const context = {mode:'regular',item,economy:{source:'json.tarkov.dev',fetchedAt:stamp(-1)}};
  const day = priceAnalysis(record,24,context), week = priceAnalysis(record,168,context);
  assert.deepEqual(day.points.map(p=>p.low),[120,137,140]);
  assert.deepEqual(week.points.map(p=>p.low),[100,118,120,137,140]);
  assert.equal(week.end,end);
  assert.equal(week.fromWiki,false);
  const html = chartHtml(week,rub,300);
  assert.match(html,/本地扫描 · 最低挂价.*稳定估值.*<path class="price-guide".*<polyline.*price-current/);
  assert.match(html,/区间 100 ₽ 至 180 ₽，稳定估值 300 ₽/);
  assert.doesNotMatch(html,/NaN|Infinity|polygon|中文 Wiki/);
  assert.doesNotMatch(chartHtml(week,rub,0),/price-guide/);
  assert.doesNotMatch(chartHtml(priceAnalysis({...record,scan:null,samples:[],wikiFlea:null},168),rub),/polyline/);
});

test('随包旧挂单仅补同模式可信快照，24 小时无记录不补点，无挂单不延长折线', async () => {
  const {priceAnalysis,chartHtml} = await analysis;
  const q = {scan:stamp(0),last:110,offers:1,base:90};
  const economy = {source:'json.tarkov.dev',fetchedAt:stamp(-1)};
  const baseline = {schema:1,source:economy.source,s2:{economyAt:stamp(1)},
    history:{regular:{x:[end-48*3600000,80,90]},pve:{x:[end-48*3600000,220,90]}}};
  const render = (hours,record=q,override={}) => priceAnalysis(record,hours,{
    item:{id:'x',p:{regular:record}},mode:'regular',baseline,economy,...override});
  assert.deepEqual(render(168).points.map(p=>p.low),[80]);
  assert.match(chartHtml(render(168),rub),/polyline/);
  assert.doesNotMatch(chartHtml(render(24),rub,100),/polyline|price-guide/);
  for (const patch of [{base:99},{currency:'EUR'},{scan:stamp(-2)},{scan:stamp(80)}]) {
    assert.deepEqual(render(168,{...q,...patch}).points,[]);
  }
  for (const override of [{mode:'pvps'},{baseline:{...baseline,source:'other'}},
    {baseline:{...baseline,s2:{economyAt:stamp(-2)}}},{economy:{...economy,source:'other'}}]) {
    assert.deepEqual(render(168,q,override).points,[]);
  }
  const none = render(168,{...q,offers:0,scanHistory:[[end-10*3600000,75,90]]});
  assert.match(chartHtml(none,rub),/polyline/);
  assert.doesNotMatch(chartHtml(none,rub),/price-current/);
});

test('价格简报与详情采用同一组挂价，随包基准不增加短期预测样本', () => {
  const {buildPriceModel,describePrice} = require('../src/price-model');
  const source = 'json.tarkov.dev', fetchedAt = stamp(0), id = 'fixture';
  const regular = {scan:fetchedAt,last:150,offers:2,base:90,scanHistory:[[end-3600000,110,90]]};
  const economy = {source,fetchedAt,items:[{id,name:'示例',types:[],p:{regular}}]};
  const baseline = {schema:1,source,s2:{economyAt:stamp(1)},history:{regular:{[id]:[end-7200000,80,90]}}};
  const model = buildPriceModel({economy,baseline,market:{crafts:[],barters:[]}},'regular');
  const brief = describePrice(model,id).report.brief;
  assert.deepEqual(brief.scans.map(p=>p.price),[80,110,150]);
  assert.equal(brief.forecast,null);
});
