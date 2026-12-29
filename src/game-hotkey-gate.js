'use strict';

const { normalizeAccelerator } = require('./hotkey');
const aliases = {
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
  // Num Lock 关闭时 uiohook 使用另一组扫描码，仍按物理键匹配。
  NumpadInsert: 'num0', NumpadEnd: 'num1', NumpadArrowDown: 'num2', NumpadPageDown: 'num3',
  NumpadArrowLeft: 'num4', NumpadArrowRight: 'num6', NumpadHome: 'num7', NumpadArrowUp: 'num8',
  NumpadPageUp: 'num9', NumpadDelete: 'numdec',
  Space: 'Space', Tab: 'Tab', Enter: 'Return', NumpadEnter: 'numenter', Escape: 'Escape',
  Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  PrintScreen: 'PrintScreen', CapsLock: 'Capslock', NumLock: 'Numlock', ScrollLock: 'Scrolllock',
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[',
  BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=',
};

function keyFromCode(code) {
  const match = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(code);
  if (match) return match[1] || match[2] || `num${match[3]}`;
  if (/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4]))$/.test(code)) return code;
  return aliases[code] || '';
}

function shortcutIdentity(accel) {
  const normalized = normalizeAccelerator(accel);
  if (!normalized) return '';
  const parts = normalized.split('+');
  const key = parts.pop();
  const mods = parts.map(mod => ({ CommandOrControl: 'Control', Command: 'Super' })[mod] || mod);
  return [...new Set(mods)].sort().concat(key).join('+');
}

function eventShortcut(key, event) {
  if (!key) return '';
  const mods = [];
  if (event.ctrlKey) mods.push('Control');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  if (event.metaKey) mods.push('Super');
  return shortcutIdentity([...mods, key].join('+'));
}

function hookKeyMap(keys) {
  const map = new Map();
  for (const [code, value] of Object.entries(keys || {})) {
    const key = keyFromCode(code);
    if (key && typeof value === 'number') map.set(value, key);
  }
  return map;
}

function useSystemHotkey(_name, accel) {
  const identity = shortcutIdentity(accel);
  if (identity.split('+').at(-1).startsWith('num')) return false;
  return identity.includes('+') || /^F(?:[1-9]|1\d|2[0-4])$/.test(identity);
}

function systemVariants(accel) {
  const variants = [accel];
  // 保留游戏按住 Shift 奔跑时使用功能键的历史兼容行为；普通组合键严格匹配。
  if (/^F(?:[1-9]|1\d|2[0-4])$/.test(accel)) variants.push('Shift+' + accel);
  return variants;
}

/** 切出游戏靠注销释放键位。两次轮询间收到的回调，在执行前再核对前台和绑定。 */
function createSystemHotkeyGate({ appFocused, confirm = () => true, list, register, unregister, report = () => {}, recovered = () => {} }) {
  const live = new Map();
  const retryAt = new Map();
  let stopped = false;
  function release(name) {
    retryAt.delete(name);
    const binding = live.get(name);
    if (!binding) return;
    live.delete(name);
    for (const accel of binding.registered) unregister(accel);
  }
  function releaseAll() {
    retryAt.clear();
    for (const name of [...live.keys()]) release(name);
  }
  function sync() {
    if (stopped) return;
    if (appFocused()) { releaseAll(); return; }
    const entries = new Map(list().map(binding => [binding.name, binding]));
    for (const name of retryAt.keys()) if (!entries.has(name)) retryAt.delete(name);
    const exact = new Set([...entries.values()].map(binding => shortcutIdentity(binding.accel)));
    const desired = new Map([...entries].map(([name, binding]) => [name,
      // 禁用或改绑「跳过排查」之后，Shift+F8 也绝不能退回到完成目标。
      ['routeCompleteHotkey', 'routeInactiveHotkey'].includes(name) ? [binding.accel] :
        systemVariants(binding.accel).filter((accel, index) => index === 0 || !exact.has(shortcutIdentity(accel)))]));
    // 先释放旧绑定，显式 Shift+F 键优先于原有功能键衍生的 Shift 变体。
    for (const [name, binding] of live) {
      if (desired.get(name)?.join('|') !== binding.wanted.join('|')) release(name);
    }
    for (const [name, binding] of entries) {
      if (live.has(name) || (retryAt.get(name) || 0) > Date.now()) continue;
      const wanted = desired.get(name);
      const item = { wanted, registered: [] };
      const invoke = async () => {
        if (stopped || appFocused() || live.get(name) !== item) return;
        try {
          const allowed = confirm();
          if (allowed !== true && await allowed !== true) return;
        } catch { return; }
        if (stopped || appFocused() || live.get(name) !== item) return;
        const current = list().find(b => b.name === name);
        if (current?.accel === binding.accel) current.action();
      };
      for (const accel of wanted) {
        try { if (register(accel, invoke)) item.registered.push(accel); } catch {}
        // 主键没注册成功时不要单独占用衍生键，等下次重试完整绑定。
        if (accel === binding.accel && !item.registered.length) break;
      }
      if (item.registered.length) {
        live.set(name, item);
        recovered(name, binding.accel);
        retryAt.delete(name);
      } else {
        retryAt.set(name, Date.now() + 5000);
        report(name, binding.accel);
      }
    }
  }
  return { sync, release, releaseAll, stop() { stopped = true; releaseAll(); } };
}

module.exports = { keyFromCode, shortcutIdentity, eventShortcut, hookKeyMap, useSystemHotkey, systemVariants, createSystemHotkeyGate };
