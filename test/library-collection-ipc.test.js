'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { mergePlayerStatusReview, recordFleaStanding, TRADER_IDS } = require('../renderer/common/player-state');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');

function fixture() {
  const messages = [], mapChanges = [], adjust = [], notify = [];
  const frame = { url: 'app://renderer/library.html' };
  const library = { mainFrame: frame, send: (...args) => messages.push(args) };
  const event = { sender: library, senderFrame: frame };
  const mapFrame = { url: 'app://renderer/map.html' };
  const map = { mainFrame: mapFrame, send: (...args) =>
    (args[0] === 'library:collection-changed' ? mapChanges : messages).push(args) };
  const mapEvent = { sender: map, senderFrame: mapFrame };
  const inventory = { version: 2, byMode: { pve: { a: { total: 3, fir: 1 } } } };
  const hideoutLevels = { pve: { security: 1 } };
  const quests = { byMode: { pve: { done: ['quest'] } } };
  const playerStatusByMode = { pve: { pmcLevel: 20, traders: { [TRADER_IDS.mechanic]: { level: 2, standing: 0.2 } } } };
  const saves = [];
  const settings = { quests, playerStatusByMode };
  const ctx = vm.createContext({ library, settings, ensureEconIndex() {}, econById: null, econTraders: {}, ocrPricePayload: null,
    stashLayouts: { get: () => null }, priceInsights: { prices: async () => ({}) },
    ...require('../src/stash-assets'), traderName: String, isCurrency: require('../src/stash-shot').isCurrency,
    ...require('../src/quest-profile'), ...require('../src/quest-planning'),
    needsStackQuantity: require('../src/stash-shot').needsStackQuantity, currentGameMode: () => 'pve',
    mainWin: { isDestroyed: () => false, webContents: map }, bigmapWin: null, focusMainWindow: () => true,
    mergePlayerStatusReview, recordFleaStanding, saveSettings: () => saves.push(settings.playerStatusByMode), broadcast() {},
    questInventoryStore: { read: () => inventory, adjust: request => { adjust.push(request); return request; } },
    hideoutLevelStore: { read: () => ({ byMode: hideoutLevels }) }, ensureNeedsIndex() {},
    reqDump: { modes: { pve: { a: [] } } }, recipeMode: mode => mode,
    ensureQuestTasks: () => [], inventoryDoneIds: () => new Set(['quest']), demandExcludedIds: () => new Set(['quest','ignored']),
    inventoryCompletedObjectives: () => new Set(), allTaskNeedRowsFor: () => ({ a: [] }),
    hideoutNeedIndex: new Map([['b', []]]), INVENTORY_MODES: ['pve', 'regular', 'pvps'],
    isMode: mode => ['pve', 'regular', 'pvps'].includes(mode),
    notifyInventoryChanged: change => notify.push(change) });
  const start = main.indexOf('let libraryWin = null;');
  const end = main.indexOf('function openLibrary(opts)', start);
  assert.ok(start !== -1 && end > start);
  vm.runInContext(main.slice(main.indexOf('function inventorySubmittedCounts('), main.indexOf('function inventoryRequest(')), ctx);
  vm.runInContext(main.slice(start, end) + '\nlibraryWin = { webContents: library, isDestroyed: () => false };', ctx);
  return { ctx, event, mapEvent, inventory, hideoutLevels, quests, messages, mapChanges, adjust, notify, saves, settings };
}

test('资料库只读快照使用当前模式的库存版本、OCR 等级与任务进度', async () => {
  const f = fixture(), snapshot = await f.ctx.libraryCollectionState(f.event);
  assert.equal(snapshot.mode, 'pve');
  assert.equal(snapshot.pmcLevel, 20);
  assert.equal(snapshot.inventory, f.inventory);
  assert.equal(snapshot.hideoutLevels, f.hideoutLevels);
  assert.equal(snapshot.quests, f.quests);
  assert.ok(Array.isArray(snapshot.taskNeeds.a));
  await assert.rejects(() => f.ctx.libraryCollectionState({ ...f.event, senderFrame: {} }), /Invalid library sender/);
});

