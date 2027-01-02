const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createMiniAvoidance } = require('../src/mini-avoidance');
test('前台指针、失焦、未知状态和手动豁免', () => {
  const a = createMiniAvoidance();
  const mode = opts => a.mode({ enabled:true, foreground:true, locked:false, now:0, ...opts });
  assert.equal(mode(), 'hide');
  assert.equal(mode({style:'fade'}), 'fade');
  for (const opts of [{locked:true},{locked:null},{foreground:false},{dragging:true},{enabled:false}]) assert.equal(mode(opts), null);
  a.exempt(100);
  assert.equal(mode({now:5099}), null);
  assert.equal(mode({now:5100}), 'hide');
});
test('单击 5 秒，连按 8 秒，切出游戏清除按键计时', () => {
  const a = createMiniAvoidance();
  const mode = (now, foreground = true) => a.mode({ enabled:true, foreground, locked:true, now });
  a.press(0);
  assert.equal(mode(4999), 'hide');
  assert.equal(mode(5000), null);
  a.press(6000);
  a.press(6300);
  assert.equal(mode(14299), 'hide');
  assert.equal(mode(14300), null);
  a.press(15000);
  assert.equal(mode(15100,false), null);
  assert.equal(mode(15200), null);
});

test('自动托管的前台限制独立于指针避让，切回后重看指针且不沿用临时豁免', () => {
  for (const enabled of [true, false]) {
    for (const foreground of [false, null]) {
      const a = createMiniAvoidance();
      const mode = opts => a.mode({ managed:true, enabled, foreground:true, locked:false, style:'fade', now:100, ...opts });
      a.exempt(0);
      assert.equal(mode({ foreground, dragging:true }), 'background');
      assert.equal(mode({}), enabled ? 'fade' : null);
      assert.equal(mode({ locked:true }), null);
      assert.equal(mode({ managed:false, foreground }), null);
    }
  }
});

// 只加载雷达函数。模拟首次 show、关闭和重建，不启动 Electron 或窗口助手。
function radar() {
  const code = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const fn = name => {
    const from = code.indexOf('function ' + name + '(');
    assert.ok(from >= 0, name);
    return code.slice(from, code.indexOf('\n}\n', from) + 2);
  };
  const noop = () => {};
  class Window extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { invalidate:noop });
    isVisible() { return !!this.visible; }
    isDestroyed() { return !!this.closed; }
    isMinimized() { return false; }
    getBounds() { return {}; }
    setOpacity(n) { this.opacity = n; }
    setIgnoreMouseEvents(b) { this.ignore = b; }
    showInactive() { this.visible = true; this.emit('show'); }
    destroy() { this.closed = true; this.emit('closed'); }
  }
  const ctx = {
    path, __dirname, BrowserWindow:Window, VERIFY_QUIET:false, screen:{}, state:{},
    settings:{ miniAvoid:false, autoShowMap:true, miniOpacity:.65, miniAvoidStyle:'fade' },
    miniDrag:null, miniPan:null, miniUnlockTimer:null, miniUnlockOnBar:false, miniHidden:false,
    autoMiniOpened:false, miniWin:null, miniOpaqueMode:false, miniSize:()=>240,
    safeLoad:noop, shouldUseOpaqueWindows:()=>false, applyMiniWindowShape:noop,
    saveSettings:noop, appLog:noop, miniLog:noop, broadcastMiniStatus:noop, miniReassert:noop,
    stopMiniDrag:noop, stopMiniPan:noop, stopMiniUnlockWatch:noop, startMiniUnlockWatch:noop,
    setInterval:fn=>({ fn }), clearInterval:noop,
    gameForegroundNow:async()=>false, mouseLockedNow:assert.fail,
    require(id) {
      if (id === './src/mini-avoidance') return { createMiniAvoidance };
      if (id === './src/guide-preview') return { radarTarget:()=>({ pos:{ x:0, y:0 } }) };
      assert.equal(id, './src/radar-guide-window');
      return { attachRadarGuide:(win, opts)=>({ update() { win.guideMode = opts.read().avoiding; } }) };
    },
  };
  const polling = code.slice(code.indexOf('let miniIgnoreMouse ='), code.indexOf('// 解锁小条：位置'));
  vm.runInNewContext([polling, ...['miniAlive','miniVisibleForHotkeys','applyMiniClickThrough','createMiniWindow',
    'applyMiniVisible','openMiniForMatch','closeMiniAfterRaid','toggleMiniVisible'].map(fn)].join('\n'), ctx);
  return ctx;
}

test('后台匹配首帧即穿透，关闭指针避让也随游戏前台切换，攻略图同步收放', async () => {
  const r = radar();
  r.openMiniForMatch();
  const w = r.miniWin;
  const check = (opacity, ignore, guideMode) => assert.deepEqual([w.opacity,w.ignore,w.guideMode], [opacity,ignore,guideMode]);
  check(0, true, 'hide');
  w.emit('ready-to-show');
  await new Promise(setImmediate);
  r.exemptMiniAvoidance();
  check(0, true, 'hide');
  r.gameForegroundNow = async()=>true;
  await r.pollMiniAvoidance();
  check(.65, false, null);
  r.settings.miniAvoid = true;
  r.mouseLockedNow = async()=>false;
  await r.pollMiniAvoidance();
  check(.25, true, 'fade');
  r.gameForegroundNow = async()=>false;
  await r.pollMiniAvoidance();
  check(0, true, 'hide');
  r.gameForegroundNow = async()=>true;
  await r.pollMiniAvoidance();
  check(.25, true, 'fade');
  r.mouseLockedNow = async()=>true;
  await r.pollMiniAvoidance();
  check(.65, false, null);
  r.closeMiniAfterRaid();
  assert.ok(w.closed && !r.miniWin);
});

test('已开雷达接管后允许手动关闭，旧前台查询不能影响新窗口', async () => {
  const r = radar();
  assert.equal(r.toggleMiniVisible(), true);
  const w = r.miniWin;
  w.emit('ready-to-show');
  let resolve;
  r.gameForegroundNow = () => new Promise(done=>{ resolve = done; });
  r.openMiniForMatch();
  assert.equal(w.opacity, 0);
  assert.equal(r.toggleMiniVisible(), false);
  assert.ok(w.closed);
  r.gameForegroundNow = async()=>false;
  r.openMiniForMatch();
  const next = r.miniWin;
  next.emit('ready-to-show');
  resolve(true);
  await new Promise(setImmediate);
  assert.equal(next.opacity, 0);
  r.autoMiniOpened = false;
  r.syncMiniPolling();
  assert.equal(next.opacity, .65);
  assert.equal(next.ignore, false);
});
