'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { taskChoices, updateChoices, selectedChoices } = require('../src/quest-choices');
const { taskDemands } = require('../src/item-demand');
const { questInventoryFor, createQuestInventoryStore, allTaskNeedRowsFor, taskNeedSummaryFor } = require('../src/quest-inventory');
const { emptyQuestInventory } = require('../src/quest-inventory-contract');
const { questPurchaseGroups } = require('../src/quest-purchases');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const q = require('../data/quests-dump.json');
const dump = require('../data/requirements-dump.json');
applyQuestsOverlay(q, path.join(__dirname, '../data'));
const catalog = createQuestCatalog(q.tasks);
const tasks = catalog.forMode('pve');
const task = tasks.find(t => /赚点快钱.*2.*PVE/i.test(t.name));
const drink = taskChoices(task).find(g => g.label === '饮品');
const [a,b,c] = drink.ids;
function select(itemId, choices, tracked = true) {
  return updateChoices(task, choices, { objectiveId:drink.objectiveId, itemId, tracked });
}
function fixture() {
  const inventory = emptyQuestInventory();
  inventory.byMode.pve = { [a]:{ total:8, fir:1 }, [b]:{ total:3, fir:1 }, [c]:{ total:5, fir:5 } };
  return { mode:'pve', tasks, dump, inventory, questId:task.id, choices:select(b, select(a)), prestigeLevel:0 };
}
test('PVE 饮品和食物按组列出全部图片 ID 与名称，不把需求表代表物品重复展示', () => {
  const opts = fixture();
  const { items } = questInventoryFor({ ...opts, itemNameById:id => '物品' + id });
  assert.equal(items.length, 2);
  for (const group of taskChoices(task)) {
    const row = items.find(r => r.objectiveId === group.objectiveId);
    assert.deepEqual(row.options.map(o => o.itemId), group.ids);
    assert.ok(row.options.every(o => o.name === '物品' + o.itemId));
    assert.equal(row.questCount, 5);
    assert.equal(row.firOnly, true);
  }
  const current = items.find(r => r.objectiveId === drink.objectiveId);
  assert.deepEqual(current.selected, [a,b]);
  assert.equal(current.remaining, 3);
  assert.equal(current.fir, 2);
  assert.ok(!current.ready);
  const choices = select(b, select(a, opts.choices, false), false);
  assert.deepEqual(choices, {});
  assert.ok(questInventoryFor({ ...opts, choices }).items.find(r => r.objectiveId === drink.objectiveId).ready);
  assert.throws(() => select('unknown', choices));
  assert.deepEqual(selectedChoices(drink, { [drink.key]:[a,a,'unknown'] }), [a]);
  assert.ok(!catalog.forMode('regular').some(t => taskChoices(t).some(g => g.key === drink.key)));
});

test('选中多个物品仅分配一次组总数，部分上交、完成与取消在查价和收集清单同步生效', () => {
  const opts = { ...fixture(), submittedCounts:{ [drink.objectiveId]:1 } };
  const needs = allTaskNeedRowsFor(opts);
  const count = id => (needs[id] || []).filter(row => row.questId === task.id).reduce((n,row) => n + row.count, 0);
  assert.equal(count(a), 3);
  assert.equal(count(b), 1);
  assert.equal(drink.ids.reduce((n,id) => n + count(id), 0), 4);
  assert.deepEqual(taskNeedSummaryFor({ ...opts, itemId:b }).rows, needs[b]);
  const demand = (id, choices, completed = new Set()) => taskDemands(tasks, id, needs[id] || [],
    { mode:'pve', done:new Set(), completed, submitted:opts.submittedCounts, choices,
      stock:opts.inventory.byMode.pve }).find(row => row.questId === task.id);
  assert.equal(demand(a, opts.choices).poolRemaining, 2);
  assert.equal(demand(b, select(b)).poolRemaining, 3);
  assert.equal(demand(c, opts.choices), undefined);
  assert.equal(demand(c, {}).poolRemaining, 0);
  assert.equal(demand(a, opts.choices, new Set([drink.objectiveId])), undefined);
  for (const patch of [{ doneIds:[task.id] }, { completedObjectives:[drink.objectiveId] }]) {
    assert.ok(questInventoryFor({ ...opts, ...patch }).items.find(r => r.objectiveId === drink.objectiveId).submitted);
    const after = allTaskNeedRowsFor({ ...opts, ...patch });
    assert.ok(!drink.ids.flatMap(id => after[id] || []).some(row => row.questId === task.id));
    if (!patch.doneIds) assert.ok(Object.values(after).flat().some(row => row.questId === task.id && row.anyItem.label === '食物'));
  }
});

test('同组找到和上交只算一份，保留找到目标的带勾条件和具体名称', () => {
  const medical = tasks.find(t => t.name === '急救措施');
  const { items } = questInventoryFor({ ...fixture(), questId:medical.id });
  assert.equal(items.length, 2);
  assert.ok(items.every(row => row.firOnly && row.name.includes('医疗') && row.options.length > 1));
  for (const row of items) {
    const demand = taskDemands(tasks, row.itemId, [], { mode:'pve', done:new Set(), completed:new Set(), submitted:{} });
    assert.ok(demand.find(r => r.questId === medical.id).fir);
  }
  assert.deepEqual(questPurchaseGroups(items, () => ({}), 'pve'), []);
  const row = questInventoryFor(fixture()).items.find(r => r.objectiveId === drink.objectiveId);
  const [group] = questPurchaseGroups([{ ...row, firOnly:false }], () => ({}), 'pve');
  assert.deepEqual(group.options.map(o => o.itemId), [a,b]);
  assert.equal(group.count, 5);
});

test('完成任务只扣实际选中且符合带勾条件的库存，撤销按原消耗还原', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-choices-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const store = createQuestInventoryStore(dir);
  const opts = fixture();
  store.prepare();
  store.setCounts({ mode:'pve', rows:Object.entries(opts.inventory.byMode.pve).map(([itemId, stock]) => ({ itemId, ...stock, expected:0 })) });
  store.reconcileDone({ ...opts, before:[], after:[task.id] });
  const stock = store.read().byMode.pve;
  assert.equal(stock[a].fir + stock[b].fir, 0);
  assert.equal(stock[c].fir, 5);
  store.reconcileDone({ ...opts, before:[task.id], after:[], choices:select(c) });
  assert.deepEqual(store.read().byMode.pve, opts.inventory.byMode.pve);
});
