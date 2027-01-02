import { changeKind, changeSymbol } from './scan-changes.js';

// 固定底栏基线，后续价格快照重排或识别顺序变化不应改变位置。
export const HIDEOUT_ORDER = Object.freeze([
  'heating', 'generator', 'vents', 'security', 'lavatory',
  'stash', 'water-collector', 'medstation', 'nutrition-unit', 'rest-space',
  'workbench', 'intelligence-center', 'shooting-range', 'library', 'scav-case',
  'illumination', 'hall-of-fame', 'air-filtering-unit', 'solar-power', 'booze-generator',
  'bitcoin-farm', 'gym', 'defective-wall', 'weapon-rack', 'gear-rack',
  'cultist-circle', 'christmas-tree',
]);
const rank = new Map(HIDEOUT_ORDER.map((key, index) => [key, index]));
export function orderFacilities(facilities, levels, builtFirst = false) {
  return [...facilities].sort((a, b) =>
    (builtFirst && Number(levels[b.key] > 0) - Number(levels[a.key] > 0)) ||
    (rank.get(a.key) ?? Infinity) - (rank.get(b.key) ?? Infinity) || a.key.localeCompare(b.key));
}

export function mountHideoutGrid(host, facilities, levels, { builtFirst, review, clear, onChange, stashLocked, onSelect }) {
  const doc = host.ownerDocument;
  const draft = new Map();
  host.replaceChildren();
  host.classList.add('facility-grid');
  for (const f of orderFacilities(facilities, levels, builtFirst)) {
    if (review && !review.has(f.key)) continue;
    const hit = review?.get(f.key);
    const initial = hit ? hit.level : levels[f.key];
    const tile = doc.createElement(onSelect ? 'button' : 'div');
    tile.className = 'facility-tile';
    tile.dataset.hideout = f.key;
    const icon = doc.createElement('img');
    icon.alt = '';
    if (f.icon) icon.src = f.icon;
    const name = doc.createElement('strong');
    name.textContent = f.name;
    const badge = doc.createElement('span');
    const buttons = doc.createElement('div');
    tile.append(icon, name, badge, buttons);
    if (onSelect) {
      buttons.remove();
      tile.type = 'button';
      tile.onclick = () => onSelect(f);
      tile.dataset.status = !initial ? 'unbuilt' : initial >= f.maxLevel ? 'max' : 'built';
      badge.textContent = initial ? 'Lv ' + initial : initial == null ? '未记录' : '未建';
      if (f.locked) badge.textContent = '🔒 ' + badge.textContent;
      host.append(tile);
      continue;
    }
    const values = Array.from({ length: f.maxLevel + 1 }, (_, i) => i);
    if (review || clear) values.push(null);
    function mark(value) {
      draft.set(f.key, value);
      for (const [i, b] of [...buttons.children].entries()) b.setAttribute('aria-pressed', String(values[i] === value));
      const old = levels[f.key];
      const kind = value == null ? 'skip' : changeKind(old, value);
      tile.dataset.status = !value ? 'unbuilt' : value === f.maxLevel ? 'max' : 'built';
      badge.textContent = value == null ? '未记录' : value ? 'Lv ' + value : '未建';
      if (hit) {
        tile.dataset.change = kind;
        badge.dataset.change = kind;
        badge.textContent = hit.label + ' · ' + (old ?? '未知') + ' ' + changeSymbol(kind) + ' ' + (value ?? '跳过');
      }
    }
    for (const value of values) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.disabled = !!stashLocked && f.key === 'stash';
      button.textContent = value == null ? (review ? '跳过' : '未知') : String(value);
      button.setAttribute('aria-label', f.name + ' ' + button.textContent);
      button.onclick = async () => {
        if (review) { mark(value); return; }
        for (const b of buttons.children) b.disabled = true;
        try { await onChange(f.key, value); }
        finally { for (const b of buttons.children) b.disabled = false; }
      };
      buttons.append(button);
    }
    mark(values.includes(initial) ? initial : null);
    host.append(tile);
  }
  return draft;
}
