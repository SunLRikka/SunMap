'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { normalizeLibraryFilters, createLibraryFilterStore } = require('../renderer/common/library-filters');
const source = fs.readFileSync(require.resolve('../renderer/library.js'), 'utf8');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

test('筛选白名单保留 0、false、取消筛选，拒绝未识别字段、类型和越界值', () => {
  const valid = { collectUnfinished:true, ledgerSoonOnly: false, ledgerSlot: 0, ledgerCurrency: 'USD', ritualLimit: 5, ritualThreshold: 0,
    stashFilter: 'all', stashTrader: '', onlyUnlocked: true, gearType: 'backpack', hideoutStatus: 'hide-blocked', recipeAccess: 'ready' };
  const invalid = { collectUnfinished:'true', ledgerSoonOnly: 1, ledgerSlot: 6, ledgerCurrency: '<bad>', ritualLimit: 0, ritualThreshold: 2000001,
    stashFilter: 'dummy', stashTrader: {}, onlyUnlocked: 'false', gearType: 'invalid', hideoutStatus: 'DROP',
    skillGroup: 'unknown', category: 'x'.repeat(129), station: null, q: '临时', id: 'item', draftName: '草稿', recipeAccess:'invalid' };
  assert.deepEqual(normalizeLibraryFilters({ pve: valid, other: valid }, { pve: invalid, regular: invalid, pvps: [] }), { pve: valid });
  assert.deepEqual(normalizeLibraryFilters({ pve: valid }, { pve: { hideoutStatus: '' } }).pve.hideoutStatus, '');
});

test('多个窗口只发送有变化的当前模式字段，保存失败后允许原值重试', async t => {
  const writes = [];
  const warn = t.mock.method(console, 'warn', () => {});
  const forMode = createLibraryFilterStore({ pve: { ledgerSlot: 0 } }, async patch => {
    writes.push(patch);
    if (writes.length === 1) throw Error('临时写入失败');
  });
  const patch = { ledgerSlot: 0, ledgerSoonOnly: false, q: '临时跳转' };
  for (let i = 0; i < 3; i++) await forMode('pve').saveFilters(patch);
  await forMode('invalid').saveFilters({ ledgerSoonOnly: true });
  assert.equal(warn.mock.callCount(), 1);
  assert.deepEqual(writes, Array(2).fill({ libraryFilters: { pve: { ledgerSoonOnly: false } } }));
  assert.deepEqual(forMode('pve').filters, { ledgerSlot: 0, ledgerSoonOnly: false });
  assert.deepEqual(forMode('pvps').filters, {});
});

function fixture(initial, legacy = {}) {
  const query = { value: '' }, detail = { innerHTML: '旧详情', classList: { add() {} } };
  const state = { mode: 'pve', collection: { mode: 'pvps' }, tab: 'items', q: '', filters: {}, sel: {}, pages: {},
    data: { economy: { categories: [{ id: 'food', handbook: true }], ammo: [{ id: 'a', caliber: 'AP' }],
      items: [{ id: 'a', name: '子弹' }, { id: 'b', name: '盐水溶液' }, { id: 'c', name: '同名' }, { id: 'd', name: '同名' }] },
    market: { crafts: [{ stationId: 'workbench' }], barters: [{ traderId: 'mechanic', mode: 'pve' }] } } };
  const writes = [];
  const save = patch => { writes.push(patch); };
  const context = { state, createLibraryFilterStore, initial, save, storyItems: new Map(),
    lsGet: key => legacy[key] || '0', $: selector => selector === '#q' ? query : detail,
    paintMode() {}, render() {}, pendingGoto: null,
    TABS: ['items', 'ammo', 'gear', 'keys', 'hideout', 'collect', 'skills'].map(id => ({ id })) };
  const api = vm.runInNewContext(
    section('const LS_FLEA_MATERIALS', 'const LS_COLLECT') +
    source.match(/function recipeMode[^\n]+/)[0] + '\n' +
    section('function collectionTab()', 'function collectionOverrides()') +
    section('function leaveLibraryJump()', 'function switchTab(') +
    section('function applyGoto(', 'function onGoto(') + section('function onGoto(', '\n}\n') + '\n}\n' +
    'filtersForMode = createLibraryFilterStore(initial, save);' +
    '({ restoreLibraryFilters, changeLibraryFilter, onGoto, leaveLibraryJump, distant: () => hideDistant })', context);
  return { ...api, query, detail, state, writes };
}

