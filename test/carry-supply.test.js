'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { carrySupply } = require('../src/carry-supply');
const { TRADER_IDS: { therapist, ref } } = require('../renderer/common/player-state');

test('软禁接取邮件发铁门钥匙，开门可借用老赖上交预留，未领取不虚增仓库', async () => {
  const { stashNeedLookup } = require('../src/stash-shot-needs');
  const { buildEconIndex } = require('../src/econ-index');
  const { carrySupplyReport } = await import('../renderer/common/carry-grid.js');
  const tasks = require('../data/quests-dump.json').tasks;
  const task = tasks.find(t => t.name === '软禁');
  const door = task.objectives.find(o => o.requiredKeys.length);
  const key = door.requiredKeys[0][0];
  const items = buildEconIndex(require('../data/economy-dump.json')).byId;
  assert.equal(items.get(key).name,'铁门钥匙');
  assert.equal(items.get(key).uses, 40);
  const query = (total, checked = [task.id], completed = []) => {
    const inventory = require('../src/quest-inventory-contract').emptyQuestInventory();
    const stock = inventory.byMode.pve;
    if (total) stock[key] = {total,fir:0};
    const needs = stashNeedLookup({ items, tasks, dump: require('../data/requirements-dump.json'), checked,
      done:new Set(), completed:new Set(completed), submitted:{}, mode:'pve', inventory });
    const context = {checkedTaskIds:checked, doneTaskIds:[]};
    return carrySupply({ids:[key], items, mode:'pve', stock, needs, context,
      traderName:id=>id, taskName:id=>tasks.find(t=>t.id===id)?.name})[key];
  };
  const one = query(1);
  assert.equal(one.reserved, 1);
  assert.equal(one.available, 1);
  assert.match(carrySupplyReport([one],1).summary, /软禁.*接取邮件.*40 次[\s\S]*预留 1 · 可拿 1/);
  assert.equal(query(2).available,1);
  assert.equal(query(1, []).available,0);
  assert.equal(query(1, [task.id], [door.id]).available,0);
  const none = query(0);
  assert.equal(none.total,0);
  assert.equal(none.available,0);
  assert.match(none.carryNote,/核对是否已领取/);
});

test('开门不能动用一次性钥匙、带勾专留或设施预留，兑换也不能借用', () => {
  const stock = {card:{total:1,fir:1}, coin:{total:1,fir:0}};
  const need = { reserved:1, reusableDoorKey:true };
  assert.equal(lookup({stock,item:{uses:1},needs:{card:need}}).available,0);
  assert.equal(lookup({stock,item:{uses:40},needs:{card:{...need,reservedFir:1}}}).available,0);
  assert.equal(lookup({stock,item:{uses:40},needs:{card:{reserved:1}}}).available,0);
  const result = lookup({stock,material:{uses:40},needs:{coin:need},recipes:[recipe(1)]});
  assert.equal(result.sources[0].materials[0].available,0);
});

test('按角色匹配制造配方，保留归还工具、任务与设施门槛，缺材料不声称已可制作', async () => {
  const { carryCraftIndex }=require('../src/carry-supply');
  const { supplyKinds }=await import('../renderer/common/carry-offers.js');
  const row = {stationId:'station', level:2, taskUnlock:'quest', mode:'regular', duration:2400,
    reward:[{item:'card',count:3}],require:[{item:'tool',count:1,tool:true},{item:'cost',count:1}]};
  const crafts=carryCraftIndex({crafts:[row,row,{...row,mode:'pve',level:3}],
    hideout:{modules:[{id:'station',normalizedName:'intelligence-center'}]}});
  const query=(mode,level,done=true,tool=1)=>carrySupply({ids:['card'], mode, crafts,
    items:new Map(['card','tool','cost'].map(id=>[id,{id,name:id}])),
    context:{doneTaskIds:done?['quest']:[], hideoutLevels:{'intelligence-center':level}},
    stock:{tool:{total:tool},cost:{total:1}},needs:()=>({}),taskName:()=> '前置任务'}).card;
  const card=query('regular',2);
  assert.equal(card.sources.length,1);
  assert.equal(card.sources[0].name,'情报中心 2 级');
  assert.equal(card.sources[0].materials[0].tool,true);
  assert.equal(card.sources[0].reward,3);
  assert.ok(card.obtainable && query('pvps',2).obtainable);
  assert.equal(query('pve',2).obtainable,false);
  assert.equal(query('regular',2,false).obtainable,false);
  assert.equal(query('regular',2,true,0).obtainable,false);
  assert.equal(query('regular',undefined).sources[0].known,false);
  assert.equal(supplyKinds([{kind:'flea'}]),'');
  assert.equal(supplyKinds([...card.sources,{kind:'buy'},{kind:'buy'},{kind:'barter'}]),'商人直购 · 兑换 · 制作');
});

function lookup({ stock = {}, needs = {}, item = {}, material = {}, recipes = [], done = [], level = 15,
  traders = { [therapist]: { level: 2 }, [ref]: { level: 3 } } } = {}) {
  return carrySupply({
    ids: ['card', 'card', 'unknown'], mode: 'regular', recipeMode: 'regular',
    items: new Map([['card', item], ['coin', { short: 'GP', ...material }]]),
    stock, needs: id => needs[id] || {}, context: { doneTaskIds: done, playerStatus: { pmcLevel: level, traders } },
    barters: new Map([['card', recipes]]), traderName: id => id === therapist ? '大妈' : '裁判', taskName: () => '前置',
  }).card;
}

