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

export function keyNeededBy(members, ids) {
  const id = [...ids].sort().join('|');
  return members.filter(member => member.bring.keys.some(item => [...item.ids].sort().join('|') === id))
    .map(member => member.name);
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
    const neededBy = keyNeededBy(bring.members, key.ids);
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

export function keyFleaHint(access, level) {
  if (access?.blocked) return '跳蚤不可交易';
  if (access?.season) return '维和者全局任务后用欧元交易';
  if (!access?.buy) return '跳蚤等级未知';
  if (access.protect) return 'PMC 等级未解锁 · 需 Lv ' + access.buy;
  return level > 0 ? '跳蚤可买' : '跳蚤需 PMC Lv ' + access.buy + ' · 等级未知';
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
      const key = row.key.startsWith('k:');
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
        const open = button('', () => actions.item(id));
        open.className = 'carry-icon';
        open.title = '在资料库查看' + name;
        const img = doc.createElement('img');
        img.src = 'app://data/item-icons/' + encodeURIComponent(id) + '-icon.webp';
        img.alt = name;
        open.append(img);
        const copy = button(name, async () => {
          try { await navigator.clipboard.writeText(name); feedback.textContent = '已复制'; }
          catch { feedback.textContent = '复制失败'; }
        });
        copy.className = 'carry-name';
        copy.title = '点击复制物品名称';
        const feedback = doc.createElement('small');
        feedback.setAttribute('role', 'status');
        item.append(feedback);
        if (key) actions.hint?.(item, [id]);
        else {
          const amount = doc.createElement('strong');
          amount.textContent = row.name.slice(name.length);
          item.append(amount);
        }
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
