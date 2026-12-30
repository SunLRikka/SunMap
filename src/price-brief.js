'use strict';

const { priorScans, blockedOnFlea } = require('../renderer/common/flea-market');
const { traderName } = require('../renderer/common/display-names');
const { hideoutName } = require('./hideout-names');
// 2026-12-31 同一 PvE 模式下，中文 Wiki 材料页与产物页列出了不同的猎人 4 级配方。
// 只有同时匹配产物、商人、等级及当前材料时才提示。两种配方都到齐后自动解除。
const checks = [
  {
    "mode": "pve",
    "vendor": "5c0647fdd443bc2504c2d371",
    "level": 4,
    "product": "676175789dcee773150c6925",
    "input": "67586af7036d7f3da60c3612",
    "other": "5bc9c1e2d4351e00367fbcf0",
    "count": 2,
    "date": "2026-12-31",
    "spt": {
      "offer": "6b09b9f7deec90b71400994a",
      "version": "5.0.1-RELEASE",
      "taskLock": false
    }
  }
];
function checkRecipes(rows,mode,current) {
  for (const entry of checks) {
    if (entry.mode !== mode) continue;
    const {product,vendor,level,input,other,count}=entry;
    const matches = [...current.values()].filter(g=>g.kind==='trade' && g.output===product &&
      g.vendor===vendor && g.level===level && g.units===1);
    if (!matches.some(g=>g.inputs.get(other)===count) || matches.some(g=>g.inputs.has(input))) continue;
    for (const id of [input,product,other]) {
      const row=rows.get(id);
      if (row) row.dispute=entry;
    }
  }
}
const positive = n => Number.isSafeInteger(n) && n > 0;

// SPT 的容器池、散物池和正式服的搜刮习惯不同。只比较同类物品在相同模拟规则下的相对次序。
// 未收录的物品不能当成掉率为零。并列取平均名次，小类样本不足就只展示来源。
function rankSupply(rows, supply) {
  if (supply?.schema !== 1 || supply.source !== 'SPT' || !supply.maps?.length) return;
  const groups = new Map();
  for (const row of rows.values()) {
    const s = supply.items?.[row.id];
    if (!s || !Number.isFinite(s.loose) || !Number.isFinite(s.container) ||
        s.loose < 0 || s.container < 0 || !(s.loose + s.container > 0)) continue;
    row.spawn = s;
    const cat = row.item.cat;
    if (!cat || blockedOnFlea(row.item)) continue;
    if (!groups.has(cat)) groups.set(cat,[]);
    groups.get(cat).push(row);
  }
  const score = r => r.spawn.loose + r.spawn.container;
  for (const group of groups.values()) {
    if (group.length < 5) continue;
    group.sort((a,b)=>score(a)-score(b));
    let j = 0;
    for (let i=0;i<group.length;i=j) {
      j=i+1;
      while (j<group.length && score(group[i])===score(group[j])) j++;
      for (let k=i;k<j;k++) {
        group[k].supplyRank = (i+j-1)/(group.length-1)-1;
        group[k].supplyGroup = group.length;
        group[k].supplyBelow = i;
        group[k].supplyAbove = group.length-j;
      }
    }
  }
}

function supplyInfo(model,row) {
  const s = row.spawn, data = model.supply;
  if (!s || !data) return null;
  const maps = (s.topMaps || []).map(id=>data.maps.find(m=>m.id===id)).filter(Boolean);
  const containers = (s.topContainers || []).filter(c=>c.share>0 && c.share<=1 && data.containers?.[c.id])
    .map(c=>({name:data.containers[c.id],share:c.share}));
  return {version:data.version,covered:s.maps,total:data.maps.length,maps,containers,
    group:row.supplyGroup,below:row.supplyBelow,above:row.supplyAbove,
    share:s.container/(s.loose+s.container)};
}

function priceBrief(model,row,routes,stable,community) {
  const {mode,economy,season,baseline} = model;
  const p = row.item.p?.[mode];
  const time = Date.parse(p?.scan), fetched = Date.parse(economy.fetchedAt);
  const history = time <= fetched && fetched-time <= 48*3600000 ?
    priorScans(p.scanHistory,p.base,time).map(([at,price])=>({at,price})) : [];
  const latest = row.q && {at:time,price:row.q.last,offers:row.q.offers};
  const scans = latest ? [...history,latest] : history;
  const uses = row.actions.filter(a=>a.b>0);
  const increase = uses.filter(a=>a.change>0).sort((a,b)=>b.change-a.change)[0];
  const decline = row.actions.filter(a=>a.change<0).sort((a,b)=>a.change-b.change)[0];
  const change = !increase || (decline && -decline.change>increase.change) ? decline : increase;
  const budget = routes.find(r=>positive(r.ceiling) && positive(r.total) && r.count>0 && !r.empty);
  const facilities = row.upgrades.filter(u=>!u.fir).map(u=>({
    name:hideoutName(u.station.normalizedName),level:u.level,count:u.count}));
  const direct = row.tasks.filter(t=>!t.foundInRaid).sort((a,b)=>b.count-a.count);
  const fir = row.tasks.filter(t=>t.foundInRaid).reduce((n,t)=>n+t.count,0);
  const path = row.taskPaths?.find(p=>p.placement) || row.taskPaths?.[0];
  const product = path?.steps.at(-1);
  const old = row.old && baseline?.s1?.economyAt ? {season:season-1,price:row.old,at:baseline.s1.economyAt} : null;
  const variation = latest && stable && (latest.price > stable.high ? '高于区间' : latest.price < stable.low ? '低于区间' : '区间内');
  const check=row.dispute;
  const dispute=check && {...check,trader:traderName(check.vendor,'Jaeger',community),
    label:model.name(check.product),a:model.name(check.input),b:model.name(check.other)};
  return {dispute,source:economy.source,fetchedAt:economy.fetchedAt,marketAt:model.market?.fetchedAt,season,mode,scans,old,
    offers:latest?.offers,variation,active:!!latest,
    facilities,direct:direct.slice(0,2).map(t=>({name:t.name,count:t.count})),fir,
    place:path && {task:path.task,material:path.steps[0].count,product:model.name(product.id),count:product.count},
    operating:row.operating || null, trade:uses.filter(a=>a.group.kind==='trade').length,
    craft:uses.filter(a=>a.group.kind==='craft').length, purchase:row.buy, supplyCount:row.supply,
    change:change && {name:model.name(change.group.output),before:change.a,after:change.b,
      next:change.after ? [...change.after.variants.values()].slice(0,1).map(v=>[...v].map(([id,n])=>model.short(id)+' ×'+n).join(' + '))[0]:''},
    budget:budget && {id:budget.outputId,output:budget.output,units:budget.units,count:budget.count,rest:budget.rest,
      label:budget.label,total:budget.total,ceiling:budget.ceiling,channel:budget.channel,locked:budget.locked},
    spawn:supplyInfo(model,row)};
}

module.exports = { rankSupply,priceBrief,checkRecipes };
