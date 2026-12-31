'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { handoverGrid, recognizeHandover, adviseHandover } = require('../src/handover');
const { dispatchShot } = require('../src/shot-pipeline');
const { fixture } = require('./handover-fixture');

test('局外带坐标截图只送上交估价。自动截图、其他程序和收图弹窗不重复处理，不清理原件', async () => {
  const calls = [];
  for (const patch of [{}, { popup: true }, { isAutoScreenshot: true }, { foreground: false },
    { isInRaid: true, isCursorShowing: true, hasPosition: false }]) {
    await dispatchShot({ isInRaid: false, foreground: true, hasPosition: true, ...patch }, {
      handover: () => calls.push('handover'), backpack: () => calls.push('bag'),
      popup: () => { calls.push('popup'); return { routed: 'handover' }; },
    }, () => calls.push('delete'));
  }
  assert.deepEqual(calls, ['handover', 'popup', 'bag']);
});

test('上交弹窗按原生网格取完整物品，保留同品不同位置，不把普通仓库网格当成候选', async () => {
  const { items } = require('../data/economy-dump.json');
  for (const scale of [1, .75]) {
    const image = fixture(scale);
    const grid = handoverGrid(image);
    assert.equal(grid.slots.length, 2);
    const rows = await recognizeHandover(image, grid, items);
    assert.deepEqual(rows.map(row => [row.item?.short, row.row, row.col, row.fir]),
      [['马宝路', 1, 1, false], ['马宝路', 1, 2, false]]);
    image.pixels.fill(0, 0, 4 * image.width * Math.round(415 * scale));
    assert.equal(handoverGrid(image), null);
  }
});

test('切换截图后可以终止旧的图标搜索', async () => {
  const image = fixture();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(recognizeHandover(image, handoverGrid(image), [], controller.signal), { name: 'AbortError' });
});

const occurrence = (id, fir = false, w = 1) => ({ item: { id, name: id, w, h: 1 }, row: 1, col: 1, fir });
function assess(data, prices, lookup = () => ({ rows: [] })) {
  return adviseHandover(data, { mode: 'pve', getNeeds: lookup, pricing: { preferManual: true, manual: { pve: prices } } });
}

test('按同屏整件价比较，带√的低价项作备选，单一高价项仍提醒保留', () => {
  const rows = assess([occurrence('big', false, 3), occurrence('small', true), occurrence('small')],
    { big: 15000, small: 9000 });
  assert.deepEqual(rows.map(row => row.advice), ['give', 'spare', 'keep']);
  assert.match(rows[2].reason, /6,000/);
  assert.equal(assess([occurrence('rare')], { rare: 98000 })[0].advice, 'keep');
});

test('当前任选上交任务不能锁住全部同屏候选，保留任务名称供核对', () => {
  const rows = assess([occurrence('a', true), occurrence('b', true)], { a: 9000, b: 17000 },
    () => ({ rows: [{ kind: 'task', category: 'pool', poolRemaining: 10, text: '微型客车' }] }));
  assert.deepEqual(rows.map(row => row.advice), ['spare', 'keep']);
  assert.match(rows[0].reason, /微型客车/);
});

test('保留自定义、任务和设施材料。未匹配、缺价和缺需求数据不建议上交', () => {
  const demands = {
    mine: { rows: [], customKeep: true },
    quest: { rows: [{ kind: 'task', text: '任务 A', fir: true }] },
    tool: { rows: [{ kind: 'hideout', text: '工作台' }] },
    none: { rows: [] },
  };
  const rows = assess([occurrence('mine'), occurrence('quest', true), occurrence('tool'), occurrence('none'),
    occurrence('missing'), {}], { mine: 1, quest: 2, tool: 3, missing: 4 }, id => demands[id]);
  assert.deepEqual(rows.map(r => r.advice), ['keep', 'keep', 'keep', 'review', 'review', 'review']);
  assert.match(rows[0].reason, /自定义/);
  assert.match(rows[1].reason, /任务 A/);
  assert.match(rows[2].reason, /工作台/);
});
