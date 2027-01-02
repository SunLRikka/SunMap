// Keep guide matching local to the selected map and task. Ambiguous same-building
// matches are left in the separate guide layer instead of moving a task to another floor.
export function nearestTaskGuide(guides, taskId, point) {
  if (!taskId || !point) return null;
  const candidates = [];
  for (const g of guides || []) {
    if (g.kind !== 'task' || !g.taskIds?.includes(taskId)) continue;
    const p = g.position;
    const dy = Number.isFinite(point.y) ? Math.abs(point.y - p.y) : 0;
    if (dy > 2.6 || (Number.isFinite(point.bottom) && p.y < point.bottom - 1) ||
        (Number.isFinite(point.top) && p.y > point.top + 1)) continue;
    const distance = Math.hypot(point.x - p.x, point.z - p.z, dy);
    if (distance <= 8) candidates.push({ g, distance });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  if (candidates.length > 1 && candidates[1].distance - candidates[0].distance < .75) return null;
  return candidates[0]?.g ?? null;
}

export function keyChoices(markers) {
  const choices = new Map();
  for (const marker of markers) {
    for (const item of marker.keyItems || []) {
      if (!item?.id) continue;
      if (!choices.has(item.id)) choices.set(item.id, { id: item.id, name: item.name || marker.label, count: 0 });
      choices.get(item.id).count++;
    }
  }
  return [...choices.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
}

export function keyMatches(marker, selected) {
  return !selected?.size || marker.keyItems?.some(item => selected.has(item.id));
}

export function spawnJump(name, markers, onJump) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'legend-goto';
  button.textContent = '→';
  button.title = '轮流定位 ' + name;
  button.setAttribute('aria-label', button.title);
  let cursor = 0;
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (!markers.length) return;
    const marker = markers[cursor];
    button.title = name + ' · ' + (cursor + 1) + '/' + markers.length;
    cursor = (cursor + 1) % markers.length;
    onJump(marker);
  });
  return button;
}

// 同一把钥匙可开多扇门。门锁与刷点仍是两套筛选，定位时必须传回原始门锁标记。
export function lockToggleKey(marker) {
  return 'lock:' + (marker.keyId || 'unknown');
}

export function buildKeyMenu(markers, selection, onChange, onJump, nameToggle, doors = false, switches = false) {
  const choices = keyChoices(markers);
  const menu = document.createElement('details');
  menu.className = nameToggle ? 'lock-menu' : 'key-menu';
  if (doors) menu.classList.add('free-door-menu');
  if (switches) menu.classList.add('switch-menu');
  const title = document.createElement('summary');
  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = switches ? '查找开关' : doors ? '查找门名 / 房号' : '查找钥匙 / 房号';
  input.setAttribute('aria-label', input.placeholder);
  const all = document.createElement('button');
  all.type = 'button';
  all.textContent = '显示全部';
  const list = document.createElement('div');
  const rows = [];
  const selected = new Set(choices.filter(item => !selection || selection.has(item.id)).map(item => item.id));
  const sync = () => {
    title.textContent = switches ? `开关 ${selected.size} / ${choices.length}` : doors ? `门名 ${selected.size} / ${choices.length}` :
      selected.size !== choices.length ? `已选 ${selected.size} / ${choices.length} 种` : `全部 ${choices.length} 种钥匙`;
    for (const { line, row, box } of rows) {
      line.hidden = !row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());
      box.checked = selected.has(box.value);
    }
  };
  for (const item of choices) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox'; box.value = item.id;
    row.append(box, `${item.name} · ${item.count}`);
    if (onJump) row.append(spawnJump(item.name, markers.filter(m => m.keyItems?.some(k => k.id === item.id)), onJump));
    box.addEventListener('change', () => {
      if (box.checked) selected.add(item.id); else selected.delete(item.id);
      sync(); onChange(selected.size === choices.length ? null : new Set(selected), item.id);
    });
    const line = nameToggle ? document.createElement('div') : row;
    if (nameToggle) {
      line.className = 'lock-option';
      line.append(row, nameToggle(item));
    }
    rows.push({ line, row, box });
    list.append(line);
  }
  input.addEventListener('input', sync);
  all.addEventListener('click', () => {
    for (const item of choices) selected.add(item.id);
    input.value = ''; sync(); onChange(selected.size === choices.length ? null : new Set(selected));
  });
  menu.append(title, input, all, list);
  sync();
  return menu;
}
