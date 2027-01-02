'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {buildPriceModel,describePrice} = require('../src/price-model');
const {marketTaskNeeds} = require('../src/market-task-needs');
const data = {economy:require('../data/economy-dump.json'), market:require('../data/market-dump.json'),
  supply:require('../data/market-supply.json'), baseline:require('../data/market-baseline.json'),
  requirements:marketTaskNeeds(require('../data/requirements-dump.json'))};
const model = buildPriceModel(data,'regular');
const poster = data.economy.items.find(i=>i.nameEn==='Killa and Tagilla poster');
test('私酒大宗用途减少后不重复放大跨季溢价，无任何扫描或训练快照仍有供需估值',()=>{
  const item=data.economy.items.find(i=>i.short==='私酒');
  const blind={...data.economy,items:data.economy.items.map(i=>{
    const p=i.p?.pve;
    if (!p) return i;
    const {base,buy,sell,currency}=p;
    return {...i,p:{pve:{base,buy,sell,currency}}};
  })};
  const full=buildPriceModel(data,'pve');
  const estimate=m=>m.stableFor(m.rows.get(item.id));
  const result=estimate(full);
  assert.ok(result.structure.decline>.8 && result.structure.timed);
  assert.ok(result.mid>=full.rows.get(item.id).sell && result.mid<=result.structure.alternative*1.1);
  assert.equal(estimate(buildPriceModel({...data,economy:blind},'pve')).mid,result.mid);
  const bare=estimate(buildPriceModel({...data,economy:blind,baseline:null},'pve'));
  assert.ok(bare.mid>=full.rows.get(item.id).sell && bare.structure.alternative>0);
});
test('海报不从历史差价推算收藏溢价，本次挂价和连续历史扫描都不改变静态估值',()=>{
  const p = poster.p.regular;
  function estimate(last,history) {
    const scanHistory = history.map((v,i)=>[Date.parse(p.scan)-(i+1)*3600000,v,p.base]);
    const item = {...poster,p:{regular:{...p,last,scanHistory}}};
    const m = buildPriceModel({...data,economy:{...data.economy,items:data.economy.items.map(i=>i===poster?item:i)}},'regular');
    return m.stableFor(m.rows.get(item.id));
  }
  const a=estimate(100000,[]), b=estimate(5000000,[900000]), c=estimate(100000,[900000,910000,920000]);
  assert.equal(a.structure.collectible,undefined);
  assert.equal(a.structure.anchor,poster.p.regular.base);
  assert.equal(a.structure.amount,a.mid);
  assert.equal(a.mid,b.mid);
  assert.equal(a.mid,c.structure.amount);
  assert.equal(c.mid,a.mid);
  assert.ok(c.low<=c.mid && c.high>=c.mid);
});
test('固定其他条件时，需求增加抬高静态价，容器和散物产出增加则降低静态价',()=>{
  const {stableEstimator} = require('../src/stable-price');
  const row = [...model.rows.values()].find(r=>r.supplyRank!=null && !r.ritual && !r.trade && !r.craft &&
    !r.direct && !r.buy && r.q && model.stableFor(r)?.structure && model.stableFor(r).mid>1.5*r.sell);
  assert.ok(row);
  const {rankSupply} = require('../src/price-brief');
  function staticAmount(direct, frequency) {
    const item = {...row, direct};
    const group = new Map([...model.rows].filter(([,r])=>r.item.cat===item.item.cat).map(([id,r])=>[id,{...r}]));
    group.set(item.id,item);
    rankSupply(group,{...data.supply,items:{...data.supply.items,
      [item.id]:{...row.spawn,loose:frequency,container:frequency}}});
    return stableEstimator({...model,baselineFor:()=>model.baselineFor(row)})(item).structure.amount;
  }
  const regular = staticAmount(0,.01);
  assert.ok(staticAmount(5,.01)>regular);
  assert.ok(staticAmount(0,100)<regular);
});
test('常规、PvE 的任务用料逐级连到实际配方，工具不计消耗，任务和配方可跳转',async()=>{
  const {priceReasonHtml} = await import('../renderer/common/price-reason.js');
  const quests=structuredClone(require('../data/quests-dump.json'));
  require('../src/quests-data').applyQuestsOverlay(quests,require('node:path').resolve(__dirname,'../data'));
  const ids=new Set(quests.tasks.map(t=>t.id)), names=new Set(quests.tasks.map(t=>t.name));
  for (const m of [model,buildPriceModel(data,'pve')]) {
    const recipes = new Map([...data.market.crafts,...data.market.barters].filter(r=>r.mode===m.mode).map(r=>[r.id,r]));
    let depth = 0;
    for (const row of m.rows.values()) for (const {steps,taskId,task} of row.taskPaths) {
      assert.ok(taskId ? ids.has(taskId) : names.has(task),task);
      depth=Math.max(depth,steps.length);
      assert.equal(new Set(steps.map(s=>s.id)).size,steps.length);
      for (let i=0;i<steps.length-1;i++) {
        const {id,count,recipe:r} = steps[i];
        const entry=recipes.get(r.recipeId);
        assert.equal(entry.reward[0].item,steps[i+1].id);
        assert.equal(r.batches,Math.ceil(steps[i+1].count/entry.reward[0].count));
        const units=entry.require.filter(u=>u.item===id && !u.tool).reduce((sum,u)=>sum+u.count,0);
        assert.equal(count,Math.ceil(r.batches*units));
      }
    }
    assert.ok(depth>3);
    const l=describePrice(m,data.economy.items.find(i=>i.short==='阿波罗').id);
    const html=priceReasonHtml(l,String,true);
    assert.match(html,/price-chain.*data-act="map-detail".*data-act="recipe-detail"/);
    assert.match(html,/<dialog.*任务用料如何推算.*从任务要求的成品逐步反查制作和兑换配方.*条可选路线/);
    assert.doesNotMatch(html.split('<dialog')[0],/计算与 ID|扫描记录|主图等权|成交价未知/);
  }
});
test('海报试算与商人直购信息可读，技术细节单独打开',async()=>{
  const {priceReasonHtml}=await import('../renderer/common/price-reason.js');
  const html = priceReasonHtml(describePrice(model,poster.id),String,true);
  assert.match(html,/estimate-value.*stable-premium.*PVP 全物品统一涨幅.*技术细节.*data-trial-card.*price-material/);
  assert.doesNotMatch(html,/收藏需求假设|上季海报差价|训练样本|跨季供需折算/);
  const row = [...model.rows.values()].find(r=>r.spawn && r.buy && r.q);
  const price = describePrice(model,row.id);
  const offer = price.report.evidence.find(e=>e.directPurchase);
  assert.ok(offer?.vendor);
  assert.ok(priceReasonHtml(price,String).split('<dialog')[0].includes(offer.title));
});
