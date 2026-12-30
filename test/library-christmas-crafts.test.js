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

test('圣诞树只补本季常驻档和 PvE 的空条件，保留上游明确任务和后续活动数据', async () => {
  const { christmasTreeStationId, christmasCraftHint } = await helpers;
  for (const mode of ['pve', 'regular']) assert.equal(christmasTreeStationId(market, mode), 'tree');
  assert.equal(christmasTreeStationId(market, 'pvps'), null);
  assert.equal(christmasTreeStationId({ ...market, fetchedAt: '2027-12-30T00:00:00Z' }, 'pve'), null);
  assert.equal(christmasCraftHint(recipe('5ed51652f6c34d2cc26336a1', { taskUnlock: 'explicit' })), '');
  assert.match(christmasCraftHint(recipe('674da107c512807d1a0e7436')), /核对材料/);
  assert.match(christmasCraftHint(recipe('6b216760fabd74b6d50ea808')), /后续节日任务/);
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
    ...await helpers, ...offers, state, queryTokens: () => null, recipeMode: mode => mode,
    materialFleaReason: () => '', priceById: () => 10, itemById: () => null,
    escapeHtml: String, num: String, stationLabel: String, ZH_COLLATOR: new Intl.Collator(),
    selectHtml: () => '', materialTools: () => '', offerTools: () => '', hideDetail() {},
    renderList: cfg => { table = cfg; },
  });
  vm.runInContext(section('const UNLOCK_COLUMN =', 'function traderOfferCell(') +
    section('function recipeSummary(', '/* ---------- 7.7') + 'renderCraft()', context);
  const cell = table.columns.find(c => c.key === 'unlock').cell;
  assert.match(table.summary, /圣诞晚餐.*Cheer Up/);
  assert.match(cell(table.rows[0]), /已解锁/);
  assert.match(cell(table.rows[1]), /Cheer Up/);
  assert.match(cell(table.rows[2]), /待核实/);
  state.onlyUnlocked = true;
  context.renderCraft();
  assert.deepEqual(Array.from(table.rows, row => row.rewards[0].name), ['6937ed118715e9fd1b0f286d', 'open']);
  state.offerContext.hideoutLevels.tree = 0;
  context.renderCraft();
  assert.equal(table.rows.length, 0);
  state.filters.station = 'workbench';
  context.renderCraft();
  assert.equal(table.rows.length, 1);
  assert.equal(table.summary, undefined);
});
