import { buildKeyMenu, lockToggleKey } from './wiki-guides.js';

export function lockChoices(markers) {
  return markers.map(marker => ({
    marker,
    keyItems: [{ id: marker.switchToggle || marker.doorToggle || lockToggleKey(marker), name: marker.shortLabel || marker.keyShort || '未标明钥匙' }],
  }));
}

// 总开关仍按旧版的 lock / g-access 落盘。显式切换大类时，之前单设过的钥匙也要跟随。
export function lockBatch(toggles, checked, group) {
  return Object.fromEntries(Object.keys(toggles || {}).filter(id =>
    group ? id.startsWith(group + ':') : /^(lock|freeDoor|switch):/.test(id)).map(id => [id, checked]));
}

export function buildLockMenu(view, jump, save, syncHead, open, group = 'lock') {
  const markers = lockChoices(view.markersOfGroup(group, true));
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
  }, entry => jump(entry.marker), nameToggle, group === 'freeDoor', group === 'switch');
  menu.open = open;
  function sync(box) {
    const n = visible().length;
    box.checked = n === ids.length;
    box.indeterminate = n > 0 && n < ids.length;
    for (const [id, input] of names) input.checked = named(id);
    return { partial: box.indeterminate, visible: n > 0, text:ids.filter(named).length, total:ids.length };
  }
  return { menu, sync };
}
