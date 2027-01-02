'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
const helpers = import('../renderer/common/christmas-crafts.js');
const library = fs.readFileSync(require.resolve('../renderer/library.js'), 'utf8');
const section = (a, b) => library.slice(library.indexOf(a), library.indexOf(b, library.indexOf(a)));
const market = {
  fetchedAt: '2026-12-30T03:00:00Z',
  hideout: { modules: [{ id: 'tree', normalizedName: 'christmas-tree' }] },
};
const recipe = (item, props = {}) => ({
  id: item, stationId: 'tree', level: 1, taskUnlock: null,
  reward: [{ item, count: 1 }], require: [], ...props,
});

test('圣诞树按模式校对活动解锁条件，保留其他明确任务和后续活动数据', async () => {
  const { christmasTreeStationId, christmasCraftHint } = await helpers;
  for (const mode of ['pve', 'regular']) assert.equal(christmasTreeStationId(market, mode), 'tree');
  assert.equal(christmasTreeStationId(market, 'pvps'), 'tree');
  assert.equal(christmasTreeStationId({ ...market, fetchedAt: '2027-12-30T00:00:00Z' }, 'pve'), null);
  assert.equal(christmasCraftHint(recipe('5ed51652f6c34d2cc26336a1', { taskUnlock: 'explicit' })), '');
  assert.match(christmasCraftHint(recipe('674da107c512807d1a0e7436')), /核对材料/);
  assert.match(christmasCraftHint(recipe('6b216760fabd74b6d50ea808')), /非法伐木/);
  assert.match(christmasCraftHint(recipe('other')), /待核实/);
});

test('圣诞树制作表在未核实活动条件时不标已解锁，基础配方仍检查设施等级', async () => {
  const offers = await import('../renderer/common/offer-unlocks.js');
  const state = {
    mode: 'pve', filters: { station: 'tree' },
    data: { market: { ...market, crafts: [
      recipe('6937ed118715e9fd1b0f286d'), recipe('5ed51652f6c34d2cc26336a1'), recipe('unknown'),
      recipe('open', { taskUnlock: 'done' }), recipe('ordinary', { stationId: 'workbench' }),
    ] } },
    offerContext: offers.unlockContext({ hideoutLevels: { 'christmas-tree': 1, workbench: 1 }, doneTaskIds: ['done'] }, market.hideout.modules),
  };
  let table;
  const context = vm.createContext({
    ...await helpers, ...offers, ...await import('../renderer/common/recipe-access.js'), state,
    ...await import('../renderer/common/wiki-links.js'), AquaDisplayNames: require('../renderer/common/display-names'),
    queryTokens: () => null, recipeMode: mode => mode,
    materialFleaReason: () => '', priceById: () => 10, itemById: () => null,
    escapeHtml: String, num: String, stationLabel: String, ZH_COLLATOR: new Intl.Collator(),
    selectHtml: () => '', materialTools: () => '', offerTools: () => '', hideDetail() {},
    renderList: cfg => { table = cfg; },
  });
  vm.runInContext(section('const UNLOCK_COLUMN =', 'function traderOfferCell(') +
    section('function recipeSummary(', '/* ---------- 7.8') + 'renderCraft()', context);
  const cell = table.columns.find(c => c.key === 'unlock').cell;
  assert.match(table.summary, /圣诞晚餐.*振奋精神.*奢靡假期.*非法伐木/);
  assert.doesNotMatch(table.summary, /振奋精神解锁 SJ/);
  assert.match(cell(table.rows[0]), /已解锁/);
  assert.match(cell(table.rows[1]), /振奋精神/);
  const { tasks } = require('../src/quests-data').load(require.resolve('../data/quests-dump.json'));
  const review = tasks.find(t => t.name === '真实评价');
  state.data.quests = new Map([[review.id, review]]);
  const gated = { ...table.rows[1], taskIds: [review.id], missing: [{ type: 'task', id: review.id }] };
  assert.match(cell(gated), /真实评价.*\/wiki\/Honest_Review".*英文 Wiki/);
  assert.match(cell(table.rows[2]), /待核实/);
  state.onlyUnlocked = true;
  context.renderCraft();
  assert.deepEqual(Array.from(table.rows, row => row.rewards[0].name), ['6937ed118715e9fd1b0f286d', 'open']);
  state.offerContext.doneTaskIds.add((await helpers).holidayIds.振奋精神);
  context.renderCraft();
  assert.equal(table.rows.length,3);
  assert.match(cell(table.rows[1]), /已解锁.*✓ 振奋精神/);
  state.offerContext.hideoutLevels.tree = 0;
  context.renderCraft();
  assert.equal(table.rows.length, 0);
  state.filters.station = 'workbench';
  context.renderCraft();
  assert.equal(table.rows.length, 1);
  assert.doesNotMatch(table.summary, /圣诞晚餐/);
  state.pendingRowId = state.data.market.crafts[1].id + '|pve';
  state.favoriteCraftsOnly = true;
  context.renderCraft();
  assert.deepEqual(Array.from(table.rows, row => row.key), [state.pendingRowId]);
  assert.equal(state.filters.station, 'workbench');
  assert.equal(state.onlyUnlocked, true);
  assert.equal(state.favoriteCraftsOnly, true);
});

test('本期全量配方与任务管理共用 ID，两套背包与模式争议不冒充已解锁', async () => {
  const { christmasGate, christmasTreeStationId, holidayIds } = await helpers;
  const snapshot = require('../data/market-dump.json');
  const { dinner, followups } = require('../data/holiday-2026.json');
  assert.deepEqual(holidayIds,Object.fromEntries([dinner,...followups].map(t=>[t.name,t.id])));
  for (const mode of ['regular','pve','pvps']) {
    const tree = christmasTreeStationId(snapshot,mode);
    const rows = snapshot.crafts.filter(c=>c.mode===mode && c.stationId===tree);
    const gates = rows.map(c=>christmasGate(c,mode));
    assert.equal(gates.filter(g=>g.taskUnlock===null).length,7);
    assert.equal(gates.filter(g=>g.taskUnlock===holidayIds.振奋精神).length,mode==='pvps'?8:11);
    assert.equal(gates.filter(g=>g.hint?.includes('背包')).length,2);
    const blue = rows.find(c=>c.reward[0].item==='5c0e531d86f7747fa23f4d42');
    assert.equal(blue.duration,2400);
    assert.ok(christmasGate(recipe('unknown',{taskUnlock:[holidayIds.振奋精神]}),mode).hint);
    assert.equal(christmasGate({...blue,taskUnlock:[holidayIds.振奋精神]},mode).taskUnlock,mode==='pvps'?undefined:holidayIds.振奋精神);
    assert.equal(christmasGate(blue,mode).taskUnlock,mode==='pvps'?undefined:holidayIds.振奋精神);
    assert.equal(christmasGate({...blue,taskUnlock:undefined},mode).taskUnlock,mode==='pvps'?undefined:holidayIds.振奋精神);
  }
});
