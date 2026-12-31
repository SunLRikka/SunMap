import { buildKeyMenu, lockToggleKey } from './wiki-guides.js';

export function lockChoices(markers) {
  return markers.map(marker => ({
    marker,
    keyItems: [{ id: lockToggleKey(marker), name: marker.shortLabel || marker.keyShort || '未标明钥匙' }],
  }));
}

// 总开关仍按旧版的 lock / g-access 落盘。显式切换大类时，之前单设过的钥匙也要跟随。
export function lockBatch(toggles, checked) {
  return Object.fromEntries(Object.keys(toggles || {}).filter(id => id.startsWith('lock:')).map(id => [id, checked]));
}

export function buildLockMenu(view, jump, save, syncHead, open) {
  const markers = lockChoices(view.markersOfGroup('lock', true));
  const ids = [...new Set(markers.map(m => m.keyItems[0].id))];
  const visible = () => ids.filter(id => view.groupVisible(id));
  const named = id => view.labelToggles?.[id] ?? view.labelToggles?.['g-access'] ?? true;
  const names = new Map();
  function nameToggle(item) {
    const label = document.createElement('label');
    label.className = 'legend-text-toggle';
    label.title = '显示或隐藏「' + item.name + '」名称';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.lockLabel = item.id;
    box.setAttribute('aria-label', label.title);
    box.addEventListener('change', () => {
      save({ labelToggles: { [item.id]: box.checked } });
      syncHead();
    });
    names.set(item.id, box);
    const glyph = document.createElement('span');
    glyph.className = 'legend-text-glyph';
    glyph.textContent = 'Aa';
    label.append(box, glyph);
    return label;
  }
  const menu = buildKeyMenu(markers, new Set(visible()), (selected, key) => {
    const markerToggles = key ? { [key]: !selected || selected.has(key) } : Object.fromEntries(ids.map(id => [id, true]));
    save({ markerToggles });
    syncHead();
  }, entry => jump(entry.marker), nameToggle);
  menu.open = open;
  function sync(box, textBox, hasSwitch) {
    const n = visible().length;
    box.checked = n === ids.length;
    box.indeterminate = n > 0 && n < ids.length;
    for (const [id, input] of names) input.checked = named(id);
    const textCount = ids.filter(named).length + Number(hasSwitch && view.labelToggles?.['g-access'] !== false);
    textBox.checked = textCount === ids.length + Number(hasSwitch);
    textBox.indeterminate = textCount > 0 && !textBox.checked;
    return { partial: box.indeterminate, visible: n > 0 };
  }
  return { menu, sync };
}
