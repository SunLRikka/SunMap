'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { addHolidayTree, addHolidayNeeds, addHolidayTask } = require('../src/holiday-content');
const { dinner, balls } = require('../data/holiday-2026.json');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { taskNeedSummaryFor } = require('../src/quest-inventory');
const { parseHideoutCard, completeHideoutReview } = require('../src/hideout-shot');
const { classifyShot } = require('../src/shot-classifier');
const { validLevel } = require('../src/hideout-level-store');
const { buildHideoutIndex } = require('../src/ocr-needs');

test('圣诞晚餐按俄商接取通知 ID 补入 PVE，快照更新后不覆盖同 ID 条目', () => {
  const raw = structuredClone(require('../data/quests-dump.json'));
  applyQuestsOverlay(raw, path.join(__dirname, '../data'));
  const catalog = createQuestCatalog(raw.tasks);
  const tasks = catalog.forMode('pve', {});
  const matching = tasks.filter(t => t.id === dinner.id);
  assert.equal(matching.length, 1);
  assert.equal(raw.traders.find(t => t.id === matching[0].trader).slug, 'prapor');
  for (const mode of ['regular', 'pvps']) assert.ok(!catalog.forMode(mode, {}).some(t => t.id === dinner.id));
  assert.deepEqual(matching[0].objectives.map(o => o.count), [5, 5, 5, 1, 1, 3]);
  const dump = { modes: { regular: {}, pve: {} } };
  addHolidayNeeds(addHolidayNeeds(dump));
  assert.deepEqual(dump.modes.regular, {});
  for (const { item, name, count } of dinner.recipe) {
    assert.equal(raw.items[item], name);
    const args = { dump, tasks, mode: 'pve', itemId: item };
    const needs = taskNeedSummaryFor(args);
    assert.equal(needs.firRequired, count);
    assert.equal(needs.rows[0].questId, dinner.id);
    assert.equal(taskNeedSummaryFor({ ...args, doneIds: [dinner.id] }).remaining, 0);
  }
  matching[0].name = '上游条目';
  assert.equal(addHolidayTask(raw), 0);
  assert.equal(raw.tasks.find(t => t.id === dinner.id).name, '上游条目');
});

test('圣诞树只补一次，红银紫三球各一，季节设施缺席不推断为零级', () => {
  assert.equal(classifyShot('圣诞树 锁定中 建造条件 供暖 健身区 图书馆 太阳能 情报中心'), 'hideout');
  assert.equal(classifyShot('显示未解锁 行动任务 寻物上交 圣诞树装饰球（红）'), 'trader');
  const market = { hideout: { modules: [] } };
  addHolidayTree(addHolidayTree(market));
  const modules = market.hideout.modules;
  assert.equal(modules.length, 1);
  assert.equal(modules[0].iconItem, undefined);
  assert.ok(require('node:fs').existsSync('data/hideout-icons/' + modules[0].id + '.webp'));
  assert.deepEqual(modules[0].levels[0].requirements.map(r => r.count), [1, 1, 1]);
  const index = buildHideoutIndex(modules);
  for (const ball of balls) assert.ok(index.has(ball.item));
  assert.equal(parseHideoutCard('圣诞树\n锁定中').level, 0);
  assert.equal(parseHideoutCard('圣诞树').level, 1);
  assert.equal(validLevel('christmas-tree', 2), false);
  assert.ok(!completeHideoutReview([], true).some(row => row.id === 'christmas-tree'));
});
