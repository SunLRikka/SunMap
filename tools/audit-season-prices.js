'use strict';

// 历史回放冻结校准期和检验期，不读个人成交记录。公开输出只含汇总统计。
const { execFileSync } = require('node:child_process');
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
  const old = [], forecast = [], movement = [], changed = [];
  let inside = 0;
  for (const [id,actual] of labels) {
    const row = model.rows.get(id);
    if (!row?.old) continue;
    const value = model.stableFor(row);
    if (!value) continue;
    const error = Math.abs(value.mid/actual-1);
    forecast.push(error);
    old.push(Math.abs(row.old/actual-1));
    if (row.actions.some(a=>a.change)) changed.push(error);
    movement.push(Math.abs(value.mid/row.old-1));
    if (value.low <= actual && actual <= value.high) inside++;
  }
  return {count:old.length, previous:medianPercent(old), estimated:medianPercent(forecast),
    changedRecipes:changed.length, changedError:medianPercent(changed), inside, movement:medianPercent(movement)};
}
function audit({economy,market,requirements,baseline}, mode) {
  const data = { economy,market,requirements,baseline,supply:require('../data/market-supply.json') };
  const full = buildPriceModel(data, mode);
  const labels = new Map();
  for (const row of full.rows.values()) if (row.q) labels.set(row.id,row.q.last);
  // 目标快照只提供物品属性、商人收购与已生效的配方。最低价、均价和扫描历史一律遮蔽。
  const blind = {...economy,items:economy.items.map(i=>{
    const q=i.p?.[mode];
    if (!q) return i;
    const {base,buy,sell,currency}=q;
    return {...i,p:{[mode]:{base,buy,sell,currency}}};
  })};
  const opening = Object.fromEntries(Object.entries(baseline.history[mode]).map(([id,[,price,base]])=>[id,[price,base]]));
  const run = reference => buildPriceModel({...data,economy:blind,baseline:{...baseline,reference:{[mode]:reference}}},mode);
  const prior = run(opening);
  // 同日横向验证再遮蔽四分之一商品。不把同一批待估商品彼此当成参照。
  const holdout = id=>parseInt(id.slice(-2),16)%4===0;
  const training = Object.fromEntries(Object.entries(baseline.reference[mode]).filter(([id])=>!holdout(id)));
  const subset = new Map([...labels].filter(([id])=>holdout(id)));
  const frozen = run(baseline.reference[mode]);
  let changed = 0;
  for (const row of full.rows.values()) {
    if (full.stableFor(row)?.mid !== frozen.stableFor(frozen.rows.get(row.id))?.mid) changed++;
  }
  return {mode, season:baseline.season, temporal:score(prior,labels), holdout:score(run(training),subset),
    changedWhenQuotesHidden:changed};
}
if (require.main === module) {
  const data = {economy:snapshot('economy'),market:snapshot('market'),
    requirements:marketTaskNeeds(snapshot('requirements')), baseline};
  if (data.economy.fetchedAt!==baseline.s2.economyAt || data.market.fetchedAt!==baseline.s2.marketAt)
    throw Error('本季快照时间不符');
  for (const mode of ['regular','pve']) console.log(JSON.stringify(audit(data,mode)));
}
module.exports = {audit,score,medianPercent};
