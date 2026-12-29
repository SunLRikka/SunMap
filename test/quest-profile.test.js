const test = require('node:test');
const assert = require('node:assert/strict');
const { createQuestCatalog, applyQuestsOverlay } = require('../src/quests-data');
const { effectiveLevels } = require('../src/quest-profile');
const data = structuredClone(require('../data/quests-dump.json'));
applyQuestsOverlay(data, 'data');
const catalog = createQuestCatalog(data.tasks);
test('切换角色会更新钥匙与物品需求的名称过滤缓存', () => {
  const main = require('node:fs').readFileSync('main.js','utf8');
  const settings = { gameEdition:'白边' };
  const ctx = { settings, ensureQuestCatalog: () => catalog, questSlice: () => ({done:[]}),
    currentGameMode: () => 'regular', foldText: name => name };
  require('node:vm').runInNewContext('let doneTaskNameCache;\n' +
    ['ensureQuestTasks','doneTaskNames'].map(fn => main.match(new RegExp('function ' + fn + '.*?\\{[\\s\\S]*?\\n\\}'))[0]).join('\n'),ctx);
  assert.ok(ctx.doneTaskNames().has('镜头就位，开拍！'));
  settings.gameEdition = '黑边';
  assert.ok(!ctx.doneTaskNames().has('镜头就位，开拍！'));
  const twins = [{id:'a',name:'新起点'}, {id:'b',name:'新起点'}];
  ctx.ensureQuestTasks = () => twins;
  const ignored = ['a'];
  ctx.questSlice = () => ({done:[],ignored});
  assert.ok(!ctx.doneTaskNames().has('新起点'));
  ignored.push('b');
  assert.ok(ctx.doneTaskNames().has('新起点'));
  ignored.pop();
  assert.ok(!ctx.doneTaskNames().has('新起点'));
});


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
