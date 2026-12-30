'use strict';

// 离线横截面核验。目标物品的当前挂单只用于评分，不能参与参照价格的计算。
const assert = require('node:assert/strict');
const { buildPriceModel, describePrice } = require('../src/price-model');
const { blockedOnFlea } = require('../renderer/common/flea-market');
const data = {
  supply:require('../data/market-supply.json'), economy: require('../data/economy-dump.json'), market: require('../data/market-dump.json'),
  requirements: require('../src/market-task-needs').marketTaskNeeds(require('../data/requirements-dump.json')), baseline: require('../data/market-baseline.json'),
};

function median(errors) {
  if (!errors.length) return null;
  errors.sort((a,b) => a-b);
  const i = Math.floor(errors.length / 2);
  return (errors[i] + errors[errors.length-1-i]) / 2;
}

function medianPercent(errors) {
  return errors.length ? +(100 * median(errors)).toFixed(1) : null;
}

function audit(mode) {
  const model = buildPriceModel(data, mode);
  const errors = [], pairedErrors = [], previousErrors = [];
  const holdout = { peer:[], prior:[], combined:[] };
  const uses = { operations:0, ritual:0, placements:0, handIns:0, upgrades:0, firOnly:0 };
  let vendors = 0, near44 = 0, vendorWins = 0;
  let explanations = 0, estimates = 0, quotes = 0, paired = 0, inside = 0;
  for (const row of model.rows.values()) {
    const { id, item, old, q } = row;
    if (row.operating) uses.operations++;
    if (row.ritual) uses.ritual++;
    if (row.tasks.some(t => t.placement)) uses.placements++;
    if (row.tasks.some(t => !t.placement)) uses.handIns++;
    if (row.upgrades.length) uses.upgrades++;
    if ((row.tasks.length || row.upgrades.length) && !row.direct && !row.facilities) uses.firOnly++;
    const result = describePrice(model, id);
    if (q) quotes++;
    if (q && old) paired++;
    if (!result) continue;
    assert.ok(result.summary.trim(), id);
    assert.doesNotMatch([result.summary, ...result.details].join(' '), /\b(?:NaN|undefined|Infinity)\b/, id);
    explanations++;
    if (result.vendor) {
      vendors++;
      if (Math.abs(result.vendor.sell - q.base*.44) < 1) near44++;
      if (result.vendor.difference < 0) vendorWins++;
    }
    const { low, mid, high, currency } = result;
    if (mid === null) {
      assert.deepEqual([low,high,currency], [null,null,null], id);
      continue;
    }
    assert.ok(mode !== 'pvps' && !blockedOnFlea(item) && currency === 'RUB', id);
    assert.ok([low,mid,high].every(Number.isSafeInteger) && 0 < low && low <= mid && mid <= high, id);
    estimates++;
    if (!q) continue;
    if (low <= q.last && q.last <= high) inside++;
    const error = Math.abs(mid/q.last - 1);
    errors.push(error);
    // 开发时预留末字节能被 4 整除的物品。相同商品、相同快照，比较三种估计方法。
    if (parseInt(id.slice(-2),16) % 4 === 0) {
      const estimate = model.baselineFor(row);
      if (estimate?.recent) {
        holdout.peer.push(Math.abs(estimate.peerMid/q.last-1));
        holdout.prior.push(Math.abs(estimate.recent/q.last-1));
        holdout.combined.push(error);
      }
    }
    if (old) {
      pairedErrors.push(error);
      previousErrors.push(Math.abs(old/q.last - 1));
    }
  }
  return {mode, items:model.rows.size, explanations, estimates, quotes, paired, scored:errors.length, inside,
    medianErrorPct:medianPercent(errors), pairedScored:pairedErrors.length,
    pairedMedianErrorPct:medianPercent(pairedErrors), previousMedianErrorPct:medianPercent(previousErrors),
    uses,vendors,near44,vendorWins,index:model.marketIndex(),
    holdout: { n:holdout.peer.length, peer:medianPercent(holdout.peer), prior:medianPercent(holdout.prior),
      combined:medianPercent(holdout.combined) }};
}

for (const mode of ['regular','pve','pvps']) console.log(JSON.stringify(audit(mode)));

