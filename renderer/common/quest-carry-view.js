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

// 沿用旧服可透传的 i: 编码。代带单独按接收人、任务和物品计数，绝不增加自己的库存。
export function carryHelpKey(peerId, taskId, itemId, alt = 0) {
  if (![peerId, taskId, itemId].every(id => typeof id === 'string' && /^[\w-]{1,48}$/.test(id))) return null;
  return `i:help|${peerId}|${taskId}|${itemId}|${alt || 0}`;
}

export function carryHelpContext(room, mapId, mine, allowed, nameOf) {
  if (!allowed || !room?.self?.id || room.status !== 'online' || !room.caps?.includes('quest-plan')) return null;
  const people = [{ id: room.self.id, name: '我', records: mine }];
  for (const peer of room.peers || []) {
    // 备战时地图仍可能是上一局的定位。可替正在共享任务的队友备货，
    // 但只有明确绑定在当前图的携带记录才能抵扣缺口。
    if (peer.id === room.self.id) continue;
    people.push({ id: peer.id, name: nameOf(peer.id), records: new Set(peer.plan?.map === mapId ? peer.plan.carried : []) });
  }
  return { people, self: room.self.id, localOnly: !room.caps.includes('quest-assist') && !room.selfQuests?.length };
}

export function carryHelp(item, memberId, context) {
  const result = { assigned: 0, contributions: [], edits: [], covered: new Set(), localOnly: context?.localOnly };
  if (!context || !item?.taskCounts?.size) return result;
  const target = memberId === 'self' ? context.self : memberId.slice(5);
  if (!context.people.some(p => p.id === target)) return result;
  for (const [taskId, count] of item.taskCounts) {
    const key = carryHelpKey(target, taskId, item.id, item.alt);
    if (!key) continue;
    let supplied = 0, mine = 0;
    for (const person of context.people) {
      if (target === person.id) continue;
      const n = Math.min(count, carriedCount(person.records, key, count));
      if (!n) continue;
      if (person.id === context.self) mine = n;
      supplied += n;
      result.contributions.push({ taskId, name: person.name, count: n });
    }
    result.assigned += Math.min(count, supplied);
    if (supplied >= count) result.covered.add(taskId);
    if (target !== context.self) result.edits.push({ key, taskId, count, mine, left: Math.max(0, count - supplied) });
  }
  return result;
}

// 两个任务都要同一件物品时，核对漏带不能把队友已经代带的那一项一起跳过。
export function carryShortage(item, key, mine, context) {
  const help = carryHelp(item, 'self', context);
  const left = Math.max(0, (item.count || 1) - carriedCount(mine, key, item.count || 1) - help.assigned);
  const taskIds = (item.taskIds || []).filter(id => !help.covered.has(id));
  const objectiveIds = item.taskObjectives ? taskIds.flatMap(id => item.taskObjectives.get(id) || []) : item.objectiveIds || [];
  return { left, taskIds, objectiveIds: left ? objectiveIds : [] };
}

// 队友的自带数量只分配一次。各任务的他人代带已由 carryHelp 按目标抵扣。
export function carryAssistChoices(members, context) {
  const rows = [];
  if (!context) return rows;
  for (const member of members) {
    if (member.id === 'self') continue;
    const records = context.people.find(p => p.id === member.peerId)?.records;
    if (!records) continue;
    for (const item of member.bring.items) {
      const help = carryHelp(item, member.id, context);
      let packed = carriedCount(records, 'i:' + item.id, item.count);
      for (const edit of help.edits) {
        const covered = Math.min(packed, edit.left);
        packed -= covered;
        const count = edit.mine || edit.left - covered;
        if (count) rows.push({ ...edit, count, member: member.name, item: item.name, localOnly: help.localOnly });
      }
    }
  }
  return rows;
}

export function carrySatisfied(carriedBy, key, memberId, required = 1) {
  if (key.startsWith('k:')) return [...carriedBy.values()].some(records => records.has(key));
  return carriedCount(carriedBy.get(memberId), key, required) >= required;
}

// 旧版全队只渲染非空消耗品，只有钥匙或本人全跳过时看起来像丢了本人的清单。
export function personalCarryStatus(member, carriedBy, context, suppressed = {}) {
  if (!member) return '';
  const { keys, items, unknown } = member.bring;
  const pending = keys.filter(key => !carrySatisfied(carriedBy, 'k:' + [...key.ids].sort().join('|'), 'self')).length +
    items.filter(item => carryShortage(item, 'i:' + item.id, carriedBy.get('self'), context).left > 0).length;
  const labels = [];
  if (keys.length) labels.push('钥匙 ' + keys.length + ' 组');
  if (items.length) labels.push('消耗品 ' + items.length + ' 项');
  if (labels.length) labels.push(pending ? '待带 ' + pending : '已全部满足');
  if (unknown) labels.push(unknown + ' 项名称未收录');
  if (suppressed.skipped) labels.push('有携带目标本局不参与');
  if (labels.length) return labels.join(' · ');
  if (!member.options.checked.size) return '尚未勾选已接任务';
  if (suppressed.completed) return '本图携带目标已完成';
  if (suppressed.blocked) return '本图携带目标的前置尚未完成';
  return '已接任务在本图暂无已知携带需求';
}

