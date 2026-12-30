'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { TRADER_IDS } = globalThis.AquaPlayerState = require('../renderer/common/player-state');
const { jaeger } = TRADER_IDS;
let recipeAccess, cashOfferSnapshotFor;
test.before(async () => {
  ({ recipeAccess } = await import('../renderer/common/recipe-access.js'));
  ({ cashOfferSnapshotFor } = await import('../renderer/common/offer-unlocks.js'));
});

const context = (recipeStock = {}) => ({
  recipeStock, doneTaskIds:new Set(['done']), playerStatus:{ pmcLevel:22, traders:{ [jaeger]:{ level:1 } } },
});
const offer = (p, extra) => ({ t:'jaeger', level:1, taskUnlock:null, p, ...extra });
function mat(id, count, record = {}, extra = {}) {
  return { id, count, unit:1, name:id, tool:false,
    item:{ id, minFlea:0, p:{ regular:{ last:90, offers:2, ...record } }, ...extra } };
}

test('Kite 火药实测快照，22 级可向 1 级 Jaeger 补足 120 发 HP，钳子在库', () => {
  const economy = require('../data/economy-dump.json');
  const market = require('../data/market-dump.json');
  const overlay = require('../data/cash-offer-unlocks.json');
  const items = new Map(economy.items.map(i => [i.id,i]));
  const product = economy.items.find(i => i.nameEn === 'Gunpowder "Kite"');
  const hp = economy.items.find(i => i.nameEn === '5.45x39mm HP');
  for (const mode of ['regular','pve','pvps']) {
    const recipe = market.crafts.find(r => r.mode === mode && r.reward[0].item === product.id &&
      r.require.some(i => i.item === hp.id && i.count === 120));
    const mats = recipe.require.map(i => ({ id:i.item, item:items.get(i.item), count:i.count, tool:i.tool }));
    const tool = mats.find(i => i.tool);
    const state = context({ [tool.id]:{ total:1 } });
    const snapshot = cashOfferSnapshotFor(overlay, economy, mode);
    const result = recipeAccess(mats, mode, state, snapshot);
    const ammo = result.mats.find(i => i.id === hp.id);
    assert.equal(result.ready,false);
    assert.equal(result.reachable,true);
    assert.equal(result.missingCount,1);
    assert.equal(ammo.source,'trader');
    assert.equal(ammo.traderId,jaeger);
    assert.equal(ammo.gap,120);
    assert.equal(ammo.buyUnit,66);
    assert.equal(result.buyCost,7920);
    assert.equal(result.mats.find(i => i.tool).source,'stock');
    state.recipeStock[hp.id] = { total:20, fir:15 };
    assert.equal(recipeAccess(mats,mode,state,snapshot).buyCost,6600);
    state.playerStatus.traders = {};
    const locked = recipeAccess(mats,mode,state,snapshot);
    assert.equal(locked.reachable,false);
    assert.equal(locked.buyCost,null);
    if (mode !== 'pvps') assert.match(locked.mats.find(i => i.id === hp.id).reason,/25/);
  }
});

test('失败、未录入、明确为空及持有充足各自保留，禁止扣减其他模式库存', () => {
  const row = mat('part',2);
  const failed = recipeAccess([row],'regular',context(null));
  assert.deepEqual([failed.ready,failed.reachable,failed.missingCount,failed.buyCost],[false,false,null,null]);
  assert.equal(failed.mats[0].held,null);
  assert.equal(failed.mats[0].gap,null);
  assert.match(failed.mats[0].reason,/读取失败/);
  const empty = recipeAccess([row],'regular',context());
  assert.equal(empty.mats[0].recorded,false);
  assert.equal(empty.mats[0].held,0);
  assert.equal(empty.buyCost,180);
  const zero = recipeAccess([row],'regular',context({ part:{ total:0 } }));
  assert.equal(zero.mats[0].recorded,true);
  assert.equal(zero.buyCost,180);
  const stock = context({ part:{ total:3, fir:1 } });
  const ready = recipeAccess([row],'regular',stock);
  assert.deepEqual([ready.ready,ready.reachable,ready.missingCount,ready.buyCost],[true,true,0,0]);
  assert.equal(ready.mats[0].held,3);
  assert.equal(recipeAccess([row],'pve',{...stock,mode:'regular'}).ready,false);
});

