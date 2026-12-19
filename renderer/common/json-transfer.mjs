const modes = ['regular', 'pve', 'pvps'];
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
  && !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const integer = (n, max) => Number.isSafeInteger(n) && n >= 1 && n <= max;
function check(ok) { if (!ok) throw Error('格式或数量不正确，请检查文件类型、编号和数值范围'); }
function prices(data) {
  check(record(data) && Object.keys(data).every(key => modes.includes(key)));
  for (const entries of Object.values(data)) {
    check(record(entries) && Object.entries(entries).every(([id, price]) => validId(id) && integer(price, 999999999)));
  }
}
function validate(kind, data) {
  if (kind === 'ignored') {
    check(Array.isArray(data) && data.every(validId));
    return [...new Set(data)];
  }
  check(['prices','annotations','ritual'].includes(kind) && Array.isArray(data));
  const ids = new Set();
  check(data.length <= (kind === 'annotations' ? 400 : 50));
  for (const row of data) {
    check(validId(row?.id) && !ids.has(row.id));
    ids.add(row.id);
    if (kind === 'annotations') {
      check(row.id.length <= 40 && ['pen','path','line','arrow','ellipse','rect'].includes(row.kind)
        && /^#[0-9a-f]{6}$/i.test(row.color) && integer(row.width, 20) && Array.isArray(row.pts)
        && row.pts.length >= 2 && row.pts.length <= 3000 && row.pts.every(p =>
          [p?.x,p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6)));
      continue;
    }
    check(typeof row.name === 'string' && row.name.trim() && row.name.length <= 60);
    if (kind === 'prices') prices(row.prices);
    else {
      check(integer(row.threshold, 2000000) && row.threshold >= 10000 && integer(row.limit, 5)
        && Array.isArray(row.items) && row.items.length && row.items.every(i => validId(i?.itemId) && integer(i.count, 5))
        && new Set(row.items.map(i => i.itemId)).size === row.items.length
        && row.items.reduce((n,i) => n + i.count, 0) <= row.limit);
    }
  }
  if (kind === 'prices') check(data.length);
  return data;
}

export function exportJSON(kind, data, mapId) {
  return JSON.stringify({ version: 1, kind, mapId, data: validate(kind, data) }, null, 2);
}

export function importJSON(text, kind, current, action, mapId) {
  const file = JSON.parse(text);
  check(file?.version === 1 && file.kind === kind && ['merge','replace'].includes(action));
  if (kind === 'annotations') check(mapId && file.mapId === mapId);
  const incoming = validate(kind, file.data);
  if (action === 'replace') return incoming;
  if (kind === 'ignored') return validate(kind, [...current, ...incoming]);
  const result = new Map(current.map(row => [row.id, row]));
  for (const row of incoming) {
    const old = result.get(row.id);
    if (!old) result.set(row.id, row);
    else if (kind === 'prices') {
      const prices = Object.fromEntries(modes.map(m => [m, { ...row.prices[m], ...old.prices[m] }]));
      result.set(row.id, { ...old, prices });
    }
  }
  return validate(kind, [...result.values()]);
}

export function jsonTransfer(root, kind, get, save, map = () => undefined) {
  const button = (label, run) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = run;
    return btn;
  };
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  const action = document.createElement('select');
  action.ariaLabel = 'JSON 导入方式';
  action.append(new Option('合并（保留本地）','merge'), new Option('覆盖','replace'));
  file.onchange = async () => {
    const selected = file.files[0], mode = action.value;
    file.value = '';
    if (!selected) return;
    try {
      if (selected.size > 16 * 1024 * 1024) throw Error('文件超过 16 MB');
      const text = await selected.text();
      const next = importJSON(text, kind, get(), mode, map());
      if (mode === 'replace' && !confirm('覆盖当前数据？建议先导出备份。')) return;
      await save(next);
    } catch (error) { alert('导入失败：' + error.message); }
  };
  const download = button('导出 JSON', () => {
    try {
      const blob = new Blob([exportJSON(kind, get(), map())], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sunmap-' + kind + (map() ? '-' + map() : '') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (error) { alert('导出失败：' + error.message); }
  });
  root.append(action, button('导入 JSON', () => file.click()), download, file);
}
