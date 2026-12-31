'use strict';

// 以同一 UTC 小时切分所有物品。每件物品每种模式只计一次，不读取成交、均价或未来参照品。
const fs = require('node:fs');
const { priorScans, trustedSource } = require('../renderer/common/flea-market');
const { marketObservations, forecastPrice } = require('../src/price-brief');
const HOUR = 3600000;

function quantile(values, p) {
  const a = values.slice().sort((x,y) => x-y);
  const i = (a.length-1)*p, j = Math.floor(i);
  return a[j] + ((a[j+1] ?? a[j])-a[j])*(i-j);
}

// 按物品成对重采样。区间只反映本时段物品组成的不确定性，不能替代按日外推。
function pairedGain(rows) {
  if (rows.length < 30) return null;
  const pairs = rows.map(r => [Math.abs(r.last/r.target-1), Math.abs(r.forecast/r.target-1)]);
  let seed = 20261230;
  const gains = [];
  for (let n=0; n<1000; n++) {
    const last = [], forecast = [];
    for (let i=0; i<pairs.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const [l,f] = pairs[Math.floor(seed/4294967296*pairs.length)];
      last.push(l);
      forecast.push(f);
    }
    gains.push(100*(quantile(last,.5)-quantile(forecast,.5)));
  }
  return [.025,.975].map(p => +quantile(gains,p).toFixed(2));
}

function score(rows) {
  if (!rows.length) return { count:0 };
  const percent = x => +(100*x).toFixed(2);
  const out = { count:rows.length };
  for (const key of ['last','historical','forecast']) {
    const errors = rows.map(r => Math.abs(r[key]/r.target-1));
    out[key] = { mdape:percent(quantile(errors,.5)), p90:percent(quantile(errors,.9)),
      within20:percent(errors.filter(v=>v<=.2+1e-12).length/rows.length),
      meanAbsLog:percent(rows.reduce((s,r)=>s+Math.abs(Math.log(r[key]/r.target)),0)/rows.length) };
  }
  return out;
}

function backtest(economy, mode, cutoff) {
  const end = Date.parse(economy.fetchedAt);
  if (!trustedSource(economy.source) || !['regular','pve'].includes(mode) ||
      !(cutoff < end) || !Number.isSafeInteger(cutoff/HOUR)) throw Error('需要有效的卢布市场和整小时切分时间');
  const rows = [];
  let predicted = 0, observed = 0;
  for (const item of economy.items) {
    const records = marketObservations(item, mode, economy);
    if (!records.length) continue;
    const base = item.p[mode].base;
    const train = priorScans(records, base, cutoff);
    const estimate = forecastPrice(train, cutoff);
    if (estimate) predicted++;
    // 先截断训练序列，再单独读取未来。限定一天，避免长时间停更后跨段比较。
    const future = priorScans(records, base, Math.min(cutoff + 24*HOUR, end+1))
      .filter(r => r[0] >= cutoff).slice(0,3);
    if (future.length < 3) continue;
    observed++;
    if (!estimate) continue;
    rows.push({ target:quantile(future.map(r=>r[1]),.5), last:train.at(-1)[1],
      historical:quantile(train.map(r=>r[1]),.5), forecast:estimate.mid, volatile:estimate.volatile });
  }
  return { mode, predicted, observed, all:score(rows), mdapeGainVsLast95pp:pairedGain(rows),
    stable:score(rows.filter(r=>!r.volatile)), volatile:score(rows.filter(r=>r.volatile)) };
}

if (require.main === module) {
  const value = key => process.argv.slice(2).find(s=>s.startsWith('--'+key+'='))?.slice(key.length+3);
  const file = value('economy'), cutoff = Date.parse(value('cutoff'));
  if (!file || !Number.isFinite(cutoff)) throw Error('请传入 --economy=<快照路径> --cutoff=<UTC 整小时>');
  const economy = JSON.parse(fs.readFileSync(file,'utf8'));
  console.log(JSON.stringify({ fetchedAt:economy.fetchedAt, cutoff:new Date(cutoff).toISOString(),
    modes:['regular','pve'].map(m=>backtest(economy,m,cutoff)) },null,2));
}
module.exports = { backtest };
