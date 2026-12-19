'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { taskDemands, fleaAccess } = require('../src/item-demand');
const { valueBackpackRows } = require('../src/backpack-value');
const data = require('../src/quests-data');
const q = require('../data/quests-dump.json');
data.applyQuestsOverlay(q, require('node:path').join(__dirname, '../data'));
const tasks = data.createQuestCatalog(q.tasks).forMode('pve');
const options = { mode: 'pve', done: new Set(), completed: new Set(), submitted: {} };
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
test('未解锁有需求，无√且普通保护关闭仍自留', () => {
  const item = { id:'a', name:'a', minFlea:25, p:{ regular:{ last:1 } } };
  const flea = fleaAccess(item, 24, true);
  assert.equal(flea.protect, true);
  assert.equal(fleaAccess(item,25,true).protect,false);
  assert.equal(fleaAccess(item,1,false).protect,false);
  const result = valueBackpackRows({ occurrences: [{ item, box: { cols:1, rows:1 }, count:1, fir:'absent' }],
    protectNonFirNeeds:false, getNeeds: () => ({ flea, rows:[{kind:'task'}] }) });
  assert.equal(result.rows[0].advice,'keep');
});
