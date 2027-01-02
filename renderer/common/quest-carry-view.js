import { carryMembers, carryOwner } from './carry-members.js';

// 局里搜和已携带共用一个折叠区。计数按清单格分开，避免折叠后把准备去找的钥匙看成已带。
export function carryStatusText(packed, searching) {
  return [searching ? '局里搜 ' + searching : '', packed > searching || !searching ? '已满足 ' + (packed - searching) : '']
    .filter(Boolean).join(' · ');
}

export function setCarryOnly(panel, button, enabled) {
  panel.classList.toggle('quest-carry-only', enabled);
  button.setAttribute('aria-expanded', String(!enabled));
  button.textContent = enabled ? '展开任务列表' : '仅看本图要带';
}

// 沿用旧版 carried 字符串集合。旧客户端整项打勾视为满足该成员当时的清单。
export function carriedCount(records, key, required = 1) {
  if (!records) return 0;
  if (records.has(key)) return required;
  if (key.startsWith('k:') && key.includes('|') && hasKeyChoice(records,key)) return required;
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
  // 旧版带勾请求只供撤回，队友代带和旧认领都不能兑现战局中找到的要求。
  if (!context || !item?.taskCounts?.size || item.request?.fir) return result;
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
      result.contributions.push({ taskId, peerId: person.id, name: person.name, count: n });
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

// 队友自带的数量在各任务中只分配一次。中键和进图前核对必须按相同顺序抵扣。
function assistRows(help, packed) {
  return help.edits.map(edit => {
    const covered = Math.min(packed, edit.left);
    packed -= covered;
    return { ...edit, count: edit.mine || edit.left - covered };
  }).filter(row => row.count);
}

export function carryAssistToggle(help, packed) {
  if (!help?.edits.length) return [];
  const mine = help.edits.filter(edit => edit.mine);
  return mine.length ? mine.map(edit => ({ ...edit, count: 0 })) : assistRows(help, packed);
}

export function carryAssistChoices(members, context) {
  const rows = [];
  if (!context) return rows;
  for (const member of members) {
    if (member.id === 'self') continue;
    const records = context.people.find(p => p.id === member.peerId)?.records;
    if (!records) continue;
    for (const item of member.bring.items) {
      const help = carryHelp(item, member.id, context);
      const packed = carriedCount(records, 'i:' + item.id, item.count);
      for (const edit of assistRows(help, packed)) {
        rows.push({ ...edit, member: member.name, item: item.name, itemId:item.id, localOnly: help.localOnly });
      }
    }
  }
  return rows;
}

// 旧版选项组 k:a|b 只声明「其中一把」，不能据此承诺能开只认 a 的另一扇门。
export function hasKeyChoice(records, key) {
  if (!records || !key.startsWith('k:')) return false;
  const accepts=new Set(key.slice(2).split('|').filter(Boolean));
  for (const record of records) {
    if (record.startsWith('k:') && record.slice(2).split('|').every(id=>accepts.has(id))) return true;
  }
  return false;
}

// 旧记录只知道「其中一把」。单把标记才允许给那一格打勾，避免向队友承诺能开另一扇门。
export function keyChoiceState(ids, carriedBy) {
  return ids.map(id => {
    const key = 'k:' + id;
    return { id, mine:!!carriedBy.get('self')?.has(key), held:carrySatisfied(carriedBy,key) };
  });
}

export function selectedCarry(room, mapId, members, mine) {
  const selected=new Set(members.map(m=>m.id));
  const result=new Map([['self',mine]]);
  if (room?.status!=='online' || !room.caps?.includes('quest-plan')) return result;
  for (const p of room.peers || []) {
    if (!selected.has('peer:'+p.id) || !room.quests?.[p.id]?.length || p.sharing?.tasks===false ||
        p.plan?.map!==mapId || p.map && p.map!==mapId) continue;
    result.set('peer:'+p.id,new Set(p.plan.carried));
  }
  return result;
}

export function teamEntrance(door, carriedBy, nameOf) {
  if (door?.source!=='auto-lock') return door;
  const groups=(door.requiredKeys || []).filter(g=>g.length);
  if (!groups.some(g=>g.includes(door.keyId))) groups.push([door.keyId]);
  const companions=new Set();
  for (const group of groups) {
    const holder=[...carriedBy].find(([,records])=>hasKeyChoice(records,'k:'+group.join('|')));
    if (!holder) return {...door,locked:true};
    if (holder[0]!=='self') companions.add(nameOf(holder[0].slice(5)));
  }
  return {...door,locked:false,companions:[...companions]};
}

export function carrySatisfied(carriedBy, key, memberId, required = 1) {
  if (key.startsWith('k:')) return [...carriedBy.values()].some(records => hasKeyChoice(records,key));
  return carriedCount(carriedBy.get(memberId), key, required) >= required;
}

// 旧版全队只渲染非空消耗品，只有钥匙或本人全跳过时看起来像丢了本人的清单。
export function personalCarryStatus(member, carriedBy, context, suppressed = {}, searchKeys = new Set()) {
  if (!member) return '';
  const { keys, items, unknown } = member.bring;
  const keyIds = keys.map(key => 'k:' + [...key.ids].sort().join('|'));
  const searching = keyIds.filter(key => searchKeys.has(key)).length;
  const pending = keyIds.filter(key => !searchKeys.has(key) && !carrySatisfied(carriedBy, key, 'self')).length +
    items.filter(item => carryShortage(item, 'i:' + item.id, carriedBy.get('self'), context).left > 0).length;
  const labels = [];
  if (keys.length) labels.push('钥匙 ' + keys.length + ' 组');
  if (searching) labels.push('局里搜 ' + searching + ' 组');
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

export function keyUsers(members, ids) {
  const id = [...ids].sort().join('|');
  return members.filter(member => member.bring.keys.some(item => [...item.ids].sort().join('|') === id));
}

export function keyNeededBy(members, ids) {
  return keyUsers(members, ids).map(member => member.name);
}

export function carryDetailGroups(bring, carriedBy, hideMet = false, context = null) {
  function status(key, memberId, count) {
    const owners = bring.members.filter(m => (key.startsWith('k:') || m.id === memberId)
      && (key.startsWith('k:') ? hasKeyChoice(carriedBy.get(m.id),key) : carriedCount(carriedBy.get(m.id), key, count) >= count)).map(m => m.name);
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
  if (access.protect) return '跳蚤购买未解锁 · ' + access.buy + ' 级可买';
  return level > 0 ? '跳蚤可买' : '跳蚤 ' + access.buy + ' 级可买 · 角色等级未知';
}

export function carryTaskLabel(name, id, taskCounts) {
  return name + ' ×' + (taskCounts?.get(id) ?? 1);
}

export function carryFleaLabel(access) {
  if (access?.blocked) return '不可交易';
  if (access?.season) return '全局任务后 · 欧元';
  return access?.buy ? '跳蚤 ' + access.buy + ' 级' : '跳蚤等级未知';
}

export function compactCarryGroup(label, rows, color, key, previous, legend = [], owner = null) {
  const group = document.createElement('details');
  group.className = 'qcarry-row';
  group.dataset.group = key;
  group.open = previous.get(key) ?? true;
  const title = document.createElement('summary');
  title.className = 'qcarry-label';
  const countLabel = label + ' · ' + rows.length;
  if (owner) title.append(carryOwner(owner), (owner.badge ? '' : '的') + countLabel);
  else title.textContent = countLabel;
  if (legend.length) {
    const names = carryMembers(legend, true);
    names.className += ' carry-team';
    title.append(names);
  }
  if (color) title.style.color = color;
  const list = document.createElement('div');
  list.className = 'qcarry-chips';
  list.style.setProperty('--carry-items', rows.reduce((n,row)=>n + (Number(row.dataset?.options) || 1),0));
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
