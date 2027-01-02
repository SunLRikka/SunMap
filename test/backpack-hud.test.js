'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createBackpackHud, backpackHudBounds, savedBackpackHudBounds } = require('../src/backpack-hud');

const url = 'app://renderer/backpack-value-overlay.html';

function fixture() {
  const windows = [];
  const createWindow = () => {
    const win = new EventEmitter();
    win.webContents = new EventEmitter();
    win.webContents.mainFrame = { url };
    win.sent = [];
    win.webContents.send = (...args) => win.sent.push(args);
    win.setAlwaysOnTop = (...args) => { win.zOrder = args; };
    win.loadURL = async () => {};
    win.showInactive = () => { win.visible = true; };
    win.isDestroyed = () => !!win.destroyed;
    win.isVisible = () => !!win.visible;
    win.getBounds = () => ({ x: -560, y: 669, width: 544, height: 335 });
    win.destroy = () => { win.destroyed = true; win.emit('closed'); };
    windows.push(win);
    return win;
  };
  const hud = createBackpackHud({ createWindow, pageUrl: url, channel: 'bag', eligible: c => c?.revision === hud.revision() });
  const show = () => hud.show({ payload: { rows: [1] }, context: { revision: hud.revision() } });
  return { windows, hud, show };
}

test('HUD 在包含负坐标的显示器右下工作区且不溢出小屏', () => {
  assert.deepEqual(backpackHudBounds({ x: -1920, y: -20, width: 1920, height: 1040 }), {
    x: -560, y: 669, width: 544, height: 335,
  });
  assert.deepEqual(backpackHudBounds({ x: 0, y: 40, width: 500, height: 200 }), {
    x: 0, y: 40, width: 500, height: 200,
  });
});

test('HUD 恢复四项窗口坐标，并将拔掉副屏后的窗口约束到当前工作区', () => {
  const saved = { x: -1340, y: 30, width: 680, height: 420 };
  const secondary = { x: -1920, y: 0, width: 1920, height: 1040 };
  const primary = { x: 0, y: 20, width: 1280, height: 700 };
  assert.deepEqual(backpackHudBounds(secondary, savedBackpackHudBounds(saved)), saved);
  assert.deepEqual(backpackHudBounds(primary, savedBackpackHudBounds(saved)), { ...saved, x: 0 });
  assert.deepEqual(backpackHudBounds(primary, { x: 1200, y: 690, width: 3000, height: 200 }),
    { x: 0, y: 520, width: 1280, height: 200 });
  assert.equal(savedBackpackHudBounds({ width: 600, height: 350 }), null);
  assert.equal(savedBackpackHudBounds({ ...saved, x: Infinity }), null);
  assert.equal(savedBackpackHudBounds({ ...saved, height: -350 }), null);
  assert.deepEqual(backpackHudBounds(primary, savedBackpackHudBounds(null) ?? undefined),
    { x: 720, y: 369, width: 544, height: 335 });
});

