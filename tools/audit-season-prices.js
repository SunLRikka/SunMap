'use strict';

// 模型只看静态规则，行情仅用于对照。公开输出只含汇总统计。
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const path = require('node:path');
const { buildPriceModel } = require('../src/price-model');
const { marketTaskNeeds } = require('../src/market-task-needs');
const baseline = require('../data/market-baseline.json');

function snapshot(name) {
  const ref = baseline.s2.ref;
  if (!/^[a-f0-9]{7,40}$/.test(ref)) throw Error('无效快照');
  return JSON.parse(execFileSync('git',['show',ref+':data/'+name+'-dump.json'],{
    cwd:path.resolve(__dirname,'..'),encoding:'utf8',maxBuffer:32*1024*1024,
  }));
}
function medianPercent(list) {
  if (!list.length) return null;
  list.sort((a,b)=>a-b);
  return +(50*(list[(list.length-1)>>1]+list[list.length>>1])).toFixed(1);
}
function score(model, labels) {
  const forecast = [], changed = [];
  let inside = 0;
  for (const [id,actual] of labels) {
    const row = model.rows.get(id);
    if (!row) continue;
    const value = model.stableFor(row);
    if (!value) continue;
    const error = Math.abs(value.mid/actual-1);
    forecast.push(error);
    if (row.actions.some(a=>a.change)) changed.push(error);
    if (value.low <= actual && actual <= value.high) inside++;
  }
  return {count:forecast.length, estimated:medianPercent(forecast),
    changedRecipes:changed.length, changedError:medianPercent(changed), inside};
}
function hidePrices({economy,market,requirements,baseline,supply}, mode) {
  const blind = {...economy,items:economy.items.map(i=>{
    const q=i.p?.[mode];
    if (!q) return {...i,p:{}};
    const {base,feeBase,buy,sell,currency}=q;
    return {...i,p:{[mode]:{base,feeBase,buy,sell,currency}}};
  })};
  const strip = rows => rows.map(({sourcePrice,targetPrice,targetSellerPrice,...recipe})=>recipe);
  const {schema,source,season,s1,s2,inputs} = baseline;
  return {economy:blind,market:{...market,barters:strip(market.barters),crafts:strip(market.crafts)},
    requirements,baseline:{schema,source,season,s1,s2,inputs},supply};
}
function audit({economy,market,requirements,baseline}, mode) {
  const data = { economy,market,requirements,baseline,supply:require('../data/market-supply.json') };
  const blind = buildPriceModel(hidePrices(data,mode), mode);
  const full = buildPriceModel(data, mode);
  const labels = new Map(), averages = new Map();
  let changed = 0, estimated = 0;
  for (const row of full.rows.values()) {
    if (row.q) labels.set(row.id,row.q.last);
    if (Number.isFinite(row.q?.avg) && row.q.avg > 0) averages.set(row.id,row.q.avg);
    const value = blind.stableFor(blind.rows.get(row.id));
    if (value) estimated++;
    if (!isDeepStrictEqual(full.stableFor(row),value)) changed++;
  }
  return {mode,season:baseline.season,estimated,compared:score(blind,labels),
    average24h:score(blind,averages),changedWhenQuotesHidden:changed};
}
if (require.main === module) {
  const data = {economy:snapshot('economy'),market:snapshot('market'),
    requirements:marketTaskNeeds(snapshot('requirements')), baseline};
  if (data.economy.fetchedAt!==baseline.s2.economyAt || data.market.fetchedAt!==baseline.s2.marketAt)
    throw Error('本季快照时间不符');
  for (const mode of ['regular','pve']) {
    const result = audit(data,mode);
    console.log(JSON.stringify(result));
    if (result.changedWhenQuotesHidden) process.exitCode=1;
  }
}
module.exports = {audit,score,medianPercent,hidePrices};
