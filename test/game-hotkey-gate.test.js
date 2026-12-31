'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createSystemHotkeyGate, hookKeyMap, eventShortcut } = require('../src/game-hotkey-gate');

function harness() {
  let focused = false, hits = 0;
  const registered = new Map();
  let bindings = [{ name: 'bigMapHotkey', accel: 'F7', action: () => hits++ }];
  const gate = createSystemHotkeyGate({
    appFocused: () => focused, list: () => bindings,
    register: (key, fn) => {
      if (registered.has(key)) return false;
      registered.set(key, fn);
      return true;
    },
    unregister: key => registered.delete(key),
  });
  return { gate, registered, hits: () => hits, focused: value => focused = value, bindings: value => bindings = value };
}

test('应用隐藏或其他程序前台时仍注册功能键和组合键，自身焦点交给 DOM', () => {
  const h = harness();
  h.gate.sync();
  assert.deepEqual([...h.registered.keys()], ['F7', 'Shift+F7']);
  h.registered.get('F7')(); assert.equal(h.hits(), 1);
  const stale = h.registered.get('Shift+F7');
  h.focused(true); stale(); assert.equal(h.hits(), 1);
  h.gate.sync(); assert.equal(h.registered.size, 0);
  h.focused(false); h.gate.sync();
  stale(); assert.equal(h.hits(), 1);
  h.registered.get('F7')(); assert.equal(h.hits(), 2);
  h.gate.stop(); h.gate.sync(); assert.equal(h.registered.size, 0);
});

test('显式 Shift+功能键优先，改绑及移除后正确释放，组合键无额外 Shift 变体', () => {
  const h = harness();
  let shifted = 0, bare = 0, combo = 0;
  const f7 = { name: 'bigMapHotkey', accel: 'F7', action: () => bare++ };
  const shiftF7 = { name: 'miniHotkey', accel: 'Shift+F7', action: () => shifted++ };
  const ctrlA = { name: 'ocrHotkey', accel: 'Control+A', action: () => combo++ };
  h.bindings([f7]); h.gate.sync();
  const stale = h.registered.get('Shift+F7');
  h.bindings([f7, shiftF7, ctrlA]); h.gate.sync();
  stale(); assert.equal(bare, 0);
  h.registered.get('F7')(); h.registered.get('Shift+F7')(); h.registered.get('Control+A')();
  assert.deepEqual([bare, shifted, combo], [1, 1, 1]);
  assert.equal(h.registered.has('Shift+Control+A'), false);
  h.bindings([f7]); h.gate.sync();
  h.registered.get('Shift+F7')(); assert.equal(bare, 2);
  assert.equal(h.registered.has('Control+A'), false);
});

test('关闭跳过排查后，Shift+F8 不得落回完成目标', () => {
  const h = harness();
  h.bindings([{ name: 'routeCompleteHotkey', accel: 'F8', action() {} },
    { name: 'routeInactiveHotkey', accel: 'F10', action() {} }]);
  h.gate.sync();
  assert.deepEqual([...h.registered.keys()], ['F8', 'F10']);
});

test('系统主键注册失败不单独占住 Shift 变体，释放后可重新注册', () => {
  let blocked = true;
  const registered = new Set();
  const reports = [];
  const gate = createSystemHotkeyGate({
    appFocused: () => false,
    list: () => [{ name: 'bigMapHotkey', accel: 'F7', action() {} }],
    register: key => {
      if (blocked && key === 'F7') return false;
      registered.add(key); return true;
    },
    unregister: key => registered.delete(key),
    report: (_name, key) => reports.push(key),
  });
  gate.sync(); gate.sync();
  assert.deepEqual([...registered], []);
  assert.deepEqual(reports, ['F7']);
  blocked = false; gate.releaseAll(); gate.sync();
  assert.deepEqual([...registered], ['F7', 'Shift+F7']);
});