test('HUD 始终非激活显示，失焦和无关 IPC 不收起，手动关闭只接受 HUD 主 frame', () => {
  const { windows, hud, show } = fixture();
  show();
  const [win] = windows;
  win.webContents.emit('did-finish-load');
  assert.deepEqual(win.zOrder, [true, 'screen-saver']);
  assert.deepEqual(win.sent, [['bag', { rows: [1] }]]);
  assert.equal(win.visible, true);
  win.emit('blur');
  hud.dismissFrom({ sender: win.webContents, senderFrame: { url } });
  assert.equal(win.isDestroyed(), false);
  hud.dismissFrom({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  assert.equal(win.isDestroyed(), true);
});

test('滚轮命中只接受已显示估值窗口内的屏幕坐标', () => {
  const { windows, hud, show } = fixture();
  const inside = { x: -560, y: 669 };
  show();
  assert.equal(hud.containsHudPoint(inside), false);
  windows[0].webContents.emit('did-finish-load');
  assert.equal(hud.containsHudPoint(inside), true);
  assert.equal(hud.containsHudPoint({ x: -16, y: 669 }), false);
  assert.equal(hud.containsHudPoint({ x: -560, y: 1004 }), false);
  hud.close();
  assert.equal(hud.containsHudPoint(inside), false);
});

test('在 HUD 加载前按 Esc 后旧分析与旧页面都无法重新弹出', () => {
  const { windows, hud, show } = fixture();
  show();
  const previous = hud.revision();
  hud.close();
  windows[0].webContents.emit('did-finish-load');
  assert.equal(windows[0].visible, undefined);
  hud.show({ payload: {}, context: { revision: previous } });
  assert.equal(windows.length, 1);
  show();
  windows[1].webContents.emit('did-finish-load');
  assert.equal(windows[1].visible, true);
});

test('Tab 可独立禁用且不拦截 Alt+Tab，Esc 始终收起', () => {
  const { backpackDismissKey } = require('../src/backpack-hud');
  const keys = { Escape: 1, Tab: 15 };
  assert.equal(backpackDismissKey(keys.Tab, keys, {}), true);
  assert.equal(backpackDismissKey(keys.Tab, keys, { backpackCloseOnTab: false }), false);
  assert.equal(backpackDismissKey(keys.Tab, keys, {}, true), false);
  assert.equal(backpackDismissKey(keys.Escape, keys, { backpackCloseOnTab: false }), true);
  assert.equal(backpackDismissKey(99, keys, {}), false);
});

test('格子层保留负坐标副屏、窗口客户区和超宽截图裁切偏移，拒绝跨屏与过时尺寸', () => {
  const { backpackGridLayout } = require('../src/backpack-hud');
  const bounds = { x: -1280, y: 8, width: 1280, height: 720 };
  const display = { bounds, scaleFactor: 1.5 };
  const origin = { x: -1920, y: 12 };
  const client = { ...origin, width: 1920, height: 1080 };
  assert.deepEqual(backpackGridLayout(client, client, display, origin), {
    bounds, offset: { x: 0, y: 0 }, client: { x: 0, y: 0, width: 1920, height: 1080 },
  });
  const wide = { x: -1813, y: 73, width: 1600, height: 720 };
  assert.deepEqual(backpackGridLayout(wide, wide, display, origin).offset, { x: 267, y: 61 });
  assert.equal(backpackGridLayout(wide, client, display, origin), null);
  assert.equal(backpackGridLayout({ ...wide, x: -1100 }, wide, display, origin), null);
  assert.deepEqual(backpackHudBounds(bounds, { width: 600, height: 400 }), {
    x: -616, y: 312, width: 600, height: 400,
  });
});

function gridFixture(isGameForeground, peerHints) {
  const windows = [];
  const create = kind => () => {
    const win = new EventEmitter();
    win.webContents = new EventEmitter();
    win.sent = [];
    win.webContents.send = (_, payload) => win.sent.push(payload.phase);
    win.setAlwaysOnTop = () => {};
    win.setIgnoreMouseEvents = ignored => { win.ignored = ignored; };
    win.showInactive = () => { win.visible = true; };
    win.isVisible = () => !!win.visible;
    win.loadURL = async () => {};
    win.isDestroyed = () => !!win.destroyed;
    win.destroy = () => { win.destroyed = true; win.emit('closed'); };
    windows.push({ kind, win });
    return win;
  };
  const hud = createBackpackHud({ createWindow: create('hud'), createGridWindow: create('grid'), peerHints,
    eligible: () => true, pageUrl: url, gridUrl: 'app://renderer/backpack-value-grid.html', channel: 'bag', isGameForeground });
  return { windows, hud };
}

test('在线需求变化只更新本次估值的提示。穿透层不含昵称，忽略物品和待核对项不标，滚动后不恢复旧格子', () => {
  let active = true;
  const {windows,hud} = gridFixture(null, ids => {
    assert.deepEqual([...ids],['med']);
    return active ? new Map([['med',['同伴 · 还缺 ×1']]]) : new Map();
  });
  const display = {backpackShowPeerNeeds:true,backpackGridEnabled:false,backpackIgnored:['skip']};
  const rows = [{itemId:'med',advice:'low',totalPrice:40},{itemId:'skip'},{itemId:'unknown',needsReview:true}];
  hud.show({context:{},payload:{status:'inventory',display,rows}});
  for (const {win} of windows) {
    win.webContents.send = (_,data) => win.sent.push(data.rows[0]);
    win.webContents.emit('did-finish-load');
  }
  const view = windows.find(w=>w.kind==='hud').win, grid = windows.find(w=>w.kind==='grid').win;
  assert.equal(grid.ignored,true);
  assert.equal(grid.sent.at(-1).peerNeeds,true);
  assert.deepEqual(view.sent.at(-1),{...rows[0],peerNeeds:['同伴 · 还缺 ×1']});
  assert.equal(rows[0].peerNeeds,undefined);
  active = false;
  hud.refreshPeerHints();
  assert.equal(grid.destroyed,true);
  assert.deepEqual(view.sent.at(-1),rows[0]);
  hud.clearGrid();
  active = true;
  hud.refreshPeerHints();
  assert.equal(windows.length,2);
  hud.refresh({...display,backpackShowPeerNeeds:false});
  assert.deepEqual(view.sent.at(-1),rows[0]);
  hud.close();
});

function activeBag(display = {}) {
  const { windows, hud } = gridFixture();
  const origin = { isInRaid:true, mode:'pve', map:'woods', session:'raid', directory:'screens', startedAt:10,
    fileCreatedAt:100, gridRevision:0, hudRevision:0, shotRevision:1 };
  const context = { ...origin, isAutoScreenshot:true, hasPosition:true, fileCreatedAt:200 };
  const gridLayout = {bounds:{x:0,y:0,width:1920,height:1080}};
  const payload = {status:'inventory', phase:'final',gridLayout, display:{backpackGridEnabled:true,...display},
    rows:[{itemId:'cigarette', advice:'low',totalPrice:1000},{itemId:'med', advice:'value',totalPrice:40000}]};
  const open = (changes={}) => hud.show({context:origin,payload:{...payload,...changes}});
  function ready() {
    for (const {win} of windows) {
      win.webContents.send = (_, data) => win.sent.push(data.rows?.map(r=>r.itemId));
      win.webContents.emit('did-finish-load');
    }
  }
  const next = {context,payload:{...payload,rows:payload.rows.slice(1)}};
  return {windows,hud,open,ready,next,origin};
}

test('背包打开时自动帧既不改动已有行也不弹出新窗口，手动重拍仍能更新', () => {
  for (const display of [{},{backpackHudEnabled:false},{backpackGridEnabled:false}]) {
    const {windows,hud,open,ready,next,origin} = activeBag(display);
    hud.show(next);
    assert.equal(windows.length,0);
    open(); ready();
    const count = windows.length;
    hud.show(next);
    hud.show({...next,context:{...next.context,healthOnly:true},payload:{
      status:'health',alerts:[{art:'thirsty'}],display:{mascotHealth:true}}});
    assert.equal(windows.length,count);
    for (const {win} of windows) {
      assert.deepEqual(win.sent,[['cigarette','med']]);
      assert.ok(!win.destroyed);
    }
    hud.show({...next,context:{...origin,fileCreatedAt:300}});
    assert.deepEqual(windows.find(({win})=>!win.destroyed && win.sent.length)?.win.sent.at(-1) ?? [],display.backpackHudEnabled===false ? [] : ['med']);
    hud.close();
  }
});

test('Tab 或滚动清屏后延迟自动帧不能重建旧格子', () => {
  const {windows,hud,open,ready,next} = activeBag();
  open(); ready();
  hud.clearGrid();
  hud.show(next);
  assert.equal(windows.length,2);
  assert.ok(windows[0].win.destroyed);
  hud.close({pressedAt:150});
  hud.show(next);
  assert.ok(windows.every(({win})=>win.destroyed));
  assert.equal(windows.length,2);
});

test('列表隐藏低价时格内仍显示丢弃建议，同时遵守手动忽略和吃喝保护', () => {
  const { windows, hud } = gridFixture();
  const display = { backpackGridEnabled:true, backpackFilters:{low:false}, backpackIgnored:['a'] };
  const rows = ['a','b','c'].map(itemId=>({ itemId, advice:'low', food:itemId==='b' }));
  hud.show({ context:{}, payload:{status:'inventory', rows, display} });
  assert.equal(windows.length,2);
  for (const {kind,win} of windows) {
    win.webContents.send = (_, data)=>win.sent.push(data.rows.map(r=>r.itemId));
    win.webContents.emit('did-finish-load');
    assert.deepEqual(win.sent, [kind==='grid' ? ['c'] : []]);
  }
  hud.close();
});

test('两种显示独立启用，格子层穿透，首屏加载较慢时仍按顺序交付两个阶段', () => {
  const { windows, hud } = gridFixture();
  const context = { gridRevision: hud.gridRevision() };
  const display = { backpackHudEnabled: false, backpackGridEnabled: true };
  hud.show({ context, payload: { phase: 'provisional', display } });
  hud.show({ context, payload: { phase: 'final', display } });
  assert.deepEqual(windows.map(entry => entry.kind), ['grid']);
  const grid = windows[0].win;
  assert.equal(grid.ignored, true);
  grid.webContents.emit('did-finish-load');
  assert.deepEqual(grid.sent, ['provisional', 'final']);
  hud.refresh({ backpackHudEnabled: true, backpackGridEnabled: false });
  assert.equal(grid.destroyed, true);
  assert.deepEqual(windows.map(entry => entry.kind), ['grid', 'hud']);
  hud.refresh({ backpackHudEnabled: true, backpackGridEnabled: true });
  hud.close();
  assert.equal(windows.every(({ win }) => win.destroyed), true);
});

test('Tab 同时收起列表和格内标记，迟到的终帧和关窗后才发现的旧截图不能回弹', () => {
  const { windows,hud } = gridFixture();
  const pressedAt = Date.now();
  const show = (fileCreatedAt, phase) => hud.show({
    context:{ fileCreatedAt, gridRevision:hud.gridRevision() },
    payload:{ status:'inventory', display:{backpackGridEnabled:true}, phase },
  });
  show(pressedAt - 2, 'provisional');
  const [grid,list] = windows.map(({win})=>win);
  assert.equal(hud.isHudWindow(list), true);
  assert.equal(hud.isHudWindow(grid), false);
  hud.close({pressedAt});
  for (const win of [grid,list]) {
    assert.equal(win.destroyed,true);
    win.webContents.emit('did-finish-load');
    assert.deepEqual(win.sent,[]);
  }
  assert.equal(hud.isHudWindow(list), false);
  show(pressedAt - 2,'final');
  show(pressedAt - 1,'provisional');
  hud.refresh({backpackGridEnabled:true});
  assert.equal(windows.length,2);
  show(Date.now()+1,'final');
  assert.equal(windows.length,4);
  hud.close({pressedAt});
  assert.ok(windows.slice(2).every(({win})=>!win.destroyed),'旧按键的探针不能关掉新截图');
  hud.close();
});

test('滚动只清除格子，旧图的 OCR 和延迟发现的文件都不能重绘，新截图可恢复', () => {
  const { windows, hud } = gridFixture();
  const display = { backpackHudEnabled: true, backpackGridEnabled: true };
  const previous = { gridRevision: hud.gridRevision() };
  const show = (context, phase) => hud.show({ context, payload: { display, phase } });
  show(previous, 'provisional');
  const [grid, hudWindow] = windows.map(({ win }) => win);
  hudWindow.webContents.emit('did-finish-load');

  hud.clearGrid();
  assert.equal(grid.destroyed, true);
  grid.webContents.emit('did-finish-load');
  assert.deepEqual(grid.sent, []);
  assert.equal(hudWindow.destroyed, undefined);
  show(previous, 'final');
  hud.refresh(display);
  assert.deepEqual(hudWindow.sent.slice(0, 2), ['provisional', 'final']);
  assert.equal(windows.length, 2);

  show({ gridRevision: hud.gridRevision(), fileCreatedAt: 0 }, 'final');
  assert.equal(windows.length, 2);
  show({ gridRevision: hud.gridRevision(), fileCreatedAt: Date.now() }, 'final');
  const replacement = windows[2].win;
  replacement.webContents.emit('did-finish-load');
  assert.deepEqual(replacement.sent, ['final']);
  assert.equal(hudWindow.destroyed, undefined);
  hud.close();
});

test('前台切换后清除已显示的格子，迟到的前台检查不能关闭后续截图的格子', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reads = [];
  const { windows, hud } = gridFixture(() => new Promise(resolve => reads.push(resolve)));
  const display = { backpackGridEnabled: true };
  const show = () => hud.show({ context: { gridRevision: hud.gridRevision() }, payload: { display, phase: 'final' } });
  show();
  const [firstGrid, hudWindow] = windows.map(({ win }) => win);
  firstGrid.webContents.emit('did-finish-load');
  reads.shift()(true);
  await Promise.resolve();
  assert.deepEqual(firstGrid.sent, ['final']);

  t.mock.timers.tick(100);
  reads.shift()(false);
  await Promise.resolve();
  assert.equal(firstGrid.destroyed, true);
  assert.equal(hudWindow.destroyed, undefined);

  show();
  const oldGrid = windows[2].win;
  oldGrid.webContents.emit('did-finish-load');
  hud.clearGrid();
  show();
  const newGrid = windows[3].win;
  newGrid.webContents.emit('did-finish-load');
  reads.shift()(false);
  reads.shift()(true);
  await Promise.resolve();
  assert.equal(newGrid.destroyed, undefined);
  assert.deepEqual(newGrid.sent, ['final']);
  hud.close();
});

test('切换保护策略后已有估值行直接重算，刷新保留附加报价且不传输原始物品', () => {
  const { hud, windows } = fixture();
  const item = { id: 'x', nameEn:'Euros', p:{pve:{ last:50 }} };
  const valuation = { occurrences:[{ item, box:{cols:1,rows:1}, count:1 }], mode:'pve', policy:{backpackProtectMoney:true},
    needsById:new Map([['x', {rows:[]}]]) };
  hud.show({ payload:{ rows:[{itemId:'x', advice:'keep', purchaseQuotes:[20]}], display:valuation.policy },
    context:{ revision:hud.revision() }, valuation });
  windows[0].webContents.emit('did-finish-load');
  hud.refresh({backpackProtectMoney:false});
  const sent = windows[0].sent.at(-1)[1];
  assert.equal(sent.rows[0].advice,'low');
  assert.deepEqual(sent.rows[0].purchaseQuotes,[20]);
  assert.ok(!('valuation' in sent));
  hud.refresh({backpackProtectMoney:true});
  assert.equal(windows[0].sent.at(-1)[1].rows[0].advice,'keep');
});

test('低价需求标记随阈值和开关即时重算，保留原来的缺口与购买报价', () => {
  const { hud, windows } = fixture();
  const item = {id:'x',p:{pve:{last:5000}}};
  const needs = {rows:[{kind:'task',count:2,text:'交付工具',fir:false}],inventory:{remaining:1,firRemaining:0}};
  const valuation = {occurrences:[{item,box:{cols:1,rows:1},count:1,fir:'absent'}],mode:'pve',
    policy:{backpackWarnLowNeeds:false},needsById:new Map([['x',needs]])};
  hud.show({payload:{rows:[{itemId:'x',advice:'keep',purchaseQuotes:[25]}],display:valuation.policy},
    context:{revision:hud.revision()},valuation});
  windows[0].webContents.emit('did-finish-load');
  for (const [enabled, threshold, expected] of [[true,5001,true],[true,5000,false],[true,0,false],[false,9000,false]]) {
    hud.refresh({backpackWarnLowNeeds:enabled,backpackValueThreshold:threshold});
    const row = windows[0].sent.at(-1)[1].rows[0];
    assert.equal(!!row.lowNeed,expected);
    assert.equal(row.advice,'keep');
    assert.deepEqual(row.requirements,needs.rows);
    assert.deepEqual(row.purchaseQuotes,[25]);
  }
  hud.close();
});

function priceFixture() {
  const { hud, windows } = fixture();
  const { valueBackpackRows } = require('../src/backpack-value');
  const policy = { backpackValueThreshold: 10000 };
  const item = { id: 'x', p: { pve: { base: 12500, last: 30000, avg: 20000, low24: 9000, offers: 2, sell: [{ t: 'trader', p: 5000 }] },
    regular: { base: 12500, last: 70000, offers: 1, sell: [{ t: 'trader', p: 5000 }] } } };
  function publish(pricing, mode = 'pve') {
    const valuation = { occurrences: [{ item, box: { cols: 1, rows: 1 }, count: 2 }],
      mode, pricing, policy, needsById: new Map([['x', { rows: [] }]]) };
    const payload = valueBackpackRows({ ...valuation, getNeeds: id => valuation.needsById.get(id) });
    payload.rows[0].purchaseQuotes = [15];
    payload.rows[0].conversionHint = '提示';
    hud.show({ payload: { ...payload, display: policy }, context: { revision: hud.revision() }, valuation });
    if (!windows[0].visible) windows[0].webContents.emit('did-finish-load');
  }
  return { hud, publish, policy, latest: () => windows[0].sent.at(-1)[1] };
}

test('背包切换估价策略保留本次截图所属模式的商人等级和分档回收率', () => {
  const { hud, publish, latest, policy } = priceFixture();
  publish({ strategy: 'latest', status: { traders: { trader: { level: 3 } } },
    traders: { trader: { payRates: { regular: [40, 50, 60], pve: [40, 44, 48] } } } });
  hud.refresh(policy, { strategy: 'trader' });
  assert.equal(latest().rows[0].unitPrice, 6000);
  assert.equal(latest().totals.knownValue, 12000);
  assert.ok(!('pricing' in latest()) && !('traders' in latest().display));
});

test('已打开背包和识别中截图按各自模式更新商人等级与分档回收率，重置后撤销加成', () => {
  const { hud, publish, latest, policy } = priceFixture();
  const status = level => ({ traders: { trader: { level } } });
  const traders = { trader: { payRates: { regular: [40, 50, 60], pve: [40, 44, 48] } } };
  const before = { strategy: 'trader', status: status(1), traders };
  const current = { strategy: 'trader', traders, playerStatusByMode: { pve: status(3), regular: status(2) } };
  publish(before);
  assert.equal(latest().rows[0].unitPrice, 5000);
  hud.refresh(policy, current);
  assert.equal(latest().rows[0].unitPrice, 6000);
  assert.equal(latest().totals.knownValue, 12000);
  hud.refresh(policy, { ...current, playerStatusByMode: { ...current.playerStatusByMode, regular: status(3) } });
  assert.equal(latest().rows[0].unitPrice, 6000);
  publish(before, 'regular');
  assert.equal(latest().rows[0].unitPrice, 7500);
  publish(before);
  assert.equal(latest().rows[0].unitPrice, 6000);
  hud.refresh(policy, { ...current, traders: { trader: { payRates: { pve: [40, 46, 50] } } } });
  assert.equal(latest().rows[0].unitPrice, 6250);
  hud.refresh(policy, { ...current, playerStatusByMode: { pve: null, regular: status(3) } });
  assert.equal(latest().rows[0].unitPrice, 5000);
  assert.doesNotMatch(JSON.stringify(latest()), /playerStatusByMode|payRates|"traders"/);
});

test('商人等级变动会使旧稳定估值失效，其他模式变更保留当前报价，迟到的旧等级询价丢弃', async () => {
  const { hud, publish, latest, policy } = priceFixture();
  const status = level => ({ traders: { trader: { level } } });
  const traders = { trader: { payRates: { pve: [40, 44, 48] } } };
  const pve = status(1);
  publish({ strategy: 'stable', status:pve, traders, stable: { x: 49000 } });
  const seen = [];
  const refresh = (profile, quote) => hud.refresh(policy, { strategy: 'stable', traders,
    playerStatusByMode: { pve:profile, regular:status(3) },
    estimatePrices: (mode, ids) => { seen.push([mode,ids]); return quote; } });
  await refresh(pve, {x: 100000});
  assert.deepEqual(seen, []);
  assert.equal(latest().rows[0].unitPrice, 49000);
  let reply;
  const prior = refresh(status(2), new Promise(resolve => { reply = resolve; }));
  assert.equal(latest().rows[0].unitPrice, 30000);
  await refresh(status(3), {x: 36000});
  reply({x: 42000});
  await prior;
  assert.deepEqual(seen, [['pve',['x']], ['pve',['x']]]);
  assert.equal(latest().rows[0].unitPrice, 36000);
  assert.equal(latest().totals.knownValue, 72000);
});

test('背包只在自身模式的统一涨幅变化时重取稳定估值，恢复零涨幅同样作废', async () => {
  const {hud,publish,latest,policy} = priceFixture();
  publish({strategy:'stable',stable:{x:49000}});
  const seen=[];
  const refresh = (regular,pve) => hud.refresh(policy,{strategy:'stable',stablePremiumByMode:{regular,pve},
    estimatePrices:(mode,ids)=>{seen.push([mode,ids]);return {x:49000*(1+pve/100)};}});
  await refresh(10,0);
  assert.equal(seen.length,0);
  await refresh(10,20);
  assert.equal(latest().rows[0].unitPrice,58800);
  await refresh(15,20);
  assert.equal(seen.length,1);
  await refresh(15,0);
  assert.equal(latest().rows[0].unitPrice,49000);
  assert.deepEqual(seen,[['pve',['x']],['pve',['x']]]);
});

test('已显示的估值切换单价依据和手动方案后重算总价，保留附加提示，不转发手动价格表', () => {
  const { hud, publish, latest, policy } = priceFixture();
  publish({ strategy: 'stable', stable: { x: 49000 } });
  assert.equal(latest().rows[0].unitPrice, 49000);
  const manual = { regular: { x: 99999 }, pve: { x: 12345 } };
  for (const [strategy, expected] of Object.entries({ latest: 30000, average: 20000, lower: 20000, low24: 9000, trader: 5000 })) {
    hud.refresh(policy, { strategy, manual, preferManual: false });
    const { rows, totals } = latest();
    assert.equal(rows[0].unitPrice, expected);
    assert.equal(totals.knownValue, expected * 2);
    assert.deepEqual(rows[0].purchaseQuotes, [15]);
    assert.equal(rows[0].conversionHint, '提示');
  }
  hud.refresh(policy, { strategy: 'latest', manual, preferManual: true });
  assert.equal(latest().rows[0].priceSource, 'manual');
  assert.equal(latest().rows[0].unitPrice, 12345);
  hud.refresh(policy, { strategy: 'latest', manual: { pve: { x: 22222 } }, preferManual: true });
  assert.equal(latest().rows[0].unitPrice, 22222);
  assert.ok(!('pricing' in latest()) && !('manual' in latest().display));
});

test('切回稳定价补取当前模式报价，期间的阈值调整仍生效，询价失败保留同模式报价', async () => {
  const { hud, publish, latest, policy } = priceFixture();
  publish({ strategy: 'latest' });
  let reply, request;
  const pending = hud.refresh(policy, { strategy: 'stable', estimatePrices: (mode, ids) => {
    request = [mode, ids];
    return new Promise(resolve => { reply = resolve; });
  } });
  assert.deepEqual(request, ['pve', ['x']]);
  assert.equal(latest().rows[0].unitPrice, 30000);
  hud.refresh({ backpackValueThreshold: 100000 });
  reply({ x: 49000 });
  await pending;
  assert.equal(latest().rows[0].priceSource, 'stable');
  assert.equal(latest().totals.knownValue, 98000);
  assert.equal(latest().rows[0].advice, 'low');
  hud.refresh(policy, { strategy: 'trader' });
  await hud.refresh(policy, { strategy: 'stable', estimatePrices: async () => { throw Error('worker stopped'); } });
  assert.equal(latest().rows[0].unitPrice, 30000);
});

test('识别期间的改价优先于截图旧值，迟到的稳定估值不能覆盖新策略、新截图或已关闭浮窗', async () => {
  const { hud, publish, latest, policy } = priceFixture();
  hud.refresh(policy, { strategy: 'trader' });
  publish({ strategy: 'stable', stable: { x: 49000 } });
  assert.equal(latest().rows[0].unitPrice, 5000);
  for (const change of ['strategy', 'shot', 'close']) {
    hud.refresh(policy, { strategy: 'latest' });
    let reply;
    const pending = hud.refresh(policy, { strategy: 'stable', estimatePrices: () => new Promise(resolve => { reply = resolve; }) });
    if (change === 'strategy') hud.refresh(policy, { strategy: 'average' });
    if (change === 'shot') publish({ strategy: 'stable', stable: { x: 13000 } });
    if (change === 'close') hud.close();
    const before = latest();
    reply({ x: 49000 });
    await pending;
    assert.equal(latest(), before);
    assert.equal(latest().rows[0].unitPrice, { strategy: 20000, shot: 13000, close: 30000 }[change]);
  }
});

test('关闭普通格子和列表时仍能单独显示步行负重陪伴，冷却与筛选生效', () => {
  const { windows, hud } = gridFixture();
  const display = { backpackHudEnabled:false, backpackGridEnabled:false, mascotHealth:true,
    mascotHealthCooldownMinutes:5, mascotHealthStatuses:{'page-burden':false} };
  const run = kg => hud.show({context:{},payload:{status:'inventory', phase:'final', load:{kg,maxKg:83},
    imageSize:{width:1920,height:1080}, rows:[], display}});
  run(49.4);
  display.mascotHealthStatuses['page-burden']=true;
  run(33);
  assert.equal(windows.length,0);
  run(49.4);
  assert.deepEqual(windows.map(w=>w.kind),['grid']);
  const { win } = windows[0];
  let data;
  win.webContents.send = (_, value)=>{data=value;};
  win.webContents.emit('did-finish-load');
  assert.match(data.loadAlert.label,/可能不回耐力.*0\.9/);
  assert.equal(data.loadAnchor.y,882);
  run(49.5);
  assert.equal(windows.length,1);
  assert.equal(win.destroyed,true);
  hud.close();
});
