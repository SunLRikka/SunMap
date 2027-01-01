'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognizeOperation, readObjective, remainingSeconds } = require('../src/operation-shot');

test('选中行蓝色方块不会污染倒计时，两个无计数的上交按钮不会合并火药目标', async () => {
  const clock = '品\n22:34:04';
  assert.equal(remainingSeconds(clock),22*3600+34*60+4);
  assert.equal(remainingSeconds('22:34:04\n22:34:05'),null);
  assert.equal(remainingSeconds('错误\n22:34:04'),null);
  const replies = ['寻物上交',clock,'上交在战局中找到或合成的物品：“Hawk”火药\n上交\n上交在战局中找到或合成的物品：\n“Kite”火药\n上交\n奖励\n经验'];
  const row = await recognizeOperation({pixels:Buffer.alloc(1920*1080*4),width:1920,height:1080,
    selected:{y:820,h:65},badge:'任意地点\n进行中！',takenAt:120,read:async () => replies.shift()});
  const {operationDetails} = await import('../renderer/common/operation-tasks.js');
  const {goals}=operationDetails(row,{items:{a:'“Hawk”火药',b:'“Kite”火药'}});
  assert.deepEqual(goals.map(g => [g.item.id,g.fir,g.progress]),[['a',true,null],['b',true,null]]);
  assert.equal(readObjective('💯\n田\n消灭Scav：从高于80米的距离\n0/7'),'消灭Scav:从高于80米的距离 0/7');
  assert.equal(readObjective('V\n在单场战局中找到指定类别的物品：急救包\n0/7\n携带指定类别的战局内发现物品撤离：急救包'),
    '在单场战局中找到指定类别的物品:急救包 0/7\n携带指定类别的战局内发现物品撤离:急救包');
});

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

test('三人图标与准星分开识别，OCR 换行和粘连都能还原击杀对象、距离和共享标签', async () => {
  const { parseOperation } = require('../src/operation-shot');
  const { operationDetails, mergeOperations } = await import('../renderer/common/operation-tasks.js');
  const input = { title:'歼灭', badge:'任意地点 进行中', clock:'15:57:12', takenAt:123 };
  for (const objective of ['💯\n田\n消灭Scav：从高于80米的距离\n0/7', '💯 田 消灭Scav从高于80米的距离 0/7']) {
    const row = parseOperation({ ...input, objective });
    const detail = operationDetails(row, {});
    assert.equal(row.squadShared, true);
    assert.doesNotMatch(row.goal, /💯|田/);
    assert.equal(detail.goals[0].label, '击杀 Scav · 80 米外');
    assert.equal(detail.goals[0].progress.count, 7);
    assert.equal(operationDetails({ ...row, goal:objective.replace(/\n/g,' '), squadShared:false }, {}).squadShared, true);
  }
  assert.equal(parseOperation({ ...input, objective:'8\n日\n消灭任意PMC干员：命中胸腔或胃部\n0/2' }).squadShared, true);
  assert.ok(!parseOperation({ ...input, objective:'田 消灭Scav 0/7' }).squadShared);
  const old = parseOperation({ ...input, objective:'💯 田 消灭Scav从高于80米的距离 0/7' });
  const newShot = parseOperation({ ...input, objective:'消灭Scav：从高于80米的距离 1/7' });
  const saved = mergeOperations([], [old,newShot], input.takenAt);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].squadShared, true);
  assert.match(saved[0].goal, /1\/7$/);
  for (const scale of [1, .75, .5]) {
    const width = 2560 * scale, height = 1440 * scale;
    const pixels = Buffer.alloc(width * height * 4);
    for (const [x,y] of [[809,841],[799,845],[820,845],[809,856]]) {
      pixels[4*(Math.floor(y*scale)*width + Math.floor(x*scale))+1] = 180;
    }
    const texts = ['歼灭', input.clock, '消灭Scav 0/7\n奖励'];
    const row = await recognizeOperation({ ...input, pixels, width, height, selected:{y:555,h:84}, read:async()=>texts.shift() });
    assert.equal(row.squadShared, true);
  }
});
