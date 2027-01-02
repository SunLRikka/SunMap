'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { taskDemands, storyDeliveryDemands, fleaAccess } = require('../src/item-demand');
const { valueBackpackRows } = require('../src/backpack-value');
const data = require('../src/quests-data');
const q = require('../data/quests-dump.json');
data.applyQuestsOverlay(q, require('node:path').join(__dirname, '../data'));
const tasks = data.createQuestCatalog(q.tasks).forMode('pve');
const options = { mode: 'pve', done: new Set(), completed: new Set(), submitted: {} };
test('剧情需求只取选中路线明确的上交，不重复计算拾取、现金和开锁', () => {
  const {buildStoryItems} = require('../renderer/common/story-items');
  const step = (objId,title,kind='item') => ({objId,title,kind,items:[{id:'x',name:'样品',count:1}]});
  const items = buildStoryItems({storylines:[{id:'s',name:'章节',steps:[
    step('a','找到样品'),step('b','把现金交给商人'),step('c','交给商人','key'),
  ]}]},{variants:{s:[{when:{path:'ok'},steps:[step('d','将样品交给商人')]}]}});
  const profile = {choices:{path:'ok'}};
  const uses = mode => storyDeliveryDemands(items.get('x'),{byMode:{pve:profile}},mode);
  assert.deepEqual(uses('regular'),[]);
  assert.deepEqual(uses('pve'),[{name:'剧情 · 章节 · 上交',count:1,fir:false}]);
  profile.checked=['s:d'];
  assert.deepEqual(uses('pve'),[]);
});
test('任意食物和饮品按组计数，关闭低难度提醒仍保留指定需求和其他任务', () => {
  const task = tasks.find(t => /赚点快钱.*2.*PVE/i.test(t.name));
  assert.deepEqual(task.objectives.map(o => o.anyItem.label).sort(), ['食物', '饮品']);
  for (const o of task.objectives) {
    const id = o.itemIds[0];
    const rows = [{ questId: task.id, name: task.name, count: 5, fir: true }];
    const lookup = showEasyFir => taskDemands(tasks, id, rows, { ...options, showEasyFir, submitted: { [o.id]: 2 } });
    const demand = lookup(true).find(r => r.questId === task.id);
    assert.equal(demand.count, 3);
    assert.equal(demand.anyItem.label, o.anyItem.label);
    assert.equal(lookup(false).some(r => r.questId === task.id), false);
  }
  const mixed = [
    { id: 'fixed', objectives: [{ type: 'giveItem', itemIds: ['a'], count: 2, itemTotal: 2, fir: true }] },
    { id: 'armor', objectives: [{ type: 'giveItem', text: '上交战局中找到的物品：四级及以上装甲板', itemIds: ['a','b'] }] },
    { id: 'easy', objectives: [{ type: 'giveItem', text: '上交任意在战局中找到的医疗物品', itemIds: ['a','b'] }] },
  ];
  assert.deepEqual(taskDemands(mixed, 'a', [], { ...options, showEasyFir: false }).map(r => r.category), ['fir', 'pool']);
});
test('PVE 口粮指定埋藏和任意候选互斥，机械钥匙可反查任务', () => {
  const iskra = require('../data/economy-dump.json').items.find(i => i.shortEn === 'Iskra');
  const rows = taskDemands(tasks, iskra.id, [], options);
  assert.equal(rows.find(r => r.name.includes('省吃俭用') && r.category === 'plain').count, 2);
  assert.ok(rows.some(r => r.category === 'pool' && /赚点快钱.*2.*PVE/i.test(r.name)));
  const key = tasks.find(t => t.name === '背景调查').objectives[0].requiredKeys[0][0];
  assert.ok(taskDemands(tasks, key, [], options).some(r => r.category === 'key' && r.name === '背景调查'));
});
test('指定带√优先，按完成、版本和阵营过滤', () => {
  const t = [{ id: 'q', edition: 'eod', faction: 'BEAR', objectives: [
    { id: 'o', type: 'giveItem', itemIds: ['x'], foundInRaid: true, count: 2, requiredKeys: [['x']] }] }];
  const lookup = patch => taskDemands(t, 'x', [], { ...options, ...patch });
  assert.deepEqual(lookup({}).map(r => r.category), ['fir']);
  for (const patch of [{ done: new Set(['q']) }, { completed: new Set(['o']) }, { edition: 'standard' }, { faction: 'USEC' }])
    assert.equal(lookup(patch).length, 0);
});
test('纺织业同名任务的上交继承找到目标的带√限制，只按上交进度扣减一次', () => {
  const { taskNeedSummaryFor } = require('../src/quest-inventory');
  const dump = require('../data/requirements-dump.json');
  for (const name of ['纺织业 - 1', '纺织业 - 2']) {
    const variants = tasks.filter(t => t.name === name);
    assert.equal(variants.length, 2);
    for (const task of variants) {
      const give = task.objectives.find(o => o.type === 'giveItem');
      const itemId = give.itemIds[0];
      const find = task.objectives.find(o => o.type === 'findItem' && o.itemIds.includes(itemId));
      const completed = new Set([find.id]), submitted = { [give.id]: 2 };
      const { rows } = taskNeedSummaryFor({ dump, tasks, mode: options.mode, itemId,
        completedObjectives: completed, submittedCounts: submitted });
      const lookup = patch => taskDemands(tasks, itemId, rows, { ...options, completed, submitted, ...patch })
        .find(r => r.questId === task.id);
      const row = lookup();
      assert.equal(row.category, 'fir');
      assert.equal(row.fir, true);
      assert.equal(row.count, give.count - 2);
      assert.equal(lookup({ completed: new Set([give.id]) }), undefined);
      assert.equal(lookup({ done: new Set([task.id]) }), undefined);
    }
  }
});
test('带√只在同任务同物品的确定配对内传递，不跨阵营或可选目标', () => {
  const give = { id: 'give', type: 'giveItem', itemIds: ['x'], count: 3 };
  const find = { id: 'find', type: 'findItem', itemIds: ['x'], count: 3, foundInRaid: true };
  const list = [
    { id: 'a', name: '同名', faction: 'BEAR', objectives: [give, find] },
    { id: 'b', name: '同名', faction: 'USEC', objectives: [give, { ...find, optional: true }] },
    { id: 'c', name: '其他', faction: 'USEC', objectives: [give, { ...find, itemIds: ['y'] }] },
  ];
  const lookup = faction => taskDemands(list, 'x', [], { ...options, faction })
    .map(row => [row.questId, row.category, row.count]);
  assert.deepEqual(lookup('BEAR'), [['a', 'fir', 3]]);
  assert.deepEqual(lookup('USEC'), [['b', 'plain', 3], ['c', 'plain', 3]]);
});
test('F3 的未解锁提示不覆盖局内估值的保护开关，任务缺口按玩家选择处理', () => {
  const item = { id:'a', name:'a', minFlea:25, p:{ regular:{ last:1 } } };
  const flea = fleaAccess(item, 24, true);
  assert.equal(flea.protect, true);
  assert.equal(fleaAccess(item,25,true).protect,false);
  assert.equal(fleaAccess(item,1,false).protect,false);
  const row = protectNonFirNeeds => valueBackpackRows({ occurrences: [{ item, box: { cols:1, rows:1 }, count:1, fir:'absent' }],
    protectNonFirNeeds, getNeeds: () => ({ flea, rows:[{kind:'task', count:1, fir:false}],
      inventory:{remaining:1,firRemaining:0} }) }).rows[0];
  assert.equal(row(false).advice,'low');
  assert.deepEqual(row(true).reasons,['任务缺口']);
});

