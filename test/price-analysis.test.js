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
  const q={last:10000,sell:[{t:'A',p:9500},{t:'B',p:4700}]};
  const rows=comparisonRows(q,fleaListingFee(10000,10000));
  assert.equal(rows[0].trader,'A');
  assert.equal(rows[0].percent,100);
  assert.equal(rows[1].value,9400);
  assert.equal(comparisonRows(q,fleaListingFee(10000,10000,1,3))[0].flea,true);
  assert.equal(comparisonRows(q,null).length,2);
  assert.equal(comparisonRows({...q,offers:0},100).length,2);
});
