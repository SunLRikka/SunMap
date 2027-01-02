'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { taskDemands } = require('../src/item-demand');
const { valueBackpackRows } = require('../src/backpack-value');
const { visibleInventory } = require('../src/backpack-hud');

const item = { id: 'x', name: '圆嘴钳', p: { pve: { last: 11000 } } };
const occurrence = { item, source: 'backpack', box: { cols: 1, rows: 1 }, count: 1, fir: 'confirmed' };
const mode = 'pve';
const value = (needs, extra = {}, policy = {}) => valueBackpackRows({
  mode, threshold: 50000, getNeeds: () => needs, policy, occurrences: [{ ...occurrence, ...extra }],
}).rows[0];

test('两季通行证文件按物品 ID 或分类自留，不因无报价待确认，手动估低价也不提示丢弃', () => {
  const {items,categories} = require('../data/economy-dump.json');
  const pass = categories.find(c => c.name === 'Battle Pass Document');
  const ids = [require('../data/season-documents.json'),require('../data/season-2.json')]
    .flatMap(snapshot => Object.keys(snapshot.types));
  assert.ok(ids.length >= 16);
  const documents = ids.map(id => items.find(it=>it.id===id));
  assert.ok(documents.every(doc => doc.cat===pass.id));
  for (const cases of [documents,ids.map(id=>({id}))]) {
    const {rows,totals} = valueBackpackRows({mode,occurrences:cases.map(item=>({...occurrence,item:{...item,p:{}}}))});
    assert.ok(rows.every(r=>r.advice==='keep' && !r.needsReview && !r.lowNeed && r.perSlot===null));
    assert.deepEqual(rows[0].reasons,['赛季文件 · 解锁通行证']);
    assert.deepEqual(totals,{knownValue:0,pricedRows:0,unresolvedRows:0,keepRows:cases.length,lowRows:0});
  }
  const needs = {rows:[{kind:'task',text:'交付',count:1,fir:false}],inventory:{remaining:1,firRemaining:0}};
  const sample = { ...item, name:documents[0].name, cat:pass.id };
  const [kept] = valueBackpackRows({mode,getNeeds:()=>needs,occurrences:[{...occurrence,item:sample}],
    policy:{backpackWarnLowNeeds:true},pricing:{preferManual:true,manual:{pve:{[sample.id]:1}}}}).rows;
  assert.equal(kept.advice,'keep');
  assert.equal(kept.priceSource,'manual');
  assert.equal(kept.lowNeed,undefined);
  assert.equal(value({rows:[]}, {item:{...sample,cat:null}}).advice,'low');
});

test('已集齐时旧跳蚤保护配置和游戏愿望标记都不触发自留，仓库自定义保留仍生效', () => {
  const needs = { rows: [{kind:'task', text:'收藏家', count:1, fir:true}], flea:{ protect:true, locked:true },
    inventory: { remaining: 0, firRemaining: 0 } };
  const base = value(needs);
  assert.equal(base.advice, 'low');
  const wished = value(needs, { wishlist: true, insured: true }, { backpackProtectFlea: true });
  assert.equal(wished.advice, 'low');
  assert.deepEqual(wished.reasons, []);
  assert.deepEqual(wished.requirements, []);
  assert.equal(wished.insuredLow, true);
  assert.equal(value({rows:[{kind:'hideout',count:0}]}).advice,'low');
  assert.equal(wished.perSlot, base.perSlot);
  const custom = value({ ...needs, customKeep: true });
  assert.equal(custom.advice, 'keep');
  assert.deepEqual(custom.reasons, ['仓库自定义保留']);
  assert.ok(custom.reasons.includes('仓库自定义保留'));
  for (const backpackFilters of [{ low: false }, {}]) {
    const payload = visibleInventory({ rows: [wished, custom, base] }, { backpackIgnored: ['x'], backpackFilters });
    assert.equal(payload.rows.length, 0);
    assert.equal(payload.totals.lowRows, 0);
  }
});

function pool(fir, stock, extra = {}) {
  const tasks = [{ id: 'q', name: '微型客车', objectives: [{ id: 'a', type: 'giveItem', count: 10,
    itemIds: ['x','y','z'], foundInRaid: fir, text: '上交任意工具', ...extra }] }];
  const rows = taskDemands(tasks, 'x', [], { mode, stock, done: new Set(), completed: new Set(), submitted: { a: 2 } });
  return { rows: rows.map(r => ({ ...r, kind:'task', text:r.name })), inventory:{ remaining:0, firRemaining:0 } };
}