const recipe = (count, extra = {}) => ({ traderId: ref, level: 3, taskUnlock: null, mode: 'regular',
  reward: [{ item: 'card', count: 1 }], require: [{ item: 'coin', count }], ...extra });

test('进图可拿数量扣除预留，缺带勾物时普通库存仍可拿', () => {
  const stock = { card: { total: 5, fir: 2 } };
  assert.equal(lookup({ stock }).available, 5);
  const result = lookup({ stock, needs: { card: { reserved: 5, reservedFir: 4 } } });
  assert.equal(result.reserved, 3);
  assert.equal(result.available, 2);
  assert.equal(result.fir, 2);
  assert.equal(lookup({ stock, needs: { card: { reserved: 8 } } }).available, 0);
});

test('白卡的商人两档报价、前置任务和信任度分别判断，等级不够买跳蚤也可买商人', () => {
  const item = { minFlea: 25, p: { regular: { last: 75000, offers: 2, buy: [
    { t: 'therapist', p: 208500, level: 3, taskUnlock: null },
    { t: 'therapist', p: 94520, level: 2, taskUnlock: 'quest' },
  ] } } };
  assert.equal(lookup({ item }).obtainable, false);
  const result = lookup({ item, done: ['quest'] });
  assert.equal(result.obtainable, true);
  assert.equal(result.offers.length, 2);
  const [cheap, expensive] = result.sources;
  assert.equal(cheap.slug, 'therapist');
  assert.equal(cheap.level, 2);
  assert.deepEqual(cheap.tasks, [{id:'quest',name:'前置',done:true}]);
  assert.equal(cheap.ready, true);
  assert.equal(expensive.ready, false);
  assert.equal(expensive.known, true);
  assert.match(result.offers[0], /大妈.*II.*完成「前置」.*94,520 ₽/);
  assert.match(result.offers[1], /III.*未解锁.*208,500 ₽/);
  assert.match(lookup({ item, level: 25 }).offers[0], /跳蚤.*75,000 ₽/);
  item.p.regular.offers = 0;
  assert.equal(lookup({ item, level: 25 }).obtainable, false);
});

test('白卡的 17.5 GP 单位价按 35 换 2 核对材料预留，不将半枚代币计作可用', () => {
  const recipes = [recipe(17.5)];
  const stock = { coin: { total: 35, fir: 1 } };
  const full = lookup({ recipes, stock });
  assert.equal(full.sources[0].materials[0].count,35);
  assert.equal(full.sources[0].reward,2);
  assert.equal(full.obtainable, true);
  assert.match(full.offers[0], / · 兑换 ×2 · GP ×35（有）.*按比例折算，批次以游戏为准/);
  const short = lookup({ recipes, stock, needs: { coin: { reserved: 1, reservedFir: 1 } } });
  assert.equal(short.obtainable, false);
  assert.match(short.offers[0], /缺 1，需收集/);
  assert.equal(lookup({ recipes: [recipe(17.5, { mode: 'pve' })], stock }).offers.length, 0);
});

test('不明解锁、无法还原的折算、未知材料不推荐直接兑换，不同状态用分隔符显示', () => {
  const stock = { coin: { total: 200 } };
  const unlock = lookup({ recipes: [recipe(2)], traders: {}, stock });
  assert.equal(unlock.obtainable, false);
  assert.equal(unlock.sources[0].known,false);
  assert.match(unlock.offers[0], /解锁待核对 · 兑换/);
  for (const count of [0.99, 0, -1, NaN, Infinity]) {
    const result = lookup({ recipes: [recipe(count)], stock });
    assert.equal(result.obtainable, false);
    assert.match(result.offers[0], /兑换比例待核对/);
  }
  assert.equal(lookup({ recipes: [recipe(1, { require: [{ item: 'missing', count: 1 }] })] }).obtainable, false);
  assert.equal(lookup({ recipes: [recipe(2, { taskUnlock: undefined })], stock }).obtainable, false);
});

test('重复材料合并后按缺口补买，比较当前能用的跳蚤和商人报价', () => {
  const recipes = [recipe(1, { require: [{ item: 'coin', count: 2 }, { item: 'coin', count: 3 }] })];
  const stock = { coin: { total: 3 } };
  const material = { minFlea: 20, p: { regular: { last: 500, offers: 1,
    buy: [{ t: 'therapist', p: 600, level: 2, taskUnlock: null }] } } };
  const result = lookup({ recipes, stock, material });
  const [source] = result.sources;
  assert.equal(source.kind,'barter');
  assert.equal(source.cost,1200);
  assert.equal(source.materials.length,1);
  assert.equal(source.materials[0].available,3);
  assert.equal(source.materials[0].lacking,2);
  assert.equal(source.materials[0].source.traderId,therapist);
  assert.equal(result.obtainable, true);
  assert.match(result.offers[0], /GP ×5（缺 2，大妈.*补购.*补购约 1,200 ₽/);
  assert.match(lookup({ recipes, stock, material, level: 20 }).offers[0], /缺 2，跳蚤补购.*补购约 1,000 ₽/);
  assert.equal(lookup({ recipes, stock, material, traders: { [ref]: { level: 3 } } }).obtainable, false);
});