test('主进程非拦截裸键仅在游戏前台或雷达真正可见时触发，自身焦点使用 DOM', async () => {
  const source = fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  const segment = source.slice(source.indexOf('const letterHotkeys = new Map()'),source.indexOf('// SunMap 键盘入口'));
  let foreground = false, focused = false, visible = false, minimized = false, alive = true, hits = 0;
  const commands = [];
  const ctx = vm.createContext({ state: {}, settings: {}, HOTKEY_SLOTS: {}, keyFromCode: require('../src/game-hotkey-gate').keyFromCode,
    guideHotkeys: require('../renderer/common/guide-hotkeys'), mainWin: { isDestroyed: () => false, webContents: { send: (...args) => commands.push(args) } },
    uiohook: { UiohookKey: { Minus: 12, Equal: 13, Backquote: 41 } }, hookKeyMap, eventShortcut,
    shortcutIdentity: require('../src/game-hotkey-gate').shortcutIdentity,
    BrowserWindow: { getFocusedWindow: () => focused ? {} : null },
    gameForegroundNow: async () => foreground, miniAlive: () => alive,
    miniWin: { isVisible: () => visible, isMinimized: () => minimized } });
  vm.runInContext(segment,ctx);
  const bind = (name, key) => ctx.registerLetterHotkey(name, key, () => hits++);
  bind('miniSizeDownHotkey', '-');
  await ctx.handleLetterHotkey({ keycode: 12 }); assert.equal(hits, 0);
  foreground = null; await ctx.handleLetterHotkey({ keycode: 12 }); assert.equal(hits, 0);
  foreground = true; focused = true; await ctx.handleLetterHotkey({ keycode: 12 }); assert.equal(hits, 0);
  focused = false; await ctx.handleLetterHotkey({ keycode: 12, shiftKey: true }); assert.equal(hits, 0);
  await ctx.handleLetterHotkey({ keycode: 12 }); assert.equal(hits, 1);
  foreground = false; visible = true;
  bind('miniSizeUpHotkey', '=');
  await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 1);
  foreground = null; await ctx.handleLetterHotkey({keycode:13}); assert.equal(hits, 1);
  ctx.state.miniGuide = {spawnKey:'spot'};
  await ctx.handleLetterHotkey({keycode:41}); assert.deepEqual(commands, []);
  ctx.state.miniGuide = null;
  ctx.settings.gameOnlyHotkeys = false;
  await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 2);
  bind('ocrHotkey', '='); ctx.clearLetterHotkey('miniSizeUpHotkey');
  minimized = true; await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 2);
  minimized = false; alive = false; await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 2);
  alive = true; visible = false; await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 2);
  visible = true; focused = true; await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 2);
  focused = false; foreground = null; await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 3);
  ctx.clearLetterHotkey('ocrHotkey'); await ctx.handleLetterHotkey({ keycode: 13 }); assert.equal(hits, 3);
  ctx.state.miniGuide = { spawnKey: 'spot' };
  for (const keycode of [12, 13, 41]) await ctx.handleLetterHotkey({ keycode });
  await ctx.handleLetterHotkey({ keycode: 13, shiftKey: true });
  assert.deepEqual(commands, ['guide-prev', 'guide-next', 'guide-inspect', 'guide-point'].map(cmd => ['route:command', cmd, 'spot']));
});