export function keyNeededBy(members, ids) {
  const id = [...ids].sort().join('|');
  return members.filter(member => member.bring.keys.some(item => [...item.ids].sort().join('|') === id))
    .map(member => member.name);
}

export function carryDetailGroups(bring, carriedBy, hideMet = false, context = null) {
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
      rows: member.bring.items.map(item => {
        const info = status('i:' + item.id, member.id, item.count);
        const help = carryHelp(item, member.id, context);
        const packed = carriedCount(carriedBy.get(member.id), info.key, item.count);
        return { ...info, help, packed, met: packed + help.assigned >= item.count,
          name: item.name + ' ×' + item.count + (item.alt > 1 ? '（' + item.alt + ' 种可选）' : ''),
          tasks: item.tasks, taskIds: item.taskIds, taskCounts: item.taskCounts, itemIds: [item.id], names: [item.name],
        };
      }),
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

export function carryTaskLabel(name, id, taskCounts) {
  return name + ' ×' + (taskCounts?.get(id) ?? 1);
}

export function carryFleaLabel(access) {
  if (access?.blocked) return '不可交易';
  if (access?.season) return '全局任务后 · 欧元';
  return access?.buy ? '跳蚤 Lv ' + access.buy : '跳蚤等级未知';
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
      const button = (text, fn, parent = item) => {
        const el = doc.createElement('button');
        el.type = 'button';
        el.textContent = text;
        el.onclick = fn;
        parent.append(el);
        return el;
      };
      row.itemIds.forEach((id, index) => {
        const name = row.names[index] || row.name;
        const line = doc.createElement('div');
        line.className = 'carry-detail-entry';
        if (index) line.append('或 ');
        item.append(line);
        const open = button('', () => actions.item(id), line);
        open.className = 'carry-icon';
        open.title = '在资料库查看' + name;
        const img = doc.createElement('img');
        img.src = 'app://data/item-icons/' + encodeURIComponent(id) + '-icon.webp';
        img.alt = name;
        open.append(img);
        const copy = button(name, async () => {
          try { await navigator.clipboard.writeText(name); feedback.textContent = '已复制'; }
          catch { feedback.textContent = '复制失败'; }
        }, line);
        copy.className = 'carry-name';
        copy.title = '点击复制物品名称';
        const feedback = doc.createElement('small');
        feedback.setAttribute('role', 'status');
        line.append(feedback);
        if (!key) {
          const amount = doc.createElement('strong');
          amount.textContent = row.name.slice(name.length);
          line.append(amount);
        }
        actions.hint?.(line, id);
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
      for (const id of row.taskIds || []) {
        const edit = row.help?.edits.find(e => e.taskId === id);
        const task = actions.taskName(id);
        const line = doc.createElement('div');
        line.className = 'carry-task-line';
        button(carryTaskLabel(task, id, row.taskCounts), () => actions.task(id), line);
        if (edit) {
          const label = doc.createElement('label');
          const input = doc.createElement('input');
          input.type = 'number';
          input.min = '0';
          input.max = String(edit.count);
          input.value = String(edit.mine);
          input.dataset.assist = edit.key;
          input.setAttribute('aria-label', heading.textContent + ' ' + task + ' 代带数量');
          input.onchange = () => actions.carry(edit.key, Math.max(0, Math.min(edit.count, Math.trunc(input.valueAsNumber || 0))));
          label.append(row.help.localOnly ? '我代带（仅本机） ' : '我代带 ', input);
          line.append(label);
        }
        for (const entry of row.help?.contributions || []) {
          if (entry.taskId === id) line.append(entry.name + ' 代带 ×' + entry.count);
        }
        item.append(line);
      }
      for (const detail of [
        row.neededBy?.length ? `需要：${row.neededBy.join('、')}` : '',
        !row.taskIds?.length && row.tasks?.length ? `任务：${row.tasks.join('、')}` : '',
        row.owners.length ? `已带：${row.owners.join('、')}` : row.help?.assigned || row.packed
          ? `合计已带 ${Math.min(row.count, row.packed + row.help.assigned)}/${row.count}` : '暂无已带记录',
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

export function compactCarryGroup(label, rows, color, key, previous) {
  const group = document.createElement('details');
  group.className = 'qcarry-row';
  group.dataset.group = key;
  group.open = previous.get(key) ?? true;
  const title = document.createElement('summary');
  title.className = 'qcarry-label';
  title.textContent = label + ' · ' + rows.length;
  if (color) title.style.color = color;
  const list = document.createElement('div');
  list.className = 'qcarry-chips';
  list.append(...rows);
  group.append(title, list);
  return group;
}

export function carryPreview(body, button, full = false) {
  const groups = [...body.querySelectorAll('details.qcarry-row')];
  const rows = body.querySelectorAll('.carry-choice').length;
  button.hidden = full || rows <= 4;
  const paint = expanded => {
    body.classList.toggle('expanded', expanded);
    button.textContent = expanded ? '精简' : '展开全部';
    button.setAttribute('aria-expanded', String(expanded));
  };
  paint(full || (!button.hidden && body.classList.contains('expanded')));
  button.onclick = event => {
    event.stopPropagation();
    const expand = !body.classList.contains('expanded');
    if (expand) for (const group of groups) group.open = true;
    paint(expand);
  };
}
