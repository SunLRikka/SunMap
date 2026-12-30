// 主进程与设置页共用物理键、快捷键和 Windows 虚拟键。主键盘的 + 是 Shift 加 =，
// 和小键盘 + 是两组不同的按键，保存后也要能还原这个区别。
(() => {
  const keys = new Map();
  const shifted = new Map();
  function add(code, vk, accel, label = accel, shift = false) {
    keys.set(code, Object.freeze({ code, vk, accel, label, shift }));
  }
  function symbol(code, vk, base, upper) {
    add(code, vk, base);
    add('Shift+' + code, vk, 'Shift+' + base, upper + '（Shift + ' + base + '）', true);
    shifted.set(upper, base);
  }
  add('PrintScreen', 0x2c, 'PrintScreen');
  for (let i = 1; i <= 12; ++i) add('F' + i, 0x6f + i, 'F' + i);
  for (let i = 65; i <= 90; ++i) add('Key' + String.fromCharCode(i), i, String.fromCharCode(i));
  for (let i = 0; i <= 9; ++i) {
    symbol('Digit' + i, 0x30 + i, String(i), ')!@#$%^&*('[i]);
    add('Numpad' + i, 0x60 + i, 'num' + i, '小键盘 ' + i);
  }
  symbol('Semicolon', 0xba, ';', ':');
  symbol('Equal', 0xbb, '=', '+');
  symbol('Comma', 0xbc, ',', '<');
  symbol('Minus', 0xbd, '-', '_');
  symbol('Period', 0xbe, '.', '>');
  symbol('Slash', 0xbf, '/', '?');
  symbol('Backquote', 0xc0, '`', '~');
  symbol('BracketLeft', 0xdb, '[', '{');
  symbol('Backslash', 0xdc, '\\', '|');
  symbol('BracketRight', 0xdd, ']', '}');
  symbol('Quote', 0xde, "'", '"');
  add('NumpadMultiply', 0x6a, 'nummult', '小键盘 *');
  add('NumpadAdd', 0x6b, 'numadd', '小键盘 +');
  add('NumpadSubtract', 0x6d, 'numsub', '小键盘 -');
  add('NumpadDecimal', 0x6e, 'numdec', '小键盘 .');
  add('NumpadDivide', 0x6f, 'numdiv', '小键盘 /');

  function lookup(value) {
    return typeof value === 'string' ? keys.get(value.trim()) || null : null;
  }
  function fromEvent(event) {
    if (event.ctrlKey || event.altKey || event.metaKey) return null;
    return lookup((event.shiftKey ? 'Shift+' : '') + event.code)?.code || null;
  }
  const api = { lookup, fromEvent, shiftedBase: symbol => shifted.get(symbol) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapScreenshotKeys = api;
})();
