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
    assert.ok(!view.modes.regular[item]?.some(r => r.name === dinner.name));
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
  assert.ok(!byName('卫生标准'));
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