test('资料库调数校验当前模式、任务/藏身处物品和参数，复用库存通知', () => {
  const f = fixture();
  for (const itemId of ['a', 'b']) {
    const changed = f.ctx.libraryCollectionAdjust(f.event, { mode: 'pve', itemId, delta: 1, basis: 'fir' });
    assert.equal(changed.itemId, itemId);
  }
  assert.equal(f.adjust.length, 2);
  assert.equal(f.notify.length, 2);
  for (const request of [{ mode: 'regular', itemId: 'a', delta: 1 }, { mode: 'pve', itemId: 'a', delta: 2 },
    { mode: 'pve', itemId: 'unknown', delta: 1 }]) {
    assert.throws(() => f.ctx.libraryCollectionAdjust(f.event, request));
  }
});

test('资料库快捷识图打开仓库、藏身处和所选模式的商人总览', () => {
  const f = fixture();
  for (const tab of ['stash', 'hideout']) assert.equal(f.ctx.openCollectionShot(f.event, tab), true);
  assert.equal(f.ctx.openCollectionShot(f.event, 'traders', 'pve'), true);
  assert.throws(() => f.ctx.openCollectionShot(f.event, 'traders', 'other'), /Invalid player progress mode/);
  assert.throws(() => f.ctx.openCollectionShot(f.event, 'task'), /Invalid collection screenshot tab/);
  f.ctx.notifyLibraryCollectionChanged();
  assert.deepEqual(f.mapChanges, [['library:collection-changed']]);
  assert.deepEqual(f.messages, [['library:collection-shot', 'stash'], ['library:collection-shot', 'hideout'],
    ['library:collection-shot', 'traders', 'pve'], ['library:collection-changed']]);
  assert.match(preload, /libraryCollectionState:.*library:collection-state/);
  assert.match(preload, /libraryCollectionAdjust:.*library:collection-adjust/);
});

test('商人总览只接收地图主框架，按模式合并勾选项并保留同一商人的空白字段', () => {
  const f = fixture(), { mechanic } = TRADER_IDS;
  let refreshes = 0;
  const prices = [];
  f.ctx.backpackHud = { refresh: (_, policy) => prices.push(policy) };
  f.ctx.backpackDisplaySettings = () => ({});
  f.ctx.ocrPricePayload = { mode: 'pve', itemId: 'a' };
  f.ctx.refreshOcrConversion = () => refreshes++;
  const original = f.settings.playerStatusByMode.pve;
  const rows = [{ traderId: mechanic, level: 3, standing: null }];
  assert.throws(() => f.ctx.applyTraderStatusScan(f.event, 'pve', rows), /Invalid trader status sender/);
  assert.throws(() => f.ctx.applyTraderStatusScan({ ...f.mapEvent, senderFrame: { url: f.mapEvent.senderFrame.url } }, 'pve', rows),
    /Invalid trader status sender/);
  assert.throws(() => f.ctx.applyTraderStatusScan(f.mapEvent, 'pve', [...rows, { traderId: mechanic, level: 2 }]), /冲突/);
  assert.equal(f.settings.playerStatusByMode.pve, original);
  assert.equal(refreshes, 0);
  assert.deepEqual(f.ctx.applyTraderStatusScan(f.mapEvent, 'pve', rows),
    { pmcLevel: 20, traders: { [mechanic]: { level: 3, standing: 0.2 } } });
  assert.deepEqual(Object.keys(f.saves[0]), ['pve']);
  assert.deepEqual(f.messages, [['library:collection-changed', 'pve']]);
  assert.deepEqual(f.mapChanges, [['library:collection-changed', 'pve']]);
  assert.equal(refreshes, 1);
  assert.equal(prices.length, 1);
  assert.equal(prices[0].playerStatusByMode.pve.traders[mechanic].level, 3);
  assert.equal(prices[0].traders, f.ctx.econTraders);
  f.ctx.applyTraderStatusScan(f.mapEvent, 'regular', rows);
  assert.equal(refreshes, 1);
  assert.match(preload, /applyTraderStatusScan:.*player-progress:apply-scan/);
});