test('分类、口径、类型、设施、商人、技能和藏身处恢复，失效选项不再过滤', () => {
  const fields = { category: 'food', caliber: 'AP', gearType: 'rig', station: 'workbench', trader: 'mechanic',
    skillGroup: 'mental', onlyUnlocked: true };
  const { state, restoreLibraryFilters, writes } = fixture({ pve: fields, pvps: { hideoutStatus: 'blocked' } });
  for (const tab of ['items', 'ammo', 'gear', 'craft', 'barter', 'skills']) {
    state.tab = tab;
    restoreLibraryFilters();
  }
  assert.deepEqual({ ...state.filters, onlyUnlocked: state.onlyUnlocked }, fields);
  state.tab = 'hideout';
  restoreLibraryFilters();
  assert.equal(state.filters.hideoutStatus, 'blocked');
  state.data = { economy: {}, market: {} };
  for (const tab of ['items', 'ammo', 'craft', 'barter']) {
    state.tab = tab;
    restoreLibraryFilters();
  }
  for (const key of ['category', 'caliber', 'station', 'trader']) assert.equal(state.filters[key], '');
  assert.deepEqual(writes, []);
});

test('备料和隐藏远期任务继承旧开关，修改按资料库和角色各自模式保存', () => {
  const { state, restoreLibraryFilters, changeLibraryFilter, distant, writes } = fixture({}, {
    'sunmap.library.onlyFleaMaterials': '1', 'sunmap.collect.hideDistant': '1',
  });
  state.tab = 'craft';
  restoreLibraryFilters();
  assert.equal(state.recipeAccess, 'reachable');
  assert.deepEqual(writes, [], '读取旧偏好不主动改写配置');
  changeLibraryFilter('recipeAccess', 'all');
  assert.equal(state.recipeAccess, 'all');
  state.tab = 'barter';
  restoreLibraryFilters();
  assert.equal(state.recipeAccess, 'all');
  state.tab = 'collect';
  restoreLibraryFilters();
  assert.equal(distant(), true);
  changeLibraryFilter('hideDistant', false);
  assert.equal(distant(), false);
  assert.deepEqual(writes, [{ libraryFilters: { pve: { recipeAccess: 'all' } } },
    { libraryFilters: { pvps: { hideDistant: false } } }]);
  state.collection.mode = 'regular';
  restoreLibraryFilters();
  assert.equal(distant(), true);
});

test('各模式旧版可购筛选优先于全局开关，明确选择的三档备料条件优先于旧值', () => {
  const { state, restoreLibraryFilters, changeLibraryFilter, writes } = fixture({
    regular: { onlyFleaMaterials: false }, pve: { onlyFleaMaterials: true },
    pvps: { onlyFleaMaterials: true, recipeAccess: 'ready' },
  }, { 'sunmap.library.onlyFleaMaterials':'1' });
  state.tab = 'craft';
  for (const [mode,expected] of [['regular','all'], ['pve','reachable'], ['pvps','ready']]) {
    state.mode = mode;
    restoreLibraryFilters();
    assert.equal(state.recipeAccess, expected);
  }
  changeLibraryFilter('recipeAccess','reachable');
  assert.deepEqual(writes,[{libraryFilters:{pvps:{recipeAccess:'reachable'}}}]);
  state.mode = 'regular';
  restoreLibraryFilters();
  assert.equal(state.recipeAccess,'all');
});

test('复用同窗连续跳转按 ID 或唯一名称选中，重名、未命中清旧详情，返回时恢复原筛选', () => {
  const fixtureState = fixture({ pve: { category: 'food' }, pvps: { hideoutStatus: 'hide-max' } });
  const { state, detail, query, onGoto, restoreLibraryFilters, leaveLibraryJump, writes } = fixtureState;
  state.q = query.value = '原搜索';
  for (const [options, expected] of [[{ id: 'a' }, 'a'], [{ q: '盐水溶液' }, 'b'], [{ q: '同名' }, null],
    [{ q: '未知' }, null], [{ id: '无此物品' }, null], [{ id: 'b', q: '子弹' }, 'b']]) {
    onGoto({ tab: 'items', ...options });
    restoreLibraryFilters();
    assert.equal(state.sel.items, expected);
    assert.equal(state.filters.category, '');
    assert.equal(detail.innerHTML, '');
  }
  leaveLibraryJump();
  restoreLibraryFilters();
  assert.equal(state.filters.category, 'food');
  assert.equal(query.value, '原搜索');
  onGoto({ tab: 'ammo', id: 'a' });
  assert.equal(state.tab, 'ammo');
  assert.equal(state.sel.ammo, 'a');
  onGoto({ tab: 'hideout', hideoutModule: 'medstation' });
  restoreLibraryFilters();
  assert.equal(state.filters.hideoutStatus, '');
  leaveLibraryJump();
  restoreLibraryFilters();
  assert.equal(state.filters.hideoutStatus, 'hide-max');
  assert.deepEqual(writes, []);
});
