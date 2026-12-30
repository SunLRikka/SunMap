'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { marketTaskNeeds } = require('../src/market-task-needs');
const { buildSupplement } = require('../tools/build-market-task-supplement');
const requirements = require('../data/requirements-dump.json');
const supplement = require('../data/market-task-supplement.json');
const { collector } = require('../data/task-briefs.json');
const { dinner } = require('../data/holiday-2026.json');

test('市场视图幂等，保留原快照和其他来源，只补适用模式的节日与收藏家需求', () => {
  const input = structuredClone(requirements);
  const view = marketTaskNeeds(input);
  assert.deepEqual(input, requirements);
  assert.deepEqual(marketTaskNeeds(view), view);
  const other = { source: 'fixture', modes: { regular: {}, pve: {} } };
  assert.equal(marketTaskNeeds(other), other);
  assert.equal(marketTaskNeeds(null), null);
  assert.deepEqual(Object.keys(view.modes).sort(), ['pve', 'regular']);
  for (const { item } of dinner.recipe) {
    assert.equal(view.modes.pve[item].filter(r => r.name === dinner.name).length, 1);
    assert.equal(view.modes.regular[item].filter(r => r.questId === dinner.id).length, 1);
  }
  for (const mode of ['regular', 'pve']) for (const { item } of collector.items) {
    assert.equal(view.modes[mode][item].filter(r => r.name === collector.name).length, 1);
  }
});

test('已有任务 ID 优先；无 ID 的旧行按名称、模式后缀防双计，不引入其他模式', () => {
  const { item, questId, name } = supplement.find(r => r.name === '信号 - 3');
  for (const row of [{ questId, name: '其他译名' }, { taskId: questId }, { name: name.replaceAll(' ', '') + '（PVE）' }]) {
    const modes = { pve: { [item]: [row] }, pvps: {} };
    const view = marketTaskNeeds({ source: requirements.source, modes });
    const [original, ...added] = view.modes.pve[item];
    assert.deepEqual(original, row);
    assert.ok(!added.some(r => r.questId === questId));
    assert.deepEqual(view.modes.pvps, {});
    assert.ok(!view.modes.regular);
  }
});

test('核对补充表的任务、目标、数量、物品和模式，保留信号干扰器及多点累加', () => {
  const { tasks } = require('../src/quests-data').load(path.resolve(__dirname, '../data/quests-dump.json'));
  const byId = new Map(tasks.map(t => [t.id, t]));
  const conflicts = require('../data/quest-conflicts.json');
  const { modes } = marketTaskNeeds(requirements);
  const seen = new Set();
  for (const row of supplement) {
    const task = byId.get(row.questId);
    assert.equal(task.name, row.name);
    assert.ok(!conflicts[row.questId]?.length);
    const goals = row.objectives.map(id => task.objectives.find(o => o.id === id));
    assert.equal(goals.reduce((n, o) => n + o.count, 0), row.count);
    for (const o of goals) {
      assert.ok(!o.optional && !seen.has(o.id));
      seen.add(o.id);
      assert.ok(row.placement ? ['mark', 'plantItem'].includes(o.type) : o.type === 'giveItem');
      if (o.itemIds.length) assert.deepEqual(o.itemIds, [row.item]);
    }
    for (const mode of row.modes) {
      assert.ok(['regular', 'pve'].includes(mode) && (!task.modes || task.modes.includes(mode)));
      const rows = modes[mode][row.item].filter(r => r.questId === task.id || r.name === task.name);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].count, row.count);
      assert.equal(!!rows[0].placement, row.placement);
    }
  }
  const byName = name => supplement.find(r => r.name === name);
  assert.equal(byName('信号 - 3').item, '5ac78a9b86f7741cca0bbd8d');
  assert.equal(byName('信号 - 3').count, 3);
  assert.equal(byName('愿者上钩').count, 6);
  assert.equal(byName('这是什么梗？').count, 27);
  assert.deepEqual(byName('声东击西 - 1（PVE）').modes, ['pve']);
  assert.deepEqual(byName('声东击西 - 1（PVP）').modes, ['regular']);
  assert.equal(byName('逐光而行 - 斩断羽翼').count, 4);
  assert.equal(byName('没人能全身而退').count, 2);
  assert.ok(!byName('买票上船！'));
  const device = require('../data/economy-dump.json').items.find(i => i.name === '本地网络黑客入侵装置');
  assert.deepEqual(supplement.filter(r => r.name === '窃听风暴').map(r => r.item), [device.id]);
  assert.ok(!byName('卫生标准'));
});