test('雷达仅在有多图且可见时请求系统翻图键，主键盘不重复，未占用的小键盘也可翻图', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const commands = [], registered = new Map();
  let foreground = true, visible = true;
  let now = 1000;
  const ctx = vm.createContext({
    ...require('../src/game-hotkey-gate'), settings: {}, HOTKEY_SLOTS: {}, Date: { now: () => now },
    state: { miniGuide: { count: 4, spawnKey: 'island', epoch: 1 } },
    uiohook: { UiohookKey: { Minus: 12, Equal: 13, NumpadSubtract: 74, NumpadAdd: 78 } },
    guideHotkeys: require('../renderer/common/guide-hotkeys'),
    mainWin: { isDestroyed: () => false, webContents: { send: (...args) => commands.push(args) } },
    BrowserWindow: { getFocusedWindow: () => null }, gameForegroundNow: async () => foreground,
    miniAlive: () => true, miniWin: { isVisible: () => visible, isMinimized: () => false },
  });
  vm.runInContext(source.slice(source.indexOf('const letterHotkeys = new Map()'), source.indexOf('// SunMap 键盘入口')) +
    source.slice(source.indexOf('function systemHotkeyBindings()'), source.indexOf('function getForegroundHotkeyGate()')), ctx);
  const gate = createSystemHotkeyGate({
    appFocused: () => false, list: ctx.systemHotkeyBindings, confirm: ctx.gameForegroundNow,
    register: (key, fn) => registered.set(key, fn), unregister: key => registered.delete(key),
  });
  gate.sync();
  assert.deepEqual([...registered.keys()], ['-', '=']);
  // 两种来源的先后都不固定。第一条命令完成后，另一条回调看到的已是新刷点。
  for (const [label, first, second, command] of [
    ['系统先到', registered.get('-'), () => ctx.handleLetterHotkey({ keycode:12 }), 'guide-prev'],
    ['监听先到', () => ctx.handleLetterHotkey({ keycode:13 }), registered.get('='), 'guide-next'],
  ]) {
    const before = commands.length;
    await first();
    assert.deepEqual(commands.slice(before), [['route:command',command,'island']], label);
    ctx.state.miniGuide = { ...ctx.state.miniGuide, spawnKey:'other-page' };
    now += 80;
    await second();
    assert.equal(commands.length, before + 1, label + '时重复翻页');
    ctx.state.miniGuide = { ...ctx.state.miniGuide, spawnKey:'island' };
    now += 200;
  }
  for (const keycode of [74, 78]) await ctx.handleLetterHotkey({ keycode });
  assert.deepEqual(commands, ['guide-prev', 'guide-next', 'guide-prev', 'guide-next']
    .map(command => ['route:command', command, 'island']));
  for (foreground of [false, null]) {
    await registered.get('-')();
    await ctx.handleLetterHotkey({ keycode: 78 });
  }
  foreground = true;
  ctx.HOTKEY_SLOTS.size = { now: 'numsub', action() {} };
  await ctx.handleLetterHotkey({ keycode: 74 });
  assert.equal(commands.length, 4);
  ctx.settings.gameScreenshotKey = 'Minus';
  ctx.HOTKEY_SLOTS.other = { now: '=', action() {} };
  gate.sync();
  assert.equal(registered.size, 0);
  let hits = 0;
  ctx.registerLetterHotkey('other', '=', () => hits++);
  await ctx.handleLetterHotkey({ keycode: 78 });
  assert.equal(hits, 0, '小键盘加号不能触发主键盘等号的自定义操作');
  await ctx.handleLetterHotkey({ keycode: 13 });
  assert.equal(hits, 1);
  ctx.settings.gameScreenshotKey = 'Shift+Equal';
  await ctx.handleLetterHotkey({ keycode: 13, shiftKey: true });
  assert.equal(commands.length, 4, '截图加号不能切换雷达刷点');
  ctx.clearLetterHotkey('other');
  delete ctx.settings.gameScreenshotKey;
  delete ctx.HOTKEY_SLOTS.other;
  visible = false; gate.sync(); assert.equal(registered.size, 0);
  visible = true; ctx.state.miniGuide.count = 1; gate.sync(); assert.equal(registered.size, 0);
  ctx.state.miniGuide.count = 4; ctx.settings.gameOnlyHotkeys = false;
  gate.sync(); assert.equal(registered.size, 0);
});

test('前台核对期间切出再切回，旧绑定回调不会执行', async () => {
  let finish, handler, count = 0;
  const gate = createSystemHotkeyGate({
    appFocused: () => false, confirm: () => new Promise(resolve => { finish = resolve; }),
    list: () => [{ name: 'next', accel: '=', action: () => count++ }],
    register: (_key, fn) => { handler = fn; return true; }, unregister() {},
  });
  gate.sync();
  const pending = handler();
  gate.releaseAll();
  gate.sync();
  finish(true);
  await pending;
  assert.equal(count, 0);
});