test('低价需求标记默认关闭，按真实单格价严格比较，仍可展开查看任务和藏身处缺口', () => {
  const needs = { rows: [{ kind:'task', text:'行动任务', count:2, fir:false },
    { kind:'hideout', text:'照明', count:1, fir:false }], inventory:{remaining:2, firRemaining:0} };
  const policy = { backpackWarnLowNeeds:true };
  assert.equal(value(needs).lowNeed, undefined);
  for (const fir of ['confirmed','absent']) {
    const row = value(needs, { fir, count: 8, box: { cols: 2, rows: 1 } }, policy);
    assert.equal(row.perSlot, 44000);
    assert.equal(row.advice, 'keep');
    assert.equal(row.lowNeed, true);
    assert.deepEqual(row.requirements, needs.rows);
  }
  const byPrice = price => value(needs, { item: { ...item, p: { pve: { last: price } } } }, policy);
  assert.equal(byPrice(49999).lowNeed, true);
  assert.equal(byPrice(50000).lowNeed, undefined);
  assert.equal(byPrice(50001).lowNeed, undefined);
  assert.equal(value(needs, {}, { ...policy, backpackWarnLow:false }).lowNeed, undefined);
  assert.equal(value(needs, {}, { ...policy, protectNonFirNeeds:false }).lowNeed, undefined);
  assert.equal(value({ ...needs, inventory:{remaining:0, firRemaining:0} }, {}, policy).advice, 'low');
  const conversionHint = { extraPerSlot:1 };
  for (const backpackWarnLowNeeds of [true, false]) {
    const display = { backpackWarnLowNeeds };
    const converted = { ...value(needs, {}, display), conversionHint };
    const [row] = visibleInventory({ rows:[converted] }, display).rows;
    assert.equal(row.advice, 'keep');
    assert.equal(row.lowNeed, backpackWarnLowNeeds ? true : undefined);
    assert.equal(row.conversionHint, conversionHint);
  }
});

test('任一带勾缺口和未知需求阻止黄叉，包括不带勾的当前物品、混合任选组及关闭保护的另一类需求', () => {
  const task = { kind:'task', text:'上交材料', count:2, fir:false };
  const hideout = { kind:'hideout', text:'照明', count:1, fir:true };
  const inventory = { remaining:1, firRemaining:0 };
  const policy = { backpackWarnLowNeeds:true, backpackProtectHideout:false, protectFirNeeds:false };
  const check = needs => value(needs, {fir:'absent'}, policy).lowNeed;
  assert.equal(check({rows:[task,hideout],inventory}),true);
  assert.equal(check(pool(false,{})),true);
  for (const needs of [
    {rows:[task,hideout],inventory:{remaining:2,firRemaining:1}},
    {rows:[task],inventory:{remaining:2,firRemaining:1}},
    {rows:[task],inventory:{remaining:1}},
    {rows:[task],inventoryUnavailable:true,inventory},
    {rows:[task],more:{hideout:1},inventory},
    {rows:[{...task,fir:undefined}],inventory},
    ...[1, null].map(poolRemaining => ({rows:[{...task,poolGroups:[{fir:false,poolRemaining:2},{fir:true,poolRemaining}]}],inventory})),
  ]) assert.equal(check(needs),undefined);
});

test('低价需求提示避开其他保留理由、缺价、临时帧、投保忽略和未确认数量', () => {
  const rows = [{kind:'hideout', text:'工作台', count:1, fir:false}];
  const needs = {rows, inventory:{remaining:1,firRemaining:0}};
  const policy = {backpackWarnLowNeeds:true,backpackIgnoreInsured:true};
  assert.equal(value(needs, {}, policy).lowNeed,true);
  assert.equal(value({...needs,flea:{protect:true}}, {wishlist:true}, policy).lowNeed,true);
  for (const change of [{customKeep:true},
    {rows:[...rows,{kind:'task',category:'key',text:'开门'}]}]) {
    assert.equal(value({...needs,...change}, {}, policy).lowNeed,undefined);
  }
  for (const extra of [{count:null},{insured:true},{fir:'pending'},{fir:'unknown'},
    {reason:'OCR 未确认'},{item:{...item,questItem:true}},{item:{...item,nameEn:'Euros'}},
    {item:{...item,p:{}}},{item:{...item,p:{pve:{sell:[{t:'dealer',p:100}]}}}}]) {
    assert.equal(value(needs,extra,policy).lowNeed,undefined);
  }
});

