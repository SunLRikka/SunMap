function eligiblePeers(room) {
  return (room?.peers || []).filter(p => p.id !== room.self?.id && p.sharing?.tasks !== false);
}

// 队号按房间全体在线 ID 排序，包含本人和暂未共享任务的人。各端的「我」、昵称和筛选都不同。
export function roomMemberBadges(selfId, peers, selfMark) {
  if (!selfId || !peers?.length) return new Map();
  const ids = [...new Set([selfId, ...peers.map(p => p?.id)].filter(Boolean))].sort();
  if (ids.length < 2) return new Map();
  // 昵称首字和手填号可能重复。同号按稳定 ID 决定归属，留空及冲突成员依次补空号。
  const preferred = new Map(peers.map(p => [p?.id, p?.memberMark]));
  preferred.set(selfId, selfMark);
  const claimed = new Set();
  const marks = new Map();
  for (const id of ids) {
    const mark = preferred.get(id);
    if (typeof mark !== 'string' || !/^[0-9A-Z\p{Script=Han}]$/u.test(mark) || claimed.has(mark)) continue;
    claimed.add(mark);
    marks.set(id, mark);
  }
  let number = 0;
  return new Map(ids.map(id => {
    if (marks.has(id)) return [id, marks.get(id)];
    do { number++; } while (claimed.has(String(number)));
    return [id, number <= 20 ? String.fromCodePoint(0x245f + number) : '[' + number + ']'];
  }));
}

export function memberMarks(members) {
  return members.map(m => m.badge).filter(Boolean).sort().join('');
}

// 旧房间协议用空列表撤回共享，不能仅凭在线状态把队友列为可选成员。
export function sharingPeers(room) {
  return eligiblePeers(room).filter(p => Array.isArray(room.quests?.[p.id]) && room.quests[p.id].length);
}

export function selectedMembers(members, ids) {
  if (!ids) return members;
  const selected = members.filter(m => ids.has(m.id));
  return selected.length ? selected : members.filter(m => m.id === 'self');
}

// 没有已接任务也可以代带。全队核对时保留这种贡献，但不把它当成一项可选任务。
export function selectedCarryPeers(room, selection) {
  const ids = selection && new Set(selection);
  return eligiblePeers(room).filter(p => !ids || ids.has('peer:' + p.id));
}

// 队友筛选中不显示本人。单独操作该入口时，不能偷偷把本人加回路线。
export function nextSelection(ids, members, id, checked, peersOnly) {
  if (id === null) {
    if (!checked) return new Set(['self']);
    if (!peersOnly || !ids || ids.has('self')) return null;
    return new Set(members.map(m => m.id));
  }
  const next = new Set(ids || members.map(m => m.id));
  if (peersOnly && !ids) next.add('self');
  if (checked) next.add(id);
  else next.delete(id);
  return next.size ? next : new Set(['self']);
}

export function bindMemberPickers(doc, onChange) {
  const tracking = { ids: null };
  const entries = [
    ['pickCarry', 'qcarry-member', '本图要带', '全队'],
    ['pickRoute', 'route-members', '顺路跟踪', '全队'],
    ['pickPeers', 'quest-peers', '队友已接', '全部队友'],
  ];
  return Object.fromEntries(entries.map(([key, id, label, all]) => {
    const peersOnly = key === 'pickPeers';
    const pick = memberPicker(doc.getElementById(id), label, all, () => onChange(peersOnly), key === 'pickRoute', tracking, peersOnly);
    return [key, pick];
  }));
}

// 同一子目标可由多人共享。本机跳过只影响队友在这台设备上的可见性，不改房间快照和本人进度。
export function peerCompletionKey(peerId, objectiveId) {
  return '@' + peerId + ':' + objectiveId;
}

export function peerObjectiveMask(peer, skipped) {
  const mask = new Set(peer.plan?.hidden);
  // 旧的手动跳过只存目标 ID，仍对全队有效。附近共同完成只作用于当时在场的成员。
  const prefix = peerCompletionKey(peer.id, '');
  for (const key of skipped || []) {
    if (!key.startsWith('@')) mask.add(key);
    else if (key.startsWith(prefix)) mask.add(key.slice(prefix.length));
  }
  return mask;
}

export function routeOwners(members, taskId, objectiveId) {
  return members.filter(({ options: o }) => o.checked.has(taskId) && !o.doneIds?.has(taskId)
    && !o.hiddenObjectives?.has(objectiveId));
}

// 三处入口共享同一组稳定 ID。null 包括以后加入的队友，暂时离线时保留手选 ID。
export function memberPicker(button, label, all, onChange, mine = false, tracking = { ids: mine ? new Set(['self']) : null }, peersOnly = false) {
  const showCount = button.dataset?.showCount === 'true';
  let signature;
  const menu = document.createElement('div');
  menu.className = 'quest-member-menu';
  menu.popover = 'auto';
  menu.id = button.id + '-menu';
  menu.setAttribute('aria-label', label);
  menu.setAttribute('role', 'group');
  document.body.append(menu);
  button.popoverTargetElement = menu;
  button.addEventListener('click', e => e.stopPropagation());
  button.addEventListener('pointerdown', e => e.stopPropagation());
  menu.addEventListener('beforetoggle', e => {
    if (e.newState !== 'open') return;
    const rect = button.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(innerWidth - 226, rect.left)) + 'px';
    const above = rect.top > innerHeight / 2;
    menu.style.top = above ? 'auto' : rect.bottom + 4 + 'px';
    menu.style.bottom = above ? innerHeight - rect.top + 4 + 'px' : 'auto';
  });
  function update(members) {
    const ids = tracking.ids;
    const next = JSON.stringify([ids && [...ids], members.map(m => [m.id, m.name, m.badge])]);
    const chosen = selectedMembers(members, ids);
    button.hidden = !members.some(m => m.id !== 'self');
    if (signature !== next) {
      signature = next;
      if (button.hidden && menu.matches(':popover-open')) menu.hidePopover();
      menu.replaceChildren();
      function row(name, checked, id, badge) {
        const line = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.addEventListener('change', () => {
          tracking.ids = nextSelection(tracking.ids, members, id, input.checked, peersOnly);
          signature = null;
          update(members);
          menu.querySelectorAll('input')[index]?.focus();
          onChange();
        });
        const index = menu.childElementCount;
        if (badge) line.dataset.member = badge;
        line.append(input, name);
        menu.append(line);
      }
      row(all, !ids || (peersOnly && chosen.length === members.length && !ids.has('self')), null);
      for (const m of members) row(m.name, chosen.includes(m), m.id, m.badge);
      if (showCount) {
        button.textContent = chosen.length + ' ▾';
        button.setAttribute('aria-label', '已选 ' + chosen.length + ' 名队友，查看或修改');
      } else button.textContent = (mine ? '跟踪 · ' : '') + (!ids && members.length > 1 ? all : chosen.length === 1 ? chosen[0].name : '已选 ' + chosen.length + ' 人') + ' ▾';
      button.title = label + ' · ' + chosen.map(m => (m.badge || '') + m.name).join('、');
    }
    return chosen;
  }
  // 路线早于房间重连恢复。尚未上线的成员不参与计算，等其再次共享后再按原 ID 选中。
  update.selection = () => tracking.ids && [...tracking.ids];
  update.restore = saved => {
    tracking.ids = saved === null ? null : new Set(saved || ['self']);
    signature = null;
  };
  return update;
}