test('桌面 Esc 和 Tab 不关闭背包估值，明确关闭前台限制后兼容原操作', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const actions = [], keys = { Escape: 1, Tab: 15 };
  let foreground = false;
  const ctx = vm.createContext({
    settings: {}, gameForegroundNow: async () => foreground, inRaidNow: () => true,
    BrowserWindow: { getFocusedWindow: () => null },
    backpackDismissKey: require('../src/backpack-hud').backpackDismissKey,
    backpackHud: { revision: () => 1, close: () => actions.push('close'), clearGrid: () => actions.push('grid') },
  });
  vm.runInContext(source.slice(source.indexOf('async function handleBackpackKey('), source.indexOf('function bindInputHook()')), ctx);
  for (foreground of [false, null, true]) {
    await ctx.handleBackpackKey({ keycode: 1 }, keys);
    await ctx.handleBackpackKey({ keycode: 15, altKey: true }, keys);
  }
  assert.deepEqual(actions, ['close', 'grid']);
  foreground = false;
  ctx.settings.gameOnlyHotkeys = false;
  await ctx.handleBackpackKey({ keycode: 15 }, keys);
  assert.deepEqual(actions, ['close', 'grid', 'close']);
});

test('局内 Tab 在游戏、主图、大地图或估值窗收起，其他窗口及局外上交不受影响', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  let focused = null, inRaid = true, revision = 0, grids = 0, probes = 0;
  const hud = {}, keys = { Escape:1, Tab:15 };
  const ctx = vm.createContext({
    settings:{ gameOnlyHotkeys:true }, inRaidNow:()=>inRaid,
    BrowserWindow:{ getFocusedWindow:()=>focused }, mainWin:{}, bigmapWin:{},
    gameForegroundNow:async()=>{ probes++; return true; },
    backpackDismissKey:require('../src/backpack-hud').backpackDismissKey,
    backpackHud:{ revision:()=>revision, close:()=>revision++, clearGrid:()=>grids++, isHudWindow:w=>w===hud },
  });
  vm.runInContext(source.slice(source.indexOf('function dispatchLocalHotkey('),source.indexOf('function bindInputHook()')),ctx);
  const tab = (extra={}) => ctx.handleBackpackKey({ keycode:keys.Tab,...extra }, keys);
  for (focused of [null, ctx.mainWin, ctx.bigmapWin, hud, {}]) await tab();
  assert.deepEqual([revision, probes], [4,1]);
  focused = ctx.mainWin;
  const sender = { mainFrame:{url:'app://renderer/map.html'} };
  focused.webContents = sender;
  ctx.dispatchLocalHotkey({sender,senderFrame:{}},{code:'Tab'});
  assert.equal(revision,4);
  ctx.dispatchLocalHotkey({sender,senderFrame:sender.mainFrame},{code:'Tab'});
  assert.equal(revision,5,'没有常驻钩子时允许地图主框架处理 Tab');
  for (const key of ['altKey','ctrlKey','metaKey','shiftKey']) await tab({[key]:true});
  ctx.settings.backpackCloseOnTab = false;
  await tab();
  assert.deepEqual([revision,grids],[5,5]);
  ctx.settings.backpackCloseOnTab = true;
  inRaid = false;
  for (focused of [hud, ctx.mainWin, null]) await tab();
  assert.deepEqual([revision,grids],[5,5]);
  inRaid = true;
  let finish;
  ctx.gameForegroundNow = () => new Promise(resolve=>{finish=resolve;});
  const pending = tab();
  revision++;
  finish(true);
  await pending;
  assert.equal(revision,6,'等待前台探针时已收起的结果不重复处理');
});