test('任选组按所有可交物品扣库存与部分上交，单品已满仍可补整组，凑齐后不再保护', () => {
  const stock = { x: { total: 2, fir: 2 }, y: { total: 6, fir: 3 } };
  const needs = pool(true, stock);
  assert.equal(needs.rows[0].poolRemaining, 3);
  const row = value(needs);
  assert.equal(row.advice, 'keep');
  assert.equal(row.requirements[0].count, 3);
  assert.equal(value(needs, {fir:'pending'}).firPending, true);
  assert.equal(value(needs, {fir:'absent'}).advice, 'low');
  assert.equal(value(needs, {}, {protectFirNeeds:false}).advice, 'low');
  assert.equal(value(needs, {}, {backpackProtectTasks:false}).advice, 'low');
  assert.equal(value(pool(false, stock)).advice, 'low');
  assert.equal(value(pool(true, { ...stock, z:{ total:3, fir:3 } })).advice, 'low');
  assert.equal(value(pool(false, {}), {fir:'absent'}).advice, 'keep');
  assert.equal(value(pool(false, {}), {}, {protectNonFirNeeds:false}).advice, 'low');
  assert.equal(value(pool(true, {}, {optional:true})).advice, 'low');
  // 文案为任意工具却只有一种候选，无法核实整组库存。
  assert.equal(value(pool(true, {}, {itemIds:['x']})).advice, 'review');
});

test('同一物品属于多个任选组时按各组金勾要求保护，空缺口不覆盖正缺口', () => {
  const required = { id:'a', type:'giveItem', count:4, itemIds:['x','y'], foundInRaid:true };
  const other = { id:'b', type:'giveItem', count:2, itemIds:['x','z'], foundInRaid:false };
  const stock = { y:{total:2,fir:1}, z:{total:2,fir:0} };
  const lookup = (objectives, patch={}) => {
    const tasks = [{ id:'q', name:'两组', objectives }];
    const rows = taskDemands(tasks, 'x', [], { mode, stock, done:new Set(), completed:new Set(), submitted:{a:1}, ...patch });
    return { rows:rows.map(r => ({...r, kind:'task', text:r.name})), inventory:{remaining:0, firRemaining:0} };
  };
  for (const objectives of [[required,other], [other,required]]) {
    const needs = lookup(objectives);
    assert.equal(needs.rows.length, 1);
    assert.equal(needs.rows[0].poolRemaining, 2);
    assert.equal(value(needs).advice, 'keep');
    assert.deepEqual(value(needs).requirements.map(r => [r.fir,r.count]), [[true,2]]);
    assert.equal(value(needs, {fir:'absent'}).advice, 'low');
    assert.equal(value(lookup(objectives,{completed:new Set(['a'])})).advice, 'low');
    const both = lookup(objectives, {stock:{y:stock.y}});
    assert.equal(value(both, {fir:'absent'}).advice, 'keep');
    assert.deepEqual(value(both, {fir:'absent'}).requirements.map(r => [r.fir,r.count]), [[false,2]]);
  }
  const fixed = { id:'c', type:'giveItem', count:1, itemIds:['x'] };
  assert.equal(value(lookup([required,fixed])).advice, 'keep');
  assert.equal(value(lookup([fixed,required])).advice, 'keep');
});

test('任选缺口未知时待核对，已确认足够、任务关闭或不符合金勾要求时无需保护', () => {
  const needs = pool(true, {x:{total:1}});
  assert.equal(needs.rows[0].poolRemaining, null);
  for (const gap of [undefined, null, -1, '0', NaN]) {
    needs.rows[0].poolRemaining = gap;
    assert.equal(value(needs).advice, 'review');
    assert.equal(value(needs, {fir:'absent'}).advice, 'low');
    assert.equal(value(needs, {}, {backpackProtectTasks:false}).advice, 'low');
  }
  needs.rows[0].poolRemaining = 0;
  assert.equal(value(needs).advice, 'low');
});

