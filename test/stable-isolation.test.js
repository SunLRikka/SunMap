'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { audit } = require('../tools/audit-season-prices');
const { buildPriceModel } = require('../src/price-model');
const { marketTaskNeeds } = require('../src/market-task-needs');
const { createPriceInsights } = require('../src/price-insight');
const { normalizeLibraryFilters } = require('../renderer/common/library-filters');

const data = {economy:require('../data/economy-dump.json'), market:require('../data/market-dump.json'),
  requirements:marketTaskNeeds(require('../data/requirements-dump.json')),baseline:require('../data/market-baseline.json'),
  supply:require('../data/market-supply.json')};

for (const mode of ['regular','pve']) {
  test(mode+' 全库撤去当前、历史、同类和配方行情，稳定估值及其依据不变',()=>{
    const result = audit(data,mode);
    assert.ok(result.estimated>4000 && result.average24h.count>2500);
    assert.equal(result.changedWhenQuotesHidden,0);
  });
  test(mode+' 所有稳定估值仅在最终区间应用同一涨幅',()=>{
    const base = buildPriceModel(data,mode);
    const raised = buildPriceModel(data,mode,null,12.5);
    for (const row of base.rows.values()) {
      const value = base.stableFor(row), result = raised.stableFor(raised.rows.get(row.id));
      if (!value) { assert.equal(result,null); continue; }
      assert.equal(value.premium,0);
      assert.equal(result.unadjusted,value.mid);
      assert.equal(result.structure.amount,value.mid);
      for (const key of ['low','mid','high']) assert.equal(result[key],Math.round(value[key]*1.125),row.id);
    }
  });
}

test('涨幅仅按模式保存非负两位小数，切换、批量估值和复位不改变成交试算',async t=>{
  const rates={regular:0,pve:0};
  const orig=normalizeLibraryFilters({regular:{stablePremium:3.75},pve:{stablePremium:12.5}});
  for (const bad of [-1,1.234,NaN,Infinity,'2']) {
    assert.deepEqual(normalizeLibraryFilters(orig,{regular:{stablePremium:bad}}),orig);
  }
  const worker=createPriceInsights({workerPath:require.resolve('../src/price-model-worker'),
    premiumFor:mode=>rates[mode],fileFor:name=>path.join(__dirname,'../data',name)});
  t.after(()=>worker.reset());
  const itemId=data.economy.items.find(item=>item.short==='C-3'||item.name==='C-3').id;
  const query=async mode=>{
    const single=await worker.query({mode,itemId});
    assert.equal(single.mid,(await worker.prices(mode,[itemId]))[itemId]);
    const {ask,net,stable}=single.report;
    assert.ok(ask>0 && net>0);
    return {ask,net,mid:stable.mid};
  };
  const pve=await query('pve'), regular=await query('regular');
  rates.pve=12.5;
  assert.deepEqual(await query('pve'),{...pve,mid:Math.round(pve.mid*1.125)});
  assert.deepEqual(await query('regular'),regular);
  rates.pve=0;
  assert.deepEqual(await query('pve'),pve);
});