test('引路之手的三处埋刀各消耗一把杀手锋刃，两模式都只统计一次，不要求带勾', () => {
  const { tasks } = require('../src/quests-data').load(path.resolve(__dirname, '../data/quests-dump.json'));
  const task = tasks.find(t => t.nameEn === 'The Guiding Hand - The Mark');
  const knife = require('../data/economy-dump.json').items.find(i => i.name === '杀手锋刃');
  const goals = task.objectives.filter(o => o.type === 'plantItem');
  assert.equal(new Set(goals.flatMap(o => o.maps)).size, 3);
  assert.ok(goals.every(o => o.count === 1 && o.itemIds.length === 1 && o.itemIds[0] === knife.id));
  const supplementRow = supplement.find(r => r.questId === task.id && r.item === knife.id);
  assert.deepEqual(supplementRow.objectives, goals.map(o => o.id));
  const view = marketTaskNeeds(requirements);
  for (const mode of ['regular','pve']) {
    const rows = view.modes[mode][knife.id].filter(row => row.questId === task.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].count, 3);
    assert.equal(rows[0].placement, true);
    assert.equal(rows[0].foundInRaid, false);
  }
});

test('补录目标按实际模式和数量合并，排除资格冲突和伪装成安放的交付', () => {
  const input = fixture();
  const task = input.quests.tasks[0];
  delete input.templates.task;
  task.modes = ['regular','pve'];
  task.omitObjectivesByMode = { pve:['b'] };
  const a = { id:'a', type:'plantItem', text:'安放物品', itemIds:['item'],count:2,foundInRaid:true };
  const b = { ...a, id:'b', count:1 };
  task.objectives = [a,b];
  const result = buildSupplement(input);
  assert.deepEqual(result.map(r=>[r.modes,r.count,r.foundInRaid,r.objectives]),
    [[['regular'],3,true,['a','b']],[['pve'],2,true,['a']]]);
  task.objectives = [a,{...b,foundInRaid:false}];
  assert.deepEqual(buildSupplement(input), []);
  for (const patch of [{optional:true}, {anyItem:true}, {itemIds:['item','other']}, {item:'other'},
    {count:0}, {itemTotal:3}, {text:'上交物品'}, {text:'在战局中找到物品'}, {text:'修复设备'}]) {
    task.objectives = [{...a,...patch}];
    assert.deepEqual(buildSupplement(input), []);
  }
  task.objectives = [a];
  task._eftarkov = {};
  const condition = { id:'template', conditionType:'LeaveItemAtLocation', target:['item'], value:2, onlyFoundInRaid:true };
  input.templates.task = { _id:task.id, traderId:task.trader, conditions:{AvailableForFinish:[condition]} };
  assert.deepEqual(buildSupplement(input)[0].modes, ['regular','pve']);
  for (const patch of [{value:3}, {onlyFoundInRaid:false}, {parentId:'blocked'}, {optional:true}]) {
    input.templates.task.conditions.AvailableForFinish = [{...condition,...patch}];
    assert.deepEqual(buildSupplement(input), []);
  }
});

function fixture() {
  return {
    quests: { traders: [{ id: 'trader', nickname: 'Trader' }], tasks: [
      { id: 'task', trader: 'trader', name: '测试', modes: ['regular', 'pvps'], objectives: [
        { id: 'find', type: 'findItem', itemIds: ['item'], count: 2 },
        { id: 'give', type: 'giveItem', itemIds: ['item'], count: 2 },
      ] },
    ] },
    templates: { task: { _id: 'task', traderId: 'trader', conditions: { AvailableForFinish: [
      { id: 'find', conditionType: 'FindItem', target: ['item'], value: 2 },
      { id: 'give', conditionType: 'HandoverItem', target: ['item'], value: 2, onlyFoundInRaid: true },
    ] } } },
    itemIds: new Set(['item']), requirements: { modes: { regular: {}, pve: {}, pvps: {} } }, conflicts: {},
  };
}

test('交付缺项仅计上交，不叠加寻找；按任务和目标双 ID 排除可选、互斥、组装及冲突数据', () => {
  const [row] = buildSupplement(fixture());
  assert.deepEqual(row.modes, ['regular']);
  assert.deepEqual(row.objectives, ['give']);
  assert.equal(row.count, 2);
  assert.ok(row.foundInRaid && !row.placement);
  for (const change of [
    f => { f.templates.task._id = 'other'; },
    f => { f.conflicts.task = ['other']; },
    f => { f.itemIds.clear(); },
    f => { f.requirements.modes.regular.item = [{ name: '测试' }]; },
    f => { f.quests.tasks[0].modes = ['pvps']; },
    (_, o) => { o.id = 'other'; },
    (_, o) => { o.optional = true; },
    (_, o) => { o.itemIds = ['other']; },
    (_, o) => { o.count = 3; },
    (_, o, c) => { c.conditionType = 'WeaponAssembly'; },
    (_, o, c) => { c.target.push('other'); },
    (_, o, c) => { c.value = 0; },
  ]) {
    const f = fixture();
    change(f, f.quests.tasks[0].objectives[1], f.templates.task.conditions.AvailableForFinish[1]);
    assert.deepEqual(buildSupplement(f), []);
  }
});
