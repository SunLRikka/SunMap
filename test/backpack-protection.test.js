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

test('愿望清单和自定义保留独立于缺口、投保和估价，手动忽略仍从列表与网格剔除', () => {
  const needs = { rows: [], inventory: { remaining: 0, firRemaining: 0 } };
  const base = value(needs);
  assert.equal(base.advice, 'low');
  const wished = value(needs, { wishlist: true, insured: true }, { backpackProtectTasks: false });
  assert.equal(wished.advice, 'keep');
  assert.ok(wished.reasons.includes('游戏愿望清单'));
  assert.equal(wished.insuredLow, undefined);
  assert.equal(wished.perSlot, base.perSlot);
  const custom = value({ ...needs, customKeep: true });
  assert.equal(custom.advice, 'keep');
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
