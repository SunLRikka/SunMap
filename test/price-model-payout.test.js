'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { buildPriceModel, compactEconomy, describePrice } = require('../src/price-model');
const { createPriceInsights } = require('../src/price-insight');
const { listingOutcome, vendorParity } = require('../renderer/common/flea-market');
const { TRADER_IDS: { jaeger, skier, prapor, peacekeeper } } = require('../renderer/common/player-state');
const snapshot = require('../data/economy-dump.json');
const moon = snapshot.items.find(i => i.short === '私酒');
const orange = snapshot.items.find(i => i.name === '橘子');
const economy = { ...snapshot, items:[moon,orange] };
const market = { barters:[], crafts:[], fetchedAt:economy.fetchedAt };
const status = level => ({ traders:{ [jaeger]:{level}, [skier]:{level} } });

test('私酒和橘子按当前商人等级回收，报告保底、扣费差额、追平价与精简行情一致', () => {
  const original = structuredClone(economy.items);
  for (const [level,moonPrice,orangePrice] of [[1,88000,55932],[2,92000,58474],[3,96000,61017],[4,100000,63559]]) {
    const full = buildPriceModel({ economy,market },'pve',status(level));
    const compact = buildPriceModel({ economy:compactEconomy(economy),market },'pve',status(level));
    for (const [item,buyer,sell] of [[moon,jaeger,moonPrice],[orange,skier,orangePrice]]) {
      const { base,last } = item.p.pve;
      const { net } = listingOutcome(base,last,3);
      const detail = describePrice(full,item.id,true,3);
      assert.equal(full.rows.get(item.id).buyer,buyer);
      assert.deepEqual(detail.vendor,{ sell,net,difference:net-sell,parity:vendorParity(base,sell,3),level:3 });
      assert.equal(detail.report.floor,sell);
      assert.ok(detail.report.cash.includes(sell.toLocaleString('en-US')));
      assert.ok(detail.details.some(line => line.includes(level + ' 级回收')));
      assert.deepEqual(describePrice(compact,item.id,true,3),detail);
    }
  }
  assert.deepEqual(economy.items,original);
});

test('精简行情保留所有商人，可反超一级最高报价，赛季仍不生成卢布跳蚤对比', () => {
  const state = { traders:{ [prapor]:{level:4}, [peacekeeper]:{level:4} } };
  for (const mode of ['pve','pvps']) {
    const model = buildPriceModel({ economy:compactEconomy(economy),market },mode,state);
    for (const [item,buyer,sell] of [[moon,prapor,94000],[orange,peacekeeper,59745]]) {
      const row = model.rows.get(item.id);
      assert.deepEqual([row.buyer,row.sell],[buyer,sell]);
      const detail = describePrice(model,item.id);
      assert.equal(detail.report.floor,mode === 'pvps' ? null : sell);
      if (mode === 'pvps') assert.equal(detail.vendor,null);
    }
  }
});

test('工作线程按请求时的模式和商人档位计算批量保底，换档不复用旧报告或稳定价', async t => {
  // 刻意让历史价低于回收价，确保切换等级后中位价必须跟随保底变化。
  const now = Date.UTC(2026,11,29,14), stamp = new Date(now).toISOString();
  const quote = { scan:stamp, last:65000, avg:65000, offers:17, base:moon.p.pve.base, sell:moon.p.pve.sell,
    scanHistory:[1,2,3].map(h => [now-h*3600000,65000,moon.p.pve.base]) };
  const item = { id:'sample', name:'私酒', minFlea:0, types:[], p:{ pve:quote, regular:{ ...quote,last:66000 } } };
  const fixture = { source:'json.tarkov.dev', fetchedAt:stamp, items:[item],
    traders:{ [jaeger]:{ payRates:{ regular:[44,45,46,47], pve:[44,46,48,50] } } } };
  const files = { 'economy-dump.json':fixture,'market-dump.json':market };
  // 线程会转移整块缓冲区，模拟读盘时也要为每份文件分配独立内存。
  t.mock.method(fs.promises,'readFile',async file => Buffer.from(new TextEncoder().encode(JSON.stringify(files[file] || {})).buffer));
  const states = { pve:status(1), regular:status(4) };
  const service = createPriceInsights({ workerPath:require.resolve('../src/price-model-worker'),
    fileFor:f => f, playerStatusFor:mode => states[mode] });
  t.after(service.reset);
  const order = { mode:'pve',itemId:item.id };
  const pending = service.query(order);
  states.pve = status(2);
  assert.equal((await pending).vendor.sell,88000);
  for (const [mode,level,expected] of [['pve',2,92000],['regular',4,94000],['pve',4,100000],['pve',1,88000]]) {
    states[mode] = status(level);
    const { report,vendor } = await service.query({ ...order,mode });
    assert.equal(vendor.sell,expected);
    assert.equal(report.stable.mid,expected);
    assert.deepEqual(await service.prices(mode,[item.id,item.id]),{ sample:expected });
  }
  assert.equal((await service.query({ ...order,access:{ traders:{ [jaeger]:3 } } })).vendor.sell,96000);
  assert.deepEqual(await service.prices('pve',[item.id]),{ sample:88000 });
  assert.deepEqual(await service.prices('pvps',[item.id]),{});
});