test('资料库和地图编辑商人等级后只刷新同模式 F3', () => {
  const f = fixture(), { jaeger } = TRADER_IDS;
  const calls = [], updates = [];
  Object.assign(f.ctx, {
    backpackHud: { refresh: (_, policy) => updates.push(policy.playerStatusByMode) }, backpackDisplaySettings: () => ({}),
    normalizePlayerStatus: require('../renderer/common/player-state').normalizePlayerStatus,
    playerProgressContext: mode => f.settings.playerStatusByMode[mode],
    ocrPricePayload: { mode: 'pve', itemId: 'a' },
    refreshOcrConversion: () => calls.push(f.settings.playerStatusByMode.pve.traders[jaeger]?.level),
    ipcMain: { handle: (_, save) => { f.ctx.save = save; } },
  });
  vm.runInContext(main.slice(main.indexOf("function recipeProgressContext("),
    main.indexOf("ipcMain.handle('library:collection-state'")), f.ctx);
  const context = f.ctx.save(f.event, 'pve', { traders: { [jaeger]: { level: 2 } } });
  assert.equal(context.recipeStock.a.total, 3);
  assert.equal(f.ctx.recipeProgressContext('regular').recipeStock, null);
  f.ctx.appLog = () => {};
  f.ctx.questInventoryStore.read = () => { throw Error('unreadable'); };
  assert.equal(f.ctx.recipeProgressContext('pve').recipeStock, null);
  f.ctx.save(f.mapEvent, 'regular', { traders: { [jaeger]: { level: 3 } } });
  assert.deepEqual(calls, [2]);
  f.ctx.save(f.mapEvent, 'pve', { traders: {} });
  assert.deepEqual(calls, [2, undefined]);
  assert.deepEqual(updates.map(s => s.pve.traders[jaeger]?.level), [2, 2, undefined]);
  assert.equal(updates.at(-1).regular.traders[jaeger].level, 3);
});

