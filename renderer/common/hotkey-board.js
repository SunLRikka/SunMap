// 键帽代表物理主键，组合键保留全部修饰键和用途。
const rows = [
  'Escape _ F1 F2 F3 F4 _ F5 F6 F7 F8 _ F9 F10 F11 F12 | PrintScreen Scrolllock Pause',
  '` 1 2 3 4 5 6 7 8 9 0 - = Backspace | Insert Home PageUp | Numlock numdiv nummult numsub',
  'Tab Q W E R T Y U I O P [ ] \\ | Delete End PageDown | num7 num8 num9 numadd',
  "Capslock A S D F G H J K L ; ' Return | _ _ _ | num4 num5 num6 _",
  'Shift Z X C V B N M , . / Shift | _ Up _ | num1 num2 num3 numenter',
  'Control Super Alt Space Alt Super Control | Left Down Right | num0 numdec _',
];
const caps = { Escape:'Esc', Backspace:'⌫', Return:'Enter', Super:'Win', Control:'Ctrl', Capslock:'Caps',
  PrintScreen:'Prt', Scrolllock:'Scr', Pause:'Pau', Insert:'Ins', PageUp:'Pg↑', PageDown:'Pg↓', Delete:'Del',
  Numlock:'Num', numdiv:'/', nummult:'×', numsub:'−', numadd:'+', numdec:'.', numenter:'↵',
  Up:'↑', Down:'↓', Left:'←', Right:'→', Space:'空格' };
export function keyboardBindings(bindings) {
  const index = new Map();
  for (const [accel, title] of bindings) {
    if (!accel) continue;
    const key = accel.split('+').at(-1);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(accel + ' · ' + title);
  }
  return index;
}

export function paintKeyboard(board, bindings) {
  if (!board) return;
  const sig = JSON.stringify(bindings);
  if (board.dataset.bindings === sig) return;
  board.dataset.bindings = sig;
  const index = keyboardBindings(bindings);
  const extra = [...index.keys()].filter(k => !rows.some(row => row.split(' ').includes(k)));
  const hint = document.createElement('div');
  hint.className = 'hint';
  const reset = () => { hint.textContent = '悬停或聚焦亮起的键可查看用途。小键盘数字与主键盘分开绑定。'; };
  reset();
  board.replaceChildren();
  for (const line of extra.length ? [...rows, extra.join(' ')] : rows) {
    const row = document.createElement('div');
    for (const [i, keys] of line.split(' | ').entries()) {
      const group = document.createElement('div');
      for (const key of keys.split(' ')) {
        const cap = document.createElement('kbd');
        cap.dataset.key = key;
        cap.textContent = caps[key] || key.replace(/^num/, '');
        if (key === '_') cap.style.visibility = 'hidden';
        if (index.has(key)) {
          cap.tabIndex = 0;
          cap.title = index.get(key).join('　/　');
          cap.onmouseenter = cap.onfocus = () => { hint.textContent = cap.title; };
          cap.onmouseleave = cap.onblur = reset;
        }
        group.append(cap);
      }
      row.append(group);
    }
    board.append(row);
  }
  board.append(hint);
}
