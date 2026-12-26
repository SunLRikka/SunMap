const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('顺序表覆盖快照，已建分区内保持顺序，新增设施不丢失', async () => {
  const { HIDEOUT_ORDER, orderFacilities } = await import('../renderer/common/hideout-grid.js');
  const { addHolidayTree } = require('../src/holiday-content');
  const keys = addHolidayTree(structuredClone(require('../data/market-dump.json'))).hideout.modules.map(m => m.normalizedName);
  assert.deepEqual([...HIDEOUT_ORDER].sort(), keys.sort());
  const shuffled = ['future', ...HIDEOUT_ORDER].reverse().map(key => ({ key }));
  const levels = { security: 2, stash: 3, generator: 0 };
  assert.deepEqual(orderFacilities(shuffled, levels).map(f => f.key), [...HIDEOUT_ORDER, 'future']);
  assert.deepEqual(orderFacilities(shuffled, levels, true).slice(0, 2).map(f => f.key), ['security', 'stash']);
});

test('核对网格超限默认跳过，零级可选且不即时写入', async () => {
  const { mountHideoutGrid } = await import('../renderer/common/hideout-grid.js');
  const doc = { createElement: () => ({
    ownerDocument: doc, classList: { add() {} }, dataset: {}, children: [], setAttribute() {},
    append(...nodes) { this.children.push(...nodes); }, replaceChildren() { this.children = []; },
  }) };
  const host = doc.createElement();
  const draft = mountHideoutGrid(host, [{ key: 'stash', maxLevel: 4 }], { stash: 2 }, {
    review: new Map([['stash', { level: 5 }]]), onChange: assert.fail,
  });
  assert.equal(draft.get('stash'), null);
  const buttons = host.children[0].children.at(-1).children;
  await buttons[0].onclick();
  assert.equal(draft.get('stash'), 0);
  await buttons.at(-1).onclick();
  assert.equal(draft.get('stash'), null);
  mountHideoutGrid(host, [{ key: 'stash', maxLevel: 4 }, { key: 'workbench', maxLevel: 3 }],
    { stash: 4 }, { stashLocked: true, clear: true });
  assert.ok(host.children[0].children.at(-1).children.every(b => b.disabled));
  assert.ok(host.children[1].children.at(-1).children.every(b => !b.disabled));
});

test('设置、核对、资料库使用相同网格', () => {
  for (const [file, count] of [['map', 2], ['library', 1]]) {
    assert.equal(fs.readFileSync('renderer/' + file + '.js', 'utf8').match(/mountHideoutGrid\(/g).length, count);
  }
});