test('制作收藏只通知当前模式的仓库，取消最后一条也刷新推荐', async () => {
  const { normalizeLibraryFilters, createLibraryFilterStore } = require('../renderer/common/library-filters');
  const { toggleFavorite } = require('../renderer/common/craft-favorites');
  const recipe = { id:'a', stationId:'b', mode:'regular', reward:[{item:'out'}], require:[{item:'in',count:1}] };
  const messages = [];
  const ctx = vm.createContext({ ...require('../src/stash-shot-needs'), settings:{}, currentGameMode:()=> 'pvps',
    stashWin:{isDestroyed:()=>false,webContents:{send:channel=>messages.push(channel)}},
    reqDump:{}, craftRecipes:[recipe], barterByReward:new Map(), hasSeasonBarters:false, econById:new Map(), ensureQuestTasks:()=>[{id:'q'}],
    demandExcludedIds:()=>new Set(), inventoryCompletedObjectives:()=>new Set(), inventorySubmittedCounts:()=>({}),
    hideoutNeedIndex:new Map([['other',[]]]), effectiveHideoutLevels:()=>({}) });
  vm.runInContext(main.slice(main.indexOf('function stashRecommendations('),main.indexOf('const stashResetEpochs')),ctx);
  const notify = main.match(/if \(Array\.isArray\(patch\?\.libraryFilters[^\n]+\{[^]*?\n    \}/)[0];
  const store = createLibraryFilterStore({}, patch => {
    ctx.patch = patch;
    ctx.settings.libraryFilters = normalizeLibraryFilters(ctx.settings.libraryFilters,patch.libraryFilters);
    vm.runInContext(notify,ctx);
  });
  const needs = mode => ctx.stashRecommendations(mode,{},{other:[]})('in');
  const favoriteCrafts = toggleFavorite([recipe],'regular',[],recipe);
  await store('regular').saveFilters({favoriteCrafts});
  await store('pvps').saveFilters({favoriteCraftsOnly:true});
  assert.deepEqual(messages,[]);
  assert.ok(needs('pvps').canSell);
  await store('pvps').saveFilters({favoriteCrafts});
  assert.ok(needs('pvps').craftMaterial);
  assert.deepEqual(messages,['library:collection-changed']);
  await store('pvps').saveFilters({favoriteCrafts:[]});
  assert.ok(needs('pvps').canSell);
  assert.ok(needs('regular').craftMaterial);
  assert.deepEqual(messages,['library:collection-changed','library:collection-changed']);
});

test('自定义保留仅允许仓库主框修改当前角色已有物品，保留其他模式', () => {
  const f = fixture();
  const frame = { url:'app://renderer/stash.html' };
  const event = { sender:{ mainFrame:frame, send() {} }, senderFrame:frame };
  f.ctx.stashSender = event.sender;
  vm.runInContext('stashWin = {webContents:stashSender,isDestroyed:()=>false}',f.ctx);
  f.settings.stashKeepByMode = { regular:['b'] };
  const request = { mode:'pve', itemId:'a', keep:true };
  for (const sender of [f.event, f.mapEvent, { ...event, senderFrame:{ ...frame } }]) {
    assert.throws(() => f.ctx.keepStashItem(sender,request),/Invalid stash sender/);
  }
  for (const patch of [{mode:'regular'}, {itemId:'unknown'}, {keep:1}]) {
    assert.throws(() => f.ctx.keepStashItem(event,{...request,...patch}),/库存已变化/);
  }
  assert.equal(f.saves.length,0);
  f.ctx.keepStashItem(event,request);
  assert.equal(f.saves.length,1);
  assert.deepEqual([...f.settings.stashKeepByMode.pve],['a']);
  f.ctx.keepStashItem(event,{...request,labels:[' 囤货 ', '日用','日用']});
  assert.deepEqual([...f.settings.stashKeepLabelsByMode.pve.a],['囤货','日用']);
  for (const labels of [1,{}, ['a,b'], ['x'.repeat(33)], [null], Array.from({length:13},(_,i)=>String(i))])
    assert.throws(()=>f.ctx.keepStashItem(event,{...request,labels}),/标签/);
  assert.deepEqual([...f.settings.stashKeepLabelsByMode.pve.a],['囤货','日用']);
  f.ctx.keepStashItem(event,{...request, keep:false});
  assert.equal(f.settings.stashKeepLabelsByMode.pve.a,undefined);
  assert.deepEqual([...f.settings.stashKeepByMode.pve],[]);
  assert.deepEqual(f.settings.stashKeepByMode.regular,['b']);
  assert.equal(f.inventory.byMode.pve.a.total,3);
});

test('获取渠道允许资料库主框按临时市场查单件，地图仍受本局模式限制', async () => {
  const { ctx, event, mapEvent, inventory } = fixture();
  const seen = [];
  inventory.byMode.regular = { a: { total: 7, fir: 1 } };
  Object.assign(ctx, {
    URL, ipcMain: { handle: (name, query) => { ctx.query = query; } },
    waitForEconIndex: async () => {}, econById: new Map(), hasSeasonBarters: false, barterByReward: new Map(),
    stashRecommendations() {}, carryCrafts: null, playerProgressContext: mode => ({ mode }),
    carrySupply({ ids, mode, stock, context }) { seen.push([ids, mode, stock.a.total, context.mode]); },
  });
  vm.runInContext(main.slice(main.indexOf('function inventoryRequest('), main.indexOf('function readQuestInventory(')) +
    main.slice(main.indexOf("ipcMain.handle('carry:supply'"), main.indexOf("ipcMain.handle('stash:totals'")), ctx);
  await ctx.query(event, 'regular', ['a']);
  await ctx.query(mapEvent, 'pve', ['a', 'b']);
  await ctx.query(event, 'regular', ['a', 'b']);
  await ctx.query(event, 'other', ['a']);
  await assert.rejects(ctx.query(mapEvent, 'regular', ['a']), /Inventory mode/);
  await assert.rejects(ctx.query({ ...event, senderFrame: { ...event.senderFrame } }, 'pve', ['a']), /library sender/);
  await assert.rejects(ctx.query({ ...event, sender: { ...event.sender } }, 'pve', ['a']), /inventory sender/);
  event.senderFrame.url = 'app://renderer/stash.html';
  await assert.rejects(ctx.query(event, 'pve', ['a']), /library sender/);
  assert.deepEqual(seen, [[['a'], 'regular', 7, 'regular'], [['a', 'b'], 'pve', 3, 'pve']]);
});

test('收集清单的资产统计复用仓库稳定价及单件余量，不携带仓库位置', async () => {
  const {ctx,event,inventory} = fixture();
  const ids = [];
  ctx.priceInsights.prices = async (mode, keys) => { ids.push(mode,...keys); return {a:40000}; };
  inventory.byMode.pve.a = {total:1,fir:0};
  ctx.stashLayouts.get = () => ({ views:[{slots:[{id:'a',x:1,y:0,count:1,condition:{current:1,max:8}}]}] });
  ctx.stashOffer = (_item,_mode,pricing) => ({unitPrice:pricing.stable.a});
  const snapshot = await ctx.libraryCollectionState(event);
  assert.deepEqual(ids,['pve','a']);
  assert.equal(snapshot.stashRows[0].subtotal,5000);
  assert.equal(Object.hasOwn(snapshot,'layout'),false);
  ctx.priceInsights.prices = async () => { ctx.currentGameMode=()=>'regular'; return {}; };
  await assert.rejects(ctx.libraryCollectionState(event),/切换/);
});
