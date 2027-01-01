'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const presentation = import('../renderer/common/item-presentation.js');

test('物品角标只匹配本地稳定 ID，旧版带字格图不叠加简称', async () => {
  const { localItemImage } = await import('../renderer/common/item-art.js');
  const item=require('../data/economy-dump.json').items.find(i=>i.name.includes('咸狗'));
  const icon='app://data/item-icons/'+item.icon;
  const photo=localItemImage(icon);
  assert.equal(photo.id,item.id);
  assert.equal(photo.original,'app://data/item-art/'+item.id+'.webp');
  assert.equal(localItemImage(photo.original).printed,false);
  assert.equal(localItemImage('app://data/item-icons/'+item.grid).printed,true);
  for(const src of ['https://data/item-icons/'+item.icon,icon+'?fake',icon+'/../other.webp',
    'app://data/trader-portraits/'+item.icon,'app://data/item-icons/../'+item.icon]) assert.equal(localItemImage(src),null);
});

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
