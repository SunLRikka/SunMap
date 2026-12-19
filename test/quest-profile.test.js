const test = require('node:test');
const assert = require('node:assert/strict');
const { createQuestCatalog, applyQuestsOverlay } = require('../src/quests-data');
const { effectiveLevels } = require('../src/quest-profile');
const data = structuredClone(require('../data/quests-dump.json'));
applyQuestsOverlay(data, 'data');
const catalog = createQuestCatalog(data.tasks);

test('四档版本在角色目录与地图一致，切换不改历史仓库', async () => {
  const { tasksForMode } = await import('../renderer/common/quest-filter.js');
  const levels = { stash: 2 };
  for (const gameEdition of ['白边', '蓝边', '黑边', '黑边+蓝边']) {
    const settings = { gameEdition };
    for (const tasks of [catalog.forMode('regular', settings), tasksForMode(data.tasks, 'regular', settings)]) {
      assert.equal(tasks.some(t => t.name === '镜头就位，开拍！'), gameEdition.includes('黑边'));
    }
    assert.equal(effectiveLevels(levels, settings).stash, gameEdition === '白边' ? 2 : 4);
    assert.equal(effectiveLevels({}, settings).stash, gameEdition === '白边' ? undefined : 4);
  }
  assert.equal(levels.stash, 2);
});

test('PvE 独立阵营，赛季服沿用 PvP', () => {
  const settings = { pveFaction: 'BEAR', pvpFaction: 'USEC' };
  for (const mode of ['pve', 'regular', 'pvps']) {
    const names = catalog.forMode(mode, settings).map(t => t.name);
    assert.equal(names.includes('反抗'), mode !== 'pve');
    assert.equal(names.includes('我们的土地，我们的血'), mode === 'pve');
  }
});
