'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stashOffer, stashEstimate, stashUnitValue } = require('../src/stash-assets');
const { bestBackpackPrice } = require('../src/backpack-value');
const { backpackPreview, previewIds } = require('../src/backpack-preview');
const { bestTraderOffer, traderOffers } = require('../renderer/common/trader-payout');
const { fleaDiscount } = require('../renderer/common/flea-market');

const quote = { base: 50000, sell: [{ t: 'A', p: 20000 }, { t: 'B', p: 22000 }] };
const item = { id: previewIds[1], name: '瓶装水', w: 1, h: 2, types: ['noFlea'], p: { pve: quote, pvps: quote } };
const pricing = {
  status: { traders: { A: { level: 3 }, B: { level: 1 } } },
  traders: { A: { payRates: { pve: [40, 44, 48, 52], pvps: [40, 41, 42, 43] } } },
};

test('仓库、背包和设置预览按各模式的商人等级重新选择最高回收价', () => {
  for (const [mode, traderId, price] of [['pve', 'A', 24000], ['pvps', 'B', 22000]]) {
    const offer = stashOffer(item, mode, pricing);
    assert.equal(offer.traderId, traderId);
    assert.equal(offer.unitPrice, price);
    assert.equal(stashEstimate(offer, 2).subtotal, price * 2);
    assert.equal(stashUnitValue(item, mode, pricing), price);
    assert.deepEqual(stashOffer(item, mode, { ...pricing, priceOnly: true }), { unitPrice: price });
    const preview = backpackPreview(new Map([[item.id, item]]), mode, {}, { ...pricing, strategy: 'trader' });
    assert.equal(preview.rows[0].traderId, traderId);
    assert.equal(preview.rows[0].unitPrice, price);
    assert.equal(preview.rows[0].perSlot, price / 2);
  }
  assert.equal(stashOffer(item, 'pve').traderId, 'B');
  assert.equal(quote.sell[0].p, 20000);
});

test('背包用修正后的回收价比较稳定估值、跳蚤挂价并保留手动优先规则', () => {
  const listed = { ...item, types: [], p: { pve: { ...quote, offers: 5, last: 23000 } } };
  const price = extra => bestBackpackPrice(listed, 'pve', { ...pricing, ...extra });
  assert.equal(price({ strategy: 'latest' }).priceSource, 'trader');
  assert.equal(price({ stable: { [item.id]: 23000 } }).unitPrice, 24000);
  assert.equal(price({ stable: { [item.id]: 25000 } }).priceSource, 'stable');
  assert.equal(price({ preferManual: true, manual: { pve: { [item.id]: 10000 } } }).unitPrice, 10000);
});

test('商人回收价去除无效或非卢布报价，排序不修改原快照', () => {
  const sell = Object.freeze([null, { t:'a',p:300 }, { t:'b',p:400,currency:'RUB' }, { t:'c',p:900,currency:'USD' },
    {t:'d',p:1000,currency:'EUR'}, {t:' ',p:800}, {t:'a',p:0}, {t:'a',p:900.5}, {t:'a',p:'600'}, {p:500}]);
  assert.deepEqual(traderOffers({sell}), [sell[2],sell[1]]);
  assert.equal(bestTraderOffer({sell}), sell[2]);
  assert.equal(bestTraderOffer({sell:sell.slice(3)}), null);
});

test('解锁弹药按背包毛价与仓库净价分开计算，明确禁售或零挂单时旧估值不能恢复交易', () => {
  const ammo = { id:'ammo', types:['ammo','noFlea'], minFlea:25 };
  const prices = { base:10000, last:10000, avg:10000, offers:5, sell:[{t:'A',p:5000}] };
  const options = { intelligence:3, status:{ pmcLevel:25, skills:{ HideoutManagement:{level:50} } } };
  const sample = { ...ammo, p:{pve:prices} };
  assert.equal(bestBackpackPrice(sample,'pve',options).unitPrice,10000);
  assert.equal(stashOffer(sample,'pve',options).unitPrice,9450);
  assert.equal(stashOffer(sample,'pve',{...options,pmcLevel:24}).unitPrice,5000);
  for (const patch of [{offers:0,wikiFlea:{offers:3}}, {wikiFlea:{offers:0}}, {offers:-1}, {currency:'USD'}]) {
    const listed = { ...ammo, p:{pve:{...prices,...patch}} };
    assert.equal(bestBackpackPrice(listed,'pve',{ stable:{ammo:50000} }).unitPrice,5000);
    assert.equal(stashOffer(listed,'pve',options).unitPrice,5000);
    assert.equal(stashUnitValue(listed,'pve',options),5000);
  }
  assert.equal(bestBackpackPrice({...sample, fleaAllowed:false},'pve').unitPrice,5000);
  assert.equal(fleaDiscount(3,51).extra,.15);
  assert.equal(fleaDiscount(3,50).extra,.15);
  assert.equal(fleaDiscount(3,49).extra,.147);
  const {fleaListingFee}=require('../renderer/common/flea-market');
  assert.equal(fleaListingFee(10000,10000,1,3,.15),550);
  assert.equal(fleaListingFee(10000,10000,1,3,.151),null);
  assert.equal(fleaListingFee(10000,10000,1,0,.45),550);
  assert.equal(fleaDiscount(2,51).extra,0);
  for (const invalid of [-1,3.1,52,'50']) assert.equal(fleaDiscount(3,invalid).extra,0);
});
