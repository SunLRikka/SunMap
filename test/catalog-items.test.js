'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadStoryItems } = require('../renderer/common/story-items');
const { buildEconIndex, fillHandbookCategories } = require('../src/econ-index');
const { validWebp } = require('../tools/fetch-item-icons');
const { foldText } = require('../src/search-fold');
const economy = require('../data/economy-dump.json');
const taskItems = require('../data/task-items.json').items;
const descriptions = require('../data/item-labels/description.json');
const read = async file => require('../data/' + file);

test('搜 C-3 按中英文名称匹配，物品 ID 仅完整输入时命中', async () => {
  const { matchFields, queryTokens, ITEM_SEARCH_KEYS } = await import('../renderer/common/item-search.js');
  const find = raw => {
    const q = queryTokens(raw);
    return economy.items.filter(it => matchFields(it, ITEM_SEARCH_KEYS, q));
  };
  const key = economy.items.find(it => it.name === 'C-3 舱室钥匙卡');
  const pickle = economy.items.find(it => it.name === '一罐酸黄瓜');
  assert.ok(pickle.id.includes('c3'));
  const hits = find('C-3');
  assert.ok(hits.includes(key));
  assert.ok(!hits.includes(pickle));
  assert.deepEqual(hits, economy.items.filter(it =>
    ['name','short','nameEn','shortEn'].some(k => foldText(it[k]).includes('c3'))));
  assert.deepEqual(find(pickle.id.toUpperCase()), [pickle]);
  assert.ok(!find(pickle.id.slice(1)).includes(pickle));
});

test('任务道具进入搜索、检视与任务物品分类，已有市场记录按 ID 保留', async () => {
  const { itemCategories } = await import('../renderer/common/item-categories.js');
  const extra = await loadStoryItems(read);
  const prices = new Map(economy.items.map(it => [it.id, it]));
  const index = buildEconIndex(economy, extra);
  const tree = itemCategories(economy, [...extra.values()].filter(it => !prices.has(it.id)));
  const taskGroup = tree.roots.find(c => c.name === '任务物品');
  assert.equal(index.items.length, index.byId.size);
  const target = Object.entries(taskItems).find(([,it]) => it.name === '装有可疑物质的容器');
  assert.ok(target);
  for (const [id, item] of Object.entries(taskItems)) {
    const hit = index.byId.get(id);
    assert.ok(hit, item.name);
    if (prices.has(id)) {
      assert.equal(hit.p, prices.get(id).p);
      assert.equal(hit.taskOnly, undefined);
      continue;
    }
    assert.ok(taskGroup.items.has(id), item.name);
    assert.ok(hit.taskOnly);
    assert.equal(hit.p, undefined);
    assert.equal(hit.fleaAllowed, false);
    assert.equal(hit.grid, item.icon);
    assert.equal(hit.icon, item.icon);
    assert.equal(hit.description, descriptions[id]);
    assert.ok(hit.w > 0 && hit.h > 0 && Number.isFinite(hit.weight));
    for (const field of ['name','short','nameEn']) {
      assert.ok(index.byText.get(foldText(hit[field]))?.some(it => it.id === id), hit.name + field);
    }
  }
  assert.equal(tree.nodes.get('uncategorized')?.items.size || 0, 0);
});

test('完整离线物品库逐件校验图片文件、中文说明与分类，包含无报价的任务和剧情道具', async () => {
  const items = economy.items.map(it => ({ ...it }));
  fillHandbookCategories(items, economy.categories, true);
  for (const it of items) {
    assert.ok(it.cats.length, it.name);
    assert.match(it.categoryName || '', /[\p{Script=Han}]/u, it.name);
  }
  const index = buildEconIndex({ ...economy, items }, await loadStoryItems(read));
  const imageDir = path.resolve(__dirname, '../data/item-icons');
  for (const {id, name, icon, grid} of index.items) {
    assert.match(descriptions[id] || '', /[\p{Script=Han}]/u, name);
    for (const file of new Set([icon, grid])) {
      assert.match(file, /^[a-z0-9_-]+\.webp$/i);
      assert.ok(validWebp(fs.readFileSync(path.join(imageDir, file))), name + ' ' + file);
    }
  }
});