test('PvE 已二转只为三转囤货，F3、估值和批量需求隔离同名阶段及存档变更', () => {
  const { allTaskNeedRowsFor, taskNeedSummaryFor } = require('../src/quest-inventory');
  const { completedPrestigeIds } = require('../renderer/common/prestige-tasks');
  const stage = tasks.find(t => t.prestigeStage === 3);
  const objective = stage.objectives.find(o => o.type === 'giveItem');
  const itemId = objective.itemIds[0];
  const done = completedPrestigeIds(tasks, 'pve', { pve: { prestigeLevel: 2 } });
  const config = { ...options, prestigeLevel: 2, done };
  const input = { ...config, tasks, itemId, dump: require('../data/requirements-dump.json'), doneIds: done };
  const legacy = input.dump.modes.regular[itemId];
  const ids = rows => rows.filter(row => row.name.startsWith('新起点')).map(row => row.questId);
  const lookup = patch => taskDemands(tasks, itemId, legacy, { ...config, ...patch });
  assert.deepEqual(ids(lookup()), [stage.id]);
  assert.deepEqual(ids(taskNeedSummaryFor(input).rows), [stage.id]);
  assert.deepEqual(ids(allTaskNeedRowsFor(input)[itemId]), [stage.id]);
  assert.deepEqual(ids(lookup({ prestigeLevel: 3 })), [tasks.find(t => t.prestigeStage === 4).id]);
  assert.deepEqual(ids(lookup({ prestigeLevel: 6 })), []);
  assert.deepEqual(ids(lookup({ completed: new Set([objective.id]) })), []);
  assert.deepEqual(ids(lookup({ submitted: { [objective.id]: objective.count } })), []);
  done.add(stage.id);
  assert.deepEqual(ids(lookup()), []);
  assert.deepEqual(ids(taskNeedSummaryFor(input).rows), []);
  const regular = data.createQuestCatalog(q.tasks).forMode('regular');
  const regularInput = { ...input, mode: 'regular', tasks: regular };
  assert.deepEqual(ids(taskNeedSummaryFor(regularInput).rows), [regular.find(t => t.prestigeStage === 3).id]);
});

