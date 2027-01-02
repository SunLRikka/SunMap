'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { carryRequestNeeds } = require('../src/carry-request-needs');
const { emptyQuestInventory, MODES } = require('../src/quest-inventory-contract');
const { questSlice } = require('../src/game-mode');
const { implicitCarryIds } = require('../renderer/common/implicit-carry');

const a = 'a'.repeat(24), b = 'b'.repeat(24);
const task = (id, ...objectives) => ({ id, name: '任务' + id, objectives });
const give = (id, count = 1, extra) => ({ id, type: 'giveItem', itemIds: [a], count, ...extra });
const upgrade = (level, count, fir = false, module = 'workbench') => ({ module, level, count, fir });
function fixture() {
  return { mode: 'pve', tasks: [task('1', give('g', 5))], checked: ['1'],
    dump: { modes: { pve: {}, regular: {} } }, inventory: emptyQuestInventory(), carried: [],
    done: new Set(), completed: new Set(), submitted: {}, operations: [], hideoutIndex: new Map(),
    levels: { workbench: 1 }, now: new Date(2026, 3, 1).getTime(),
    items: new Map([[a, { name: '工具', icon: a + '-icon.webp' }], [b, { name: '备件', icon: '../x.webp' }]]) };
}

test('已接任务和下一级设施共享库存，部分提交、已备与持有量只扣一次', () => {
  const input = fixture();
  input.dump.modes.pve[a] = [{ questId: '1', name: '任务1', count: 5 }];
  input.submitted.g = 2;
  input.inventory.byMode.pve[a] = { total: 1, fir: 0 };
  input.inventory.byMode.regular[a] = { total: 20, fir: 20 };
  input.carried.push('i:' + a + '|2', 'i:help|peer|task|' + a + '|0|9', 'i:request|task|' + a + '|0123456789ab|9');
  input.hideoutIndex.set(a, [upgrade(1, 7), upgrade(2, 2), upgrade(3, 12), upgrade(1, 1, false, 'medstation')]);
  const common = { itemId: a, name: '工具', iconUrl: 'app://data/item-icons/' + a + '-icon.webp', fir: false };
  assert.deepEqual(carryRequestNeeds(input), { mode: 'pve', rows: [
    { ...common, source: 'task', missing: 1, label: '任务1' },
    { ...common, source: 'hideout', missing: 3, label: '工作台 Lv2、医疗站 Lv1' },
  ] });
  input.carried = ['i:' + a];
  assert.deepEqual(carryRequestNeeds(input).rows.map(r => r.missing), [3]);
  input.inventory.byMode.pve[a] = { total: 6, fir: 0 };
  assert.deepEqual(carryRequestNeeds(input).rows, []);
});

test('金勾先满足金勾目标，找到与上交不叠加，过期行动任务和无效数量不参与', () => {
  const input = fixture();
  input.tasks.push(task('2', give('f', 3, { type: 'findItem', foundInRaid: true }), give('g2', 3)));
  input.completed.add('f');
  input.checked.push('2');
  input.inventory.byMode.pve[a] = { total: 4, fir: 2 };
  input.hideoutIndex.set(a, [upgrade(2, 2, true)]);
  const op = { itemId: a, remaining: 2, name: '每日', expiresAt: input.now + 1 };
  input.operations = [op, { ...op, expiresAt: input.now }, { ...op, remaining: -1 }, { ...op, remaining: 0.5 }];
  assert.deepEqual(carryRequestNeeds(input).rows.map(({ source, fir, missing, label }) => [source, fir, missing, label]), [
    ['task', true, 1, '任务2'], ['hideout', true, 2, '工作台 Lv2'], ['task', false, 5, '任务1、行动任务 · 每日'],
  ]);
  input.carried = ['i:' + a + '|15'];
  assert.deepEqual(carryRequestNeeds(input).rows.map(r => r.missing), [1, 2]);
});

test('旧版整项已备能覆盖普通任务，不占用唯一的金勾库存', () => {
  const input = fixture();
  input.tasks = [task('1',give('g',1)),task('2',give('f',1,{foundInRaid:true}))];
  input.checked.push('2');
  input.inventory.byMode.pve[a] = {total:1,fir:1};
  assert.deepEqual(carryRequestNeeds(input).rows.map(r=>[r.fir,r.missing]),[[false,1]]);
  input.carried = ['i:'+a];
  assert.deepEqual(carryRequestNeeds(input).rows,[]);
});

