'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOperation, recognizeOperation, remainingSeconds, readObjective } = require('../src/operation-shot');
const { classifyShot } = require('../src/shot-classifier');
const board = import('../renderer/common/operation-tasks.js');
const now = Date.UTC(2026, 11, 27, 1);
const detail = { title: '寻物上交', trader: '滑雪者', clock: '23:56:11', badge: '任意地点\n进行中！',
  objective: '上交在战局中找到或合成的物品：“红球”\n奖励\n10 000', takenAt: now };

test('商人页优先于顶部商人总览，常规任务继续走旧识别', () => {
  assert.equal(classifyShot('Prapor Therapist Ragman 0.20 显示已完成 行动任务 进行中'), 'trader');
  assert.equal(classifyShot('Prapor Therapist Ragman 0.20 声望'), 'traders');
  assert.equal(parseOperation({ ...detail, title: '圣诞晚餐' }), null);
  assert.equal(parseOperation({ ...detail, title: '投机第一步' }), null);
  for (const badge of ['准备就绪', '已完成', '', '失败']) {
    assert.equal(parseOperation({ ...detail, badge }).skip, true);
  }
});

test('只认选中行时限，排除奖励、图标碎片和错误时钟', async () => {
  assert.equal(remainingSeconds('6 天 23：55：21 >'), 7 * 86400 - 279);
  for (const s of ['', '99:99:99', '7天00:00:00', '24:01:00', '10:21:22\n10:21:23', '1:02']) {
    assert.equal(remainingSeconds(s), null);
  }
  assert.equal(readObjective('2\n消灭目标：Scav 从 高于 80 米的距离\n0/3\n奖励\n员工文档'), '消灭目标:Scav 从 高于 80 米的距离 0/3');
  assert.equal(parseOperation({ ...detail, clock: '' }).incomplete, true);
  assert.equal(parseOperation({ ...detail, objective: '奖励\n经验' }).incomplete, true);
  const boxes = [], values = ['撤离地点', '23:56:07', '以幸存状态从地点“地下室”撤离点撤离\n0/2\n奖励'];
  const args = { width: 1280, height: 720, pixels: Buffer.alloc(1280 * 720 * 4), takenAt: now,
    badge: '工厂\n进行中', read: async box => { boxes.push(box); return values.shift(); } };
  assert.equal(await recognizeOperation(args), null);
  const result = await recognizeOperation({ ...args, selected: { y: 611, h: 42 } });
  assert.deepEqual([boxes[1].y, boxes[1].h], [611, 42]);
  assert.equal(result.location, '工厂');
  assert.equal(result.trader, '');
  assert.match(result.goal, /地下室.*0\/2/);
  assert.equal(result.expiresAt, now + (86400 - 233) * 1000);
});

test('同名日常和周常分列，重拍更新进度并保留周期和完成勾选', async () => {
  const { mergeOperations, canApplyTasks } = await board;
  const daily = parseOperation(detail);
  const weekly = parseOperation({ ...detail, clock: '6天 23:55:00', objective: '上交香烟\n0/11' });
  const rows = mergeOperations([], [daily, weekly, daily], now);
  assert.deepEqual(rows.map(r => r.kind), ['daily', 'weekly']);
  assert.equal(rows[0].goal.endsWith('红球'), true);
  rows[1].done = true;
  const retaken = { ...weekly, goal: '上交香烟 2/11', takenAt: now + 6 * 86400000, kind: 'daily' };
  const after = mergeOperations(rows, [retaken], retaken.takenAt);
  assert.equal(after.length, 2);
  assert.equal(after[1].goal, '上交香烟 2/11');
  assert.equal(after[1].kind, 'weekly');
  assert.equal(after[1].done, true);
  assert.equal(rows[1].goal, '上交香烟 0/11');
  assert.equal(canApplyTasks({ operations: [{ ...weekly, skip: true }] }), false);
  assert.equal(canApplyTasks({ operations: [daily] }), true);
  assert.equal(canApplyTasks({ matched: [{}] }), true);
  assert.deepEqual(mergeOperations([], [daily], daily.expiresAt), []);
  assert.deepEqual(mergeOperations([], [weekly], now - 120000), []);
});
