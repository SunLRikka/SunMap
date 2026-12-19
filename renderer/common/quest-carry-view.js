export function setCarryOnly(panel, button, enabled) {
  panel.classList.toggle('quest-carry-only', enabled);
  button.setAttribute('aria-expanded', String(!enabled));
  button.textContent = enabled ? '展开任务列表' : '仅看本图要带';
}

// 沿用旧版 carried 字符串集合。旧客户端整项打勾视为满足该成员当时的清单。
export function carriedCount(records, key, required = 1) {
  if (!records) return 0;
  if (records.has(key)) return required;
  if (key.startsWith('i:')) {
    for (const value of records) if (value.startsWith(key + '|')) {
      const n = Number(value.slice(key.length + 1));
      if (Number.isSafeInteger(n) && n > 0) return n;
    }
  }
  return 0;
}

export function setCarriedCount(records, key, count) {
  records.delete(key);
  if (key.startsWith('i:')) for (const value of records) if (value.startsWith(key + '|')) records.delete(value);
  if (Number.isSafeInteger(count) && count > 0) records.add(key.startsWith('k:') ? key : key + '|' + count);
}

export function carrySatisfied(carriedBy, key, memberId, required = 1) {
  if (key.startsWith('k:')) return [...carriedBy.values()].some(records => records.has(key));
  return carriedCount(carriedBy.get(memberId), key, required) >= required;
}

export function carryDetailGroups(bring, carriedBy, hideMet = false) {
  function status(key, memberId, count) {
    const owners = bring.members.filter(m => (key.startsWith('k:') || m.id === memberId)
      && carriedCount(carriedBy.get(m.id), key, count) >= count).map(m => m.name);
    return { key, count, owners, met: carrySatisfied(carriedBy, key, memberId, count),
      mine: carriedCount(carriedBy.get('self'), key, count), editable: key.startsWith('k:') || memberId === 'self' };
  }
  const keys = bring.keys.map(key => {
    const id = [...key.ids].sort().join('|');
    const neededBy = bring.members.filter(member => member.bring.keys.some(item => [...item.ids].sort().join('|') === id))
      .map(member => member.name);
    return { ...status('k:' + id, 'self', 1), name: key.names.join(' 或 '), tasks: key.tasks,
      taskIds: key.taskIds, itemIds: key.ids, names: key.names, neededBy };
  });
  return [
    { name: '钥匙', rows: keys },
    ...bring.members.map(member => ({
      name: member.name + ' · 消耗品', color: member.color,
      rows: member.bring.items.map(item => ({
        ...status('i:' + item.id, member.id, item.count),
        name: item.name + ' ×' + item.count + (item.alt > 1 ? '（' + item.alt + ' 种可选）' : ''),
        tasks: item.tasks, taskIds: item.taskIds, itemIds: [item.id], names: [item.name],
      })),
    })),
  ].map(group => ({ ...group, rows: group.rows.filter(row => !hideMet || !row.met) })).filter(group => group.rows.length);
}

export function renderCarryDetails(container, groups, actions = {}) {
  const doc = container.ownerDocument;
  const fragment = doc.createDocumentFragment();
  for (const { name, color, rows } of groups) {
    const group = doc.createElement('section');
    const heading = doc.createElement('h3');
    heading.textContent = name;
    if (color) heading.style.color = color;
    const list = doc.createElement('ul');
    for (const row of rows) {
      const item = doc.createElement('li');
      const label = doc.createElement('strong');
      label.textContent = row.name;
      item.append(label);
      const button = (text, fn) => {
        const el = doc.createElement('button');
        el.type = 'button';
        el.textContent = text;
        el.onclick = fn;
        item.append(el);
        return el;
      };
      row.itemIds.forEach((id, index) => {
        const name = row.names[index] || row.name;
        const open = button(name, () => actions.item(id));
        const img = doc.createElement('img');
        img.src = 'app://data/item-icons/' + encodeURIComponent(id) + '.webp';
        img.alt = '';
        img.onerror = () => { img.hidden = true; };
        open.prepend(img);
        const copy = button('复制名称', async () => {
          try { await navigator.clipboard.writeText(name); copy.textContent = '已复制'; }
          catch { copy.textContent = '复制失败'; }
        });
      });
      if (row.editable) {
        if (row.count > 1) {
          const qty = doc.createElement('input');
          qty.type = 'number';
          qty.min = '0';
          qty.max = String(row.count);
          qty.value = String(row.mine);
          qty.setAttribute('aria-label', '已带数量 ' + row.name);
          qty.onchange = () => actions.carry(row.key, Math.max(0, Math.min(row.count, Math.trunc(qty.valueAsNumber || 0))));
          item.append(qty);
        }
        const full = row.mine >= row.count;
        button(full ? '撤销已带' : '我已带齐', () => actions.carry(row.key, full ? 0 : row.count));
      }
      for (const id of row.taskIds || []) button(actions.taskName(id), () => actions.task(id));
      for (const detail of [
        row.neededBy?.length ? `需要：${row.neededBy.join('、')}` : '',
        !row.taskIds?.length && row.tasks?.length ? `任务：${row.tasks.join('、')}` : '',
        row.owners.length ? `已带：${row.owners.join('、')}` : '暂无已带记录',
      ]) {
        if (!detail) continue;
        const text = doc.createElement('span');
        text.textContent = detail;
        item.append(text);
      }
      list.append(item);
    }
    group.append(heading, list);
    fragment.append(group);
  }
  if (!groups.length) {
    const empty = doc.createElement('p');
    empty.textContent = '当前地图没有已知要带物品。';
    fragment.append(empty);
  }
  container.replaceChildren(fragment);
}
