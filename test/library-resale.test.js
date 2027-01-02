'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeLibraryFilters } = require('../renderer/common/library-filters');
const { fleaListingFee } = require('../renderer/common/flea-market');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
const load = import('../renderer/common/library-resale.js');

function sample() {
  const buy = [
    {t:'first',p:1200,level:1,taskUnlock:null},
    {t:'second',p:1000,level:3,taskUnlock:'quest'},
    {t:'first',p:2001,level:2,taskUnlock:null},
  ];
  const product = {id:'product',minFleaSell:25,p:{pve:{buy,base:2001,last:2001,offers:1}}};
  const part = {id:'part',p:{pve:{last:1200,offers:1}}};
  const recipe = {id:'r',mode:'pve',traderId:'second',level:2,taskUnlock:null,
    require:[{item:'part',count:2}],reward:[{item:'product',count:6}]};
  const data = {economy:{items:[product,part]},market:{barters:[recipe,{...recipe,id:'other',mode:'regular'}]}};
  const context = {playerStatus:{pmcLevel:25,traders:{first:{level:1},second:{level:2}}}};
  return { data,context,part,recipe,product };
}

test('同物品按报价保留不同商人、解锁任务与兑换，直购竞争可选隐藏，多件按整批扣费', async () => {
  const {resaleOffers,filterResale} = await load;
  const {data,context} = sample();
  const {rows,skipped} = resaleOffers(data,'pve',context);
  assert.equal(new Set(rows.map(r=>r.key)).size,3);
  assert.ok(rows.every(r=>r.direct===1200 && r.profit>0));
  assert.equal(skipped.profit,1);
  const selected = (filters={},unlocked=false) => filterResale(rows,filters,unlocked);
  assert.equal(selected({resaleHideDirect:true}).length,0);
  assert.equal(selected({resaleTraders:[]}).length,0);
  assert.equal(selected({resaleTraders:['second']}).length,2);
  assert.equal(selected({resaleTraders:['second'],resaleLevel:'3',resaleKind:'cash'})[0].buy,1000);
  assert.equal(selected({},true).length,2);
  assert.deepEqual(selected({resaleLevel:'3'})[0].missing.map(m=>m.type),['trader','task']);
  const [barter] = selected({resaleKind:'barter'});
  assert.equal(barter.recipe.id,'r');
  assert.equal(barter.buy,2400);
  assert.equal(barter.fee,fleaListingFee(2001,2001,6));
  assert.equal(barter.profit,2001*6-2400-barter.fee);
});

test('禁售和空挂单不参与，材料缺失不当零成本，估算材料可单独过滤，任务解锁与上架等级独立', async () => {
  const {resaleOffers,filterResale} = await load;
  const {data,context,part,product,recipe} = sample();
  const offers = () => resaleOffers(data,'pve',context);
  context.playerStatus.pmcLevel = 24;
  assert.equal(filterResale(offers().rows,{},true).length,0);
  context.playerStatus.pmcLevel = 25;
  context.playerStatus.traders.second.level = 3;
  context.doneTaskIds = new Set(['quest']);
  assert.equal(filterResale(offers().rows,{},true).length,3);
  part.p.pve = {avg:950,offers:0};
  assert.equal(offers().rows.find(r=>r.recipe).estimated,true);
  assert.equal(filterResale(offers().rows,{resalePriced:true}).length,2);
  recipe.require.push({item:'unknown',count:2});
  assert.equal(offers().skipped.cost,1);
  assert.equal(offers().rows.length,2);
  product.fleaAllowed = false;
  assert.equal(offers().rows.length,0);
  product.fleaAllowed = true;
  product.p.pve.offers = 0;
  assert.equal(offers().rows.length,0);
  assert.equal(resaleOffers(data,'pvps',context).rows.length,0);
});

test('倒卖筛选按模式保存，允许全不选，清空后可回到全部，不串用交换商人', () => {
  const filters = {resaleTraders:['first','second'],resaleLevel:'3',resaleKind:'barter',resaleHideDirect:true,resalePriced:false};
  const stored = normalizeLibraryFilters({pve:filters,regular:{resaleTraders:[],resaleLevel:'9',resaleKind:'other'}});
  assert.deepEqual(stored,{pve:filters,regular:{resaleTraders:[]}});
  const edited = normalizeLibraryFilters(stored,{pve:{resaleTraders:'',resaleHideDirect:false,trader:'third'}});
  assert.deepEqual(edited.pve,{...filters,resaleTraders:'',resaleHideDirect:false,trader:'third'});
});