// 可选交叉核对。只读本机资料，输出限聚合数值，不复制用户日志、物品 ID 或 SPT 文件。
function auditSpt(folder) {
  const fs = require('node:fs'), path = require('node:path');
  const read = name => JSON.parse(fs.readFileSync(path.join(folder,'database',name+'.json'),'utf8').replace(/^\uFEFF/,''));
  const { facilities, operatingUse } = require('../renderer/common/market-demand');
  const operating = facilities(data.market);
  const dispatch = read('hideout/production').scavRecipes.flatMap(r => r.requirements.filter(x => x.type === 'Item'));
  const equipment = read('hideout/areas').filter(a => a.type === 4 || a.type === 17)
    .flatMap(a => a.stages[1].bonuses.flatMap(b => b.filter || []));
  const inputs = new Set([...dispatch.map(r => r.templateId), ...equipment]);
  const uses = data.economy.items.filter(i => operatingUse(i.id,'pve',operating));
  assert.deepEqual(new Set(uses.map(i => i.id)),inputs,'SPT 派遣或设施耗材有变化，请复核用途');
  for (const choice of dispatch) {
    const label = operatingUse(choice.templateId,'pve',operating);
    assert.ok(!choice.isSpawnedInSession && label.includes(choice.count.toLocaleString('zh-CN')), 'SPT 派遣用量有变化');
  }
  console.log(JSON.stringify({dispatch:dispatch.length, equipment:equipment.length, operating:inputs.size}));
  const handbook = new Map(read('templates/handbook').Items.map(x => [x.Id,x.Price]));
  const prices = read('templates/prices');
  const {communityItemTax,communityRequirementTax,priceStabilizerEnabled} = read('globals').config.RagFair;
  const {snapshotOffer} = require('../renderer/common/flea-market');
  for (const mode of ['regular','pve']) {
    let paired = 0, sameBase = 0;
    const errors = [];
    for (const item of data.economy.items) {
      const base = item.p?.[mode]?.base;
      const quote = snapshotOffer(item,mode,data.economy.fetchedAt);
      if (base > 0 && handbook.get(item.id) > 0) {
        paired++;
        if (handbook.get(item.id) === base) sameBase++;
      }
      if (quote && prices[item.id] > 0) errors.push(Math.abs(prices[item.id]/quote-1));
    }
    console.log(JSON.stringify({mode,handbook:handbook.size,paired,sameBase,communityItemTax,communityRequirementTax,
      priceStabilizerEnabled,simulatedPrices:errors.length,simulatedErrorPct:medianPercent(errors)}));
  }
}

async function auditSales(logs) {
  const {ledgerSales,estimateMarket,timeSlot} = await import('../renderer/common/market-insights.js');
  const {sales} = require('../src/field-history').readHistory({logs,scanSales:true});
  const now = Date.now();
  for (const mode of ['regular','pve']) {
    const rows = ledgerSales({available:true,mode,sales:sales.filter(s => s.mode === mode)},mode,now)
      .filter(s => s.currency === 'RUB' && s.season === 2);
    if (!rows.length) continue;
    // 每个物品先取误差中位数，再在物品间取中位数，防止一批拆单左右结论。
    const errors = { earlierScan:new Map(), earlierSales:new Map() };
    for (const r of rows) {
      const add = (group, price) => {
        if (!group.has(r.itemId)) group.set(r.itemId,[]);
        group.get(r.itemId).push(Math.abs(price/r.unit-1));
      };
      const quote = data.baseline.history[mode]?.[r.itemId];
      if (quote && Date.parse(data.baseline.early.economyAt) < r.at && quote[0] < r.at && r.at-quote[0] <= 7*86400000)
        add(errors.earlierScan,quote[1]);
      // 收款邮件在同一秒时顺序不可信。回测不给估计器任何当前报价。
      const previous = rows.filter(s => s.itemId === r.itemId && Math.floor(s.at/1000) < Math.floor(r.at/1000));
      if (previous.length < 3) continue;
      const {prediction} = estimateMarket({item:{id:r.itemId},sales:previous,mode,currency:'RUB',slot:timeSlot(r.at),now:r.at});
      if (prediction) add(errors.earlierSales,prediction.mid);
    }
    for (const [source,group] of Object.entries(errors)) {
      const values = [...group.values()];
      console.log(JSON.stringify({mode,source,items:values.length,scored:values.reduce((n,v) => n+v.length,0),
        byItemErrorPct:medianPercent(values.map(median))}));
    }
  }
}

const option = prefix => process.argv.slice(2).find(arg => arg.startsWith(prefix))?.slice(prefix.length);
if (option('--spt=')) auditSpt(option('--spt='));
if (option('--logs=')) auditSales(option('--logs=')).catch(() => {
  console.error('未能读取成交记录，请检查日志目录。');
  process.exitCode = 1;
});
