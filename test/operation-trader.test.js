'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognizeOperation, readObjective } = require('../src/operation-shot');

test('黑商歼灭：保留 Scav、立交桥、距离、头部和进度，准星不单列为第二项目标', async () => {
  const width = 2560, height = 1440;
  const pixels = Buffer.alloc(width * height * 4);
  // 仅第三位商人有选中底色。OCR 把右上 Scav 排在状态后，准星排在进度后。
  for (let y = 225; y <= 295; y++) pixels.fill(180, 4 * (width * y + 344), 4 * (width * y + 503));
  const text = ['歼灭', '22:31:41', '只\n消灭任意PMC干员：从高于40米的距离命中头部\n0/3\nQ\n奖励\nFENCE'];
  const row = await recognizeOperation({ pixels, width, height, selected: { y: 555, h: 84 },
    badge: '立交桥\n进行中！三\nScav', takenAt: 1, read: async () => text.shift() });
  assert.equal(row.trader, '黑商');
  assert.equal(row.location, '立交桥');
  assert.equal(row.goal, '消灭任意PMC干员:从高于40米的距离命中头部 0/3');
  assert.equal(row.expiresAt - row.takenAt, (22 * 3600 + 31 * 60 + 41) * 1000);
  const { operationDetails } = await import('../renderer/common/operation-tasks.js');
  const details = operationDetails(row, { maps: { interchange: { name: '立交桥' } } });
  assert.equal(details.map, 'interchange');
  assert.equal(details.role, 'Scav');
  assert.equal(details.goals.length, 1);
  assert.deepEqual(details.goals[0].progress, { current: 0, count: 3, remaining: 3 });
});

test('进度后的孤立 Q 不影响下一项目标，保留物品型号、单字条件与多段计数', () => {
  assert.equal(readObjective('击杀 Scav 0 / 3\nQ\n上交 Q 样品\n0/2\n奖励'), '击杀 Scav 0/3\n上交 Q 样品 0/2');
  assert.equal(readObjective('上交型号\nQ\n0/1\n奖励'), '上交型号 Q 0/1');
  assert.equal(readObjective('击杀 Scav\n从高于\n40\n米\n命中头部\n1/3\n奖励'), '击杀 Scav 从高于 40 米 命中头部 1/3');
});