test('输入框、选择框、可编辑节点、焦点元素及 shadow path 一律豁免', async () => {
  const { isEditableKeyEvent, wireLocalHotkeys } = await import('../renderer/common/keyboard-input.js');
  const doc={ activeElement:null,hasFocus:()=>true };
  for (const tagName of ['INPUT','TEXTAREA','SELECT']) assert.equal(isEditableKeyEvent({target:{tagName}},doc),true);
  assert.equal(isEditableKeyEvent({target:{isContentEditable:true}},doc),true);
  assert.equal(isEditableKeyEvent({target:{},composedPath:()=>[{tagName:'INPUT'}]},doc),true);
  doc.activeElement={tagName:'INPUT'}; assert.equal(isEditableKeyEvent({target:{}},doc),true); doc.activeElement=null;
  const sent=[]; let cb;
  wireLocalHotkeys({document:doc,addEventListener:(_name,fn)=>cb=fn}, value=>sent.push(value));
  for (const target of [{tagName:'INPUT'},{tagName:'TEXTAREA'},{tagName:'SELECT'},{isContentEditable:true}]) cb({isTrusted:true,code:'Minus',target});
  cb({isTrusted:true,code:'Equal',target:{},repeat:true});
  cb({isTrusted:true,code:'KeyA',target:{},isComposing:true});
  cb({isTrusted:true,code:'Equal',target:{},defaultPrevented:true});
  cb({isTrusted:true,code:'Minus',target:{}});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual(sent.map(v=>v.code),['Minus']);
  cb({isTrusted:true,code:'F7',target:{}});
  doc.activeElement={tagName:'INPUT'};
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual(sent.map(v=>v.code),['Minus']);
  doc.activeElement=null;
  cb({isTrusted:true,code:'F7',target:{}});
  cb({isTrusted:true,code:'KeyA',ctrlKey:true,target:{}});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual(sent.map(v=>v.code),['Minus','F7','KeyA']);
  cb({isTrusted:true,code:'Tab',target:{}});
  doc.activeElement = {tagName:'SELECT'};
  cb({isTrusted:true,code:'Tab',target:doc.activeElement});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.deepEqual(sent.map(v=>v.code),['Minus','F7','KeyA','Tab']);
});

test('录入器在 Escape、窗口失焦、输入框失焦及弹窗关闭时移除监听，修饰键单独等待', async () => {
  const { beginKeyCapture } = await import('../renderer/common/keyboard-input.js');
  function target() { const listeners=new Map(); return { listeners,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);},emit:(type,e={})=>listeners.get(type)?.(e) }; }
  const win=target(), dialog=target(), input=Object.assign(target(),{ownerDocument:{defaultView:win},closest:()=>dialog,focus(){},select(){},blur(){this.emit('blur');}});
  const button={textContent:'捕获'}, values=[];
  const start=()=>beginKeyCapture(input,button,{convert:e=>e.key,isModifier:e=>e.key==='Control',onCaptured:v=>values.push(v)});
  const event=key=>({key,preventDefault(){},stopImmediatePropagation(){}});
  start(); input.emit('keydown',event('Control')); assert.deepEqual(values,[]);
  input.emit('keydown',event('=')); assert.deepEqual(values,['=']); assert.equal(input.listeners.size,0);
  for (const [obj,type] of [[input,'blur'],[win,'blur'],[dialog,'close'],[dialog,'cancel']]) {
    start(); obj.emit(type); assert.equal(input.listeners.size,0); assert.equal(win.listeners.size,0); assert.equal(dialog.listeners.size,0);
  }
  start(); input.emit('keydown',event('Escape')); assert.equal(input.listeners.size,0); assert.deepEqual(values,['=']);
  assert.equal(button.textContent,'捕获');
  beginKeyCapture(input, button, {
    singleKey: true, convert: e => e.code, isModifier: () => false, onCaptured: v => values.push(v),
  });
  input.emit('keyup', { ...event('PrintScreen'), code: 'PrintScreen' });
  assert.deepEqual(values, ['=', 'PrintScreen']);
  assert.equal(input.listeners.size, 0);
});

test('禁用 F7 后释放所有变体，历史失败重试不再注册也不再记录失败', t => {
  const attempts = [], reports = [], released = [];
  let enabled = true;
  let blocked = true;
  let now = 100000;
  t.mock.method(Date, 'now', () => now);
  const gate = createSystemHotkeyGate({
    appFocused: () => false,
    list: () => enabled ? [{ name: 'bigMapHotkey', accel: 'F7', action() {} }] : [],
    register: key => { attempts.push(key); return !blocked; },
    unregister: key => released.push(key),
    report: (_name, key) => reports.push(key),
  });
  gate.sync();
  assert.deepStrictEqual(attempts, ['F7']);
  assert.deepStrictEqual(reports, ['F7']);
  enabled = false;
  gate.sync();
  now += 6000;
  gate.sync();
  assert.deepStrictEqual(attempts, ['F7']);
  assert.deepStrictEqual(reports, ['F7']);
  enabled = true;
  blocked = false;
  gate.sync();
  assert.deepStrictEqual(attempts, ['F7', 'F7', 'Shift+F7']);
  enabled = false;
  gate.sync();
  assert.deepStrictEqual(released, ['F7', 'Shift+F7']);
});
