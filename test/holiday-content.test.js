'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { addHolidayTree, addHolidayNeeds, addHolidayTask } = require('../src/holiday-content');
const { dinner, followups, balls } = require('../data/holiday-2026.json');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { taskNeedSummaryFor } = require('../src/quest-inventory');
const { parseHideoutCard, completeHideoutReview } = require('../src/hideout-shot');
const { classifyShot } = require('../src/shot-classifier');
const { validLevel } = require('../src/hideout-level-store');
const { buildHideoutIndex, taskNeedsFor } = require('../src/ocr-needs');

test('圣诞任务按真实 ID 串起四项，模式视图与日志一致，重复加载保留上游同 ID 条目', async () => {
  const { tasksForMode } = await import('../renderer/common/quest-filter.js');
  const raw = structuredClone(require('../data/quests-dump.json'));
  applyQuestsOverlay(raw, path.join(__dirname, '../data'));
  const catalog = createQuestCatalog(raw.tasks);
  const ids = [dinner, ...followups].map(t => t.id);
  const filter = tasks => tasks.filter(t => ids.includes(t.id));
  for (const mode of ['pvps', 'regular', 'pve']) {
    const chain = filter(catalog.forMode(mode));
    assert.deepEqual(chain, filter(tasksForMode(raw.tasks, mode)));
    assert.deepEqual(chain.map(t => t.name), ['圣诞晚餐', '振奋精神', '奢靡假期', '非法伐木']);
    assert.deepEqual(chain.map(t => raw.traders.find(r => r.id === t.trader).slug), ['prapor', 'prapor', 'skier', 'jaeger']);
    for (const [i, task] of chain.entries()) {
      assert.deepEqual(task.requires, i ? [ids[i - 1]] : []);
      assert.equal(task.wiki, 'https://escapefromtarkov.fandom.com/wiki/' + task.nameEn.replaceAll(' ', '_') + '_(2026)');
      assert.equal(catalog.eventMode({ questId: task.id }), 'unknown');
      assert.equal(catalog.eventMode({ questId: task.id, mode }), mode);
      assert.ok(task.objectives.every(o => !o.zones.length && !o.spots.length));
    }
    const [, cheer, holiday, logging] = chain;
    assert.equal(cheer.objectives[0].stationLevel, 1);
    assert.equal(cheer.objectives[0].type, 'hideoutStation');
    assert.equal(holiday.objectives[0].count, 10);
    assert.deepEqual(logging.maps.map(id => raw.maps[id].key), ['woods', 'shoreline', 'lighthouse', 'customs']);
    assert.ok(logging.objectives.every(o => o.maps.length === 1 && o.count === 5 && o.text.includes('22:00')));
  }
  catalog.find(dinner.id).name = '上游条目';
  assert.equal(addHolidayTask(raw), 0);
  assert.equal(raw.tasks.find(t => t.id === dinner.id).name, '上游条目');
});

test('圣诞晚餐按模式隔离上交目标、攻略、库存及查价提示，保留旧进度和非节日需求', () => {
  const raw = structuredClone(require('../data/quests-dump.json'));
  addHolidayTask(raw);
  const catalog = createQuestCatalog(raw.tasks);
  const normal = { name: '其他任务', count: 3 };
  const dump = { modes: { regular: { other: [normal] }, pve: {} } };
  addHolidayNeeds(addHolidayNeeds(dump));
  assert.deepEqual(dump.modes.pvps.other, [normal]);
  for (const mode of ['pvps', 'pve', 'regular']) {
    const tasks = catalog.forMode(mode);
    const task = tasks.find(t => t.id === dinner.id);
    const counts = mode === 'pvps' ? [2, 2, 1, 1, 1, 1] : [5, 5, 5, 1, 1, 3];
    assert.deepEqual(task.objectives.map(o => o.count), counts);
    assert.deepEqual(task.wikiBrief.checklist.map(o => o.count), counts);
    for (const [i, { item, name }] of dinner.recipe.entries()) {
      assert.equal(raw.items[item], name);
      assert.equal(task.objectives[i].id, dinner.id + '-' + item);
      assert.equal(task.objectives[i].itemTotal, counts[i]);
      const args = { dump, tasks, mode, itemId: item };
      const needs = taskNeedSummaryFor(args);
      assert.equal(needs.firRequired, counts[i]);
      assert.equal(needs.rows[0].questId, dinner.id);
      assert.deepEqual(taskNeedsFor(dump, mode, item).map(t => t.count), [counts[i]]);
      assert.equal(taskNeedSummaryFor({ ...args, doneIds: [dinner.id] }).remaining, 0);
    }
  }
});

test('切换模式同步刷新任务卡材料，英文 Wiki 进入本年详情，中文暂无条目时回退分类', async () => {
  const { tasksForMode } = await import('../renderer/common/quest-filter.js');
  const { taskBriefGuide } = await import('../renderer/common/quest-briefs.js');
  const { wikiLinks } = await import('../renderer/common/wiki-links.js');
  const raw = { traders: require('../data/quests-dump.json').traders };
  addHolidayTask(raw);
  const quest = { allTasks: raw.tasks, dump: {} };
  const source = require('node:fs').readFileSync(path.resolve(__dirname, '../renderer/map.js'), 'utf8');
  const select = source.match(/function selectQuestCatalog\(mode\) \{[\s\S]*?\n\}/)[0];
  const ctx = { quest, questLine: {}, state: {}, tasksForMode, taskBriefGuide,
    AquaDisplayNames: { taskName: t => t.name, taskOriginal: t => t.nameEn },
    renderQuestTraderOptions() {}, updatePrestigeDone() {} };
  require('node:vm').runInNewContext(select, ctx);
  for (const mode of ['pve', 'pvps', 'regular']) {
    ctx.selectQuestCatalog(mode);
    const html = quest.briefGuides.get(dinner.id).sections[0].html;
    assert.deepEqual([...html.matchAll(/ × (\d+)/g)].map(m => +m[1]), mode === 'pvps' ? [2,2,1,1,1,1] : [5,5,5,1,1,3]);
    for (const task of raw.tasks) {
      const guide = quest.briefGuides.get(task.id);
      const [zh, en] = wikiLinks({ type: 'task', id: guide.provisional ? null : task.id, en: task.wiki });
      assert.equal(zh.fallback, task.id !== followups[0].id);
      assert.equal(en.url, task.wiki);
    }
  }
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
