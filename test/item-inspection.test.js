'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const presentation = import('../renderer/common/item-presentation.js');

test('物品检视优先本地中文说明与无字原图，不重复展示英文名', async () => {
  const { inspectionData } = await presentation;
  const item = { id:'ordinary', name:'钥匙', nameEn:'Key', short:'Key', w:1, h:1, weight:0.015, minFlea:20,
    categoryName:'机械钥匙', description:'备用说明', grid:'key-grid.webp', icon:'key-icon.webp' };
  const result = inspectionData(item, '原版说明');
  assert.deepEqual(result, {
    category:'机械钥匙', description:'原版说明', size:'1 × 1 格', weight:'0.015 千克', flea:'20 级可购买',
    sources:['app://data/item-icons/key-icon.webp','app://data/item-icons/key-grid.webp'],
  });
  assert.equal(inspectionData(item, 'Untranslated').description, '备用说明');
  assert.equal(inspectionData({ ...item, blocked:true }).flea, '禁止交易');
});

test('任务与剧情道具保留非标准图名和中文说明，不把缺失信息写成可交易', async () => {
  const { inspectionData } = await presentation;
  for (const kind of ['storyOnly','taskOnly']) {
    const item = { [kind]:true, id:'task', description:'交付任务使用。', icon:'task.webp', grid:'task.webp' };
    assert.deepEqual(inspectionData(item), {
      category:'任务物品', description:'交付任务使用。', size:'', weight:'', flea:'任务专用',
      sources:['app://data/item-icons/task.webp'],
    });
  }
});

test('物品检视过滤跨目录与远端图片，缺中文时明确提示', async () => {
  const { inspectionData } = await presentation;
  const result = inspectionData({ id:'unknown', icon:'../fake.webp', grid:'https://example.org/grid.webp',
    description:'Untranslated', categoryName:'Quest' });
  assert.deepEqual(result.sources, []);
  assert.equal(result.description,'暂未收录中文说明。');
  assert.equal(result.category,'物品');
  assert.equal(result.flea,'购买等级未收录');
});