test('陨落星辰三项独立交付算入背包缺口，普通任务完成仍留带勾电池，凑齐或上交后解除', () => {
  const { buildStoryItems } = require('../renderer/common/story-items');
  const { buildEconIndex } = require('../src/econ-index');
  const { emptyQuestInventory } = require('../src/quest-inventory-contract');
  const stories = buildStoryItems(require('../data/storylines.json'), require('../data/storylines-branches.json'));
  const econById = buildEconIndex(require('../data/economy-dump.json'), stories).byId;
  const inventory = emptyQuestInventory();
  const profile = { checked: [], choices:{} };
  const ctx = { ...require('../src/item-demand'), ...require('../src/ocr-needs'), ...require('../src/quest-inventory'),
    settings:{ story:{ byMode:{ pve:profile } } }, ensureNeedsIndex(){}, noteEconUsed(){},
    reqDump:{ modes:{ regular:{}, pve:{} } }, hideoutNeedIndex:new Map(), hideoutName:id=>id, econById,
    questInventoryStore:{ read:()=>inventory }, inventoryDoneIds:()=>new Set(), inventoryCompletedObjectives:()=>new Set(),
    inventorySubmittedCounts:()=>({}), demandExcludedIds:()=>new Set(), ensureQuestTasks:()=>[], effectiveHideoutLevels:()=>({}) };
  const src = fs.readFileSync(require.resolve('../main.js'), 'utf8');
  const part = (a,b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  vm.runInNewContext(part('function needsOfItem(', 'function inventoryDoneIds(') +
    part('function backpackNeeds(', 'async function scanHandover('), ctx);
  const battery = '590a358486f77429692b2790';
  const demand = () => ctx.backpackNeeds(battery,mode);
  const batteryItem = {...econById.get(battery),p:item.p};
  const advice = (fir,policy) => valueBackpackRows({
    mode, threshold:50000, policy:{backpackWarnLowNeeds:true,...policy},
    occurrences:[{...occurrence,item:batteryItem,fir}], getNeeds:ctx.backpackNeeds,
  }).rows[0];
  assert.equal(advice('confirmed').advice,'keep');
  assert.equal(advice('confirmed').lowNeed,undefined);
  assert.equal(advice('pending').firPending,true);
  assert.equal(advice('unknown').advice,'keep');
  assert.equal(advice('absent').advice,'low');
  assert.equal(advice('confirmed',{backpackProtectTasks:false}).advice,'low');
  for (const [name, count] of [['可充电电池',3],['一套工具',2],['印制电路板',5]]) {
    const entry = [...econById.values()].find(i=>i.name===name);
    const needs = ctx.backpackNeeds(entry.id,mode);
    assert.equal(needs.inventory.firRemaining,count);
    assert.equal(needs.rows.length,1);
    assert.match(needs.rows[0].text,/剧情.*陨落星辰/);
  }
  inventory.byMode.pve[battery] = {total:7,fir:2};
  assert.equal(demand().inventory.firRemaining,1);
  assert.equal(advice('confirmed').advice,'keep');
  inventory.byMode.pve[battery].fir = 3;
  assert.equal(advice('confirmed').advice,'low');
  ctx.hideoutNeedIndex.set(battery, [{module:'workbench',level:1,count:1,fir:true}]);
  assert.equal(demand().inventory.firRemaining,1);
  assert.equal(advice('confirmed').advice,'keep');
  ctx.hideoutNeedIndex.clear();
  delete inventory.byMode.pve[battery];
  profile.checked.push(econById.get(battery).storyUses.find(u=>u.name==='陨落星辰').key);
  assert.equal(advice('confirmed').advice,'low');
  assert.equal(ctx.backpackNeeds(battery,'regular').inventory.firRemaining,3);
});

test('背包只保留本模式有效行动任务的合计缺口，独立于 F3 筛选和自定义保留', () => {
  const src = fs.readFileSync(require.resolve('../main.js'), 'utf8');
  const part = (a,b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const daily = { itemId:'x', name:'每日任务', expiresAt:Date.now()+60000, remaining:2, fir:true };
  const settings = { showOperations:true, operationNeedsByMode:{ pve:[daily, { ...daily, expiresAt:1 },
    { ...daily, remaining:0 }, { ...daily, itemId:'y' }], regular:[{ ...daily, remaining:5 }] },
    stashKeepByMode:{ regular:['x'] } };
  const stock = { total:2, fir:1 };
  const ctx = { ...require('../src/item-demand'), ...require('../src/ocr-needs'),
    settings, ensureNeedsIndex(){}, noteEconUsed(){}, reqDump:{}, hideoutNeedIndex:new Map(),
    questInventoryStore:{ read:()=>({ byMode:{pve:{x:stock}} }) }, taskNeedSummaryFor:()=>({ ...stock, rows:[] }),
    inventoryDoneIds:()=>new Set(), inventoryCompletedObjectives:()=>new Set(), inventorySubmittedCounts:()=>({}),
    demandExcludedIds:()=>new Set(), ensureQuestTasks:()=>[], effectiveHideoutLevels:()=>({}), econById:new Map() };
  vm.runInNewContext(part('function needsOfItem(', 'function inventoryDoneIds(') +
    part('function backpackNeeds(', 'async function locateBackpackGrid('), ctx);
  const needs = () => ctx.backpackNeeds('x', mode);
  assert.equal(ctx.needsOfItem('x', mode).rows.length, 0);
  assert.equal(needs().rows.length, 1);
  assert.equal(needs().inventory.firRemaining, 1);
  assert.equal(value(needs()).advice, 'keep');
  assert.equal(value(needs(), { fir:'absent' }).advice, 'low');
  stock.fir = 2;
  assert.equal(value(needs()).advice, 'low');
  stock.fir = 0;
  settings.showOperations = false;
  assert.equal(value(needs()).advice, 'low');
  settings.stashKeepByMode.pve = ['x'];
  assert.equal(value(needs()).advice, 'keep');
});