test('关闭普通任务物资跟踪仍可反查所有任务开门钥匙，化学品 1 只上交而化学品 2 才开锁', () => {
  const { planTaskNeeds } = require('../src/quest-planning');
  const catalog = data.createQuestCatalog(q.tasks);
  for (const mode of ['pve','regular','pvps']) {
    const all = catalog.forMode(mode, {});
    const checked = all.map(t => t.id);
    const find = (id, completed = new Set()) => {
      const rows = taskDemands(all, id, [], {...options,mode,completed});
      return planTaskNeeds({rows}, all, {checked}, {trackNonFir:false}).rows;
    };
    const key220='5780cfa52459777dfb276eb1';
    const rows=taskDemands(all,key220,[],{...options,mode});
    const handIn=rows.find(r=>r.questId==='5979f9ba86f7740f6c3fe9f2');
    assert.ok(handIn && handIn.category==='plain' && handIn.count===1 && !handIn.opensDoor && !handIn.doorStatus);
    assert.ok(!find(key220).some(r=>r.questId===handIn.questId));
    assert.ok(find(key220).some(r=>r.questId==='597a0b2986f77426d66c0633' && r.category==='key'));
    for (const task of all) {
      for (const o of task.objectives || []) {
        for (const key of o.requiredKeys?.flat() || []) {
          const row = find(key).find(r => r.questId === task.id);
          assert.ok(row && (row.category === 'key' || row.fir), [mode,task.name,q.items[key]].join(' '));
          assert.equal(row.minRemainingPrereqs, 0);
        }
      }
    }
  }
});

test('查价按开门组而非交付件数判断备选，单独完成和不想做都生效', () => {
  const task = { id:'two',name:'两扇门',objectives:[
    {id:'o',type:'visit',requiredKeys:[['a','b'],['a','c']]},
    {id:'p',type:'giveItem',itemIds:['a'],count:2,foundInRaid:true}
  ]};
  const list = [task];
  const need = (stock,extra) => taskDemands(list,'a',[],{...options,stock,...extra})[0];
  const held = {total:1,fir:0};
  assert.equal(need({b:held}).doorStatus.owned,false);
  assert.equal(need({b:held,c:held}).doorStatus.label,'已有替代钥匙');
  assert.equal(need({a:held}).doorStatus.label,'仓库已有');
  assert.equal(need({a:held}).count,2);
  assert.equal(need(null).doorStatus.label,'库存未知');
  assert.equal(need({},{completed:new Set(['o'])}).doorStatus,undefined);
  assert.equal(need({},{done:new Set(['two'])}),undefined);
});

test('别墅后门钥匙和科学家钥匙均有开锁任务，完成开锁目标后消失', () => {
  const items = require('../data/economy-dump.json').items;
  const key = items.find(i=>i.name==='别墅后门钥匙');
  const doors = taskDemands(tasks,key.id,[],options).filter(r=>r.category==='key');
  assert.ok(['塔科夫式手腕','没人能全身而退'].every(name=>doors.some(r=>r.name===name)));
  const rescue = tasks.find(t=>t.name==='救援行动');
  const locks = require('../data/task-lock-keys.json');
  const goal = rescue.objectives.find(o=>locks[o.id]?.length || o.keyPickup);
  const id = goal.keyPickup?.keyId || locks[goal.id][0];
  assert.ok(taskDemands(tasks,id,[],options).some(r=>r.questId===rescue.id));
  const completed = new Set(rescue.objectives.map(o=>o.id));
  assert.ok(!taskDemands(tasks,id,[],{...options,completed}).some(r=>r.questId===rescue.id));
});