test('先抵库存，再取已解锁商人和在售跳蚤的低价，任务和商人等级缺一不可', () => {
  const buys = [offer(5,{level:2}),offer(6,{taskUnlock:'pending'}),offer(7,{taskUnlock:undefined}),offer(100)];
  const a = mat('a',3,{buy:buys});
  const b = mat('b',2,{buy:[...buys,offer(60,{taskUnlock:'done'})]});
  const result = recipeAccess([a,b],'regular',context({a:{total:2,fir:2}}));
  assert.deepEqual(result.mats.map(i => [i.source,i.buyUnit,i.gap]),[['flea',90,1],['trader',60,2]]);
  assert.equal(result.buyCost,210);
  assert.equal(result.missingCount,2);
  const override = { traders:[jaeger], items:{ b:[[0,90,1,null]] } };
  assert.equal(recipeAccess([b],'regular',context(),override).mats[0].buyUnit,90);
  assert.equal(recipeAccess([b],'regular',context(),override).mats[0].source,'trader');
});

test('真实禁售、无有效挂单、其他模式与只剩均价均不可用，已持有的禁售材料不受影响', () => {
  const denied = mat('no',1,{}, {types:['noFlea']});
  const rows = [denied, mat('wiki',1,{wikiFlea:{offers:0}}), mat('stale',1,{offers:0}),
    mat('avg',1,{last:null,avg:300}), mat('eur',1,{currency:'EUR'}),mat('level',1,{}, {minFlea:40})];
  const result = recipeAccess(rows,'regular',context());
  assert.equal(result.buyCost,null);
  assert.ok(result.mats.every(i => i.source === 'missing' && i.reason));
  assert.equal(recipeAccess([denied],'regular',context({no:{total:1}})).ready,true);
  assert.equal(recipeAccess([mat('x',1)],'pve',context()).reachable,false);
  assert.equal(recipeAccess([mat('x',1,{}, {fleaAllowed:false})],'regular',context()).reachable,false);
});

test('重复材料合并，工具单独占用，缺口按物品种类去重，估算不修改输入', () => {
  const rows = [mat('kite',9),mat('kite',6),{...mat('kite',1),tool:true},mat('filter',0.66)];
  const before = structuredClone(rows);
  const ctx = context({kite:{total:12,fir:8}});
  const result = recipeAccess(rows,'regular',ctx);
  assert.deepEqual(result.mats.map(i => [i.count,i.held,i.gap]),[[15,12,3],[1,0,1],[0.66,0,1]]);
  assert.equal(result.missingCount,2);
  assert.equal(result.buyCost,450);
  assert.deepEqual(rows,before);
  assert.deepEqual(ctx.recipeStock,{kite:{total:12,fir:8}});
});

test('货币按同模式余额读取，不把物品堆叠记录当作余额', async () => {
  const { RUB_ID } = await import('../renderer/common/library-collection.js');
  const ctx = { ...context({[RUB_ID]:{total:500}}), stashBalances:{rub:100} };
  const result = recipeAccess([mat(RUB_ID,90)],'regular',ctx);
  const unknown = recipeAccess([mat(RUB_ID,90)],'regular',context());
  assert.equal(unknown.buyCost,null);
  assert.equal(unknown.reachable,false);
  assert.equal(unknown.mats[0].gap,null);
  assert.equal(result.mats[0].held,100);
  assert.equal(result.ready,true);
  assert.equal(recipeAccess([mat(RUB_ID,90)],'pve',{...ctx,mode:'regular'}).mats[0].held,null);
});