test('排除未勾选、已完成、忽略、跨档、其他模式、可选池及开门备选，保留实际放置工具', () => {
  const input = fixture();
  input.tasks = [
    task('1', give('g', 1, { itemIds: [a, b] }), give('optional', 2, { optional: true }),
      { id: 'key', type: 'visit', requiredKeys: [[a, b]] }, { id: 'm', type: 'mark', text: '标记车辆', count: 2 }),
    task('2', give('off')), task('3', give('done')), { ...task('4', give('later')), prestigeStage: 2 },
    { ...task('5', give('mode')), modes: ['regular'] }, task('6', give('completed')),
  ];
  const [marker] = implicitCarryIds(input.tasks[0].objectives.at(-1));
  input.itemNames = { [marker]: '指示器' };
  input.checked.push('3', '4', '5', '6');
  input.done.add('3');
  input.completed.add('completed');
  input.dump.modes.pve[a] = [{ name: '任务1', questId: '1', count: 1 }, { name: '未知', count: 5 }];
  assert.deepEqual(carryRequestNeeds(input).rows, [
    { source: 'task', itemId: marker, name: '指示器', missing: 2, label: '任务1', fir: false },
  ]);
});

test('圣诞树按仓库日历启用，图标只用本地图标文件名', () => {
  const input = fixture();
  input.checked = [];
  input.hideoutIndex.set(b, [upgrade(1, 1, false, 'christmas-tree')]);
  assert.deepEqual(carryRequestNeeds(input).rows, []);
  input.now = new Date(2026, 11, 13).getTime();
  const [row] = carryRequestNeeds(input).rows;
  assert.equal(row.itemId, b);
  assert.equal(row.iconUrl, undefined);
});

test('需求 IPC 限地图主框架，只读取当前模式，未获库存和切模式均拒绝返回旧清单', async () => {
  const input = fixture();
  const frame = { url: 'app://renderer/map.html' }, sender = { mainFrame: frame };
  const event = { sender, senderFrame: frame };
  const settings = { quests: { byMode: { pve: { checked: ['1'], objectiveSubmittedCounts: { g: 1 } } } },
    operationNeedsByMode: { pve: [{ name: '行动', itemId: b, remaining: 1, expiresAt: Date.now() + 10000 }] } };
  const ctx = vm.createContext({ settings, URL, questSlice, room:null,roomQuestHistory:null,
    squadNeeds: require('../src/squad-needs').squadNeeds, INVENTORY_MODES: MODES, currentGameMode: () => input.mode,
    mainWin: { isDestroyed: () => false, webContents: sender }, bigmapWin: null, waitForEconIndex() {},
    ensureNeedsIndex() {}, noteEconUsed() {}, reqDump: input.dump, hideoutNeedIndex: input.hideoutIndex,
    econById: input.items, questItemNames: {}, ensureQuestTasks: () => input.tasks, demandExcludedIds: () => new Set(),
    effectiveHideoutLevels: () => input.levels, carryRequestNeeds, questPlan: { carried: ['i:' + a + '|2'] },
    questInventoryStore: { read: () => input.inventory } });
  const main = fs.readFileSync(require.resolve('../main.js'), 'utf8');
  vm.runInContext(main.slice(main.indexOf('function inventorySubmittedCounts('), main.indexOf('function readQuestInventory(')), ctx);
  const read = () => ctx.readCarryRequestNeeds(event, { mode: 'regular' });
  assert.deepEqual((await read()).rows.map(r => r.missing), [2]);
  settings.showOperations = true;
  ctx.questPlan.hidden = ['g'];
  assert.deepEqual((await read()).rows.map(r => r.itemId), [b]);
  await assert.rejects(ctx.readCarryRequestNeeds({ ...event, senderFrame: { ...frame } }), /sender/);
  frame.url = 'app://renderer/library.html';
  await assert.rejects(read(), /page/);
  frame.url = 'app://renderer/map.html';
  ctx.questInventoryStore.read = () => { throw Error('库存损坏'); };
  await assert.rejects(read(), /库存损坏/);
  ctx.waitForEconIndex = () => { input.mode = 'regular'; };
  await assert.rejects(read(), /游戏模式已切换/);
  assert.match(main, /ipcMain\.handle\('quest-inventory:carry-request-needs', readCarryRequestNeeds\)/);
  assert.match(fs.readFileSync(require.resolve('../preload.js'), 'utf8'),
    /carryRequestNeeds:\s*peerId => ipcRenderer\.invoke\('quest-inventory:carry-request-needs',peerId\)/);
});
