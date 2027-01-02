import { peerLabel } from './room.js';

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

// 只供任务筛选和选图统计使用。携带、顺路和快捷完成仍然从在线房间取成员。
export function offlineQuestMembers(room, mode, showSync = false) {
  const live = new Set([room?.self?.id, ...(room?.peers || []).map(p => p.id)]);
  const saved = (room?.offlineQuests || []).filter(p => p.mode === mode && !live.has(p.id) && p.quests?.length);
  // 先固定在线编号，再为本机保存的离线记录分配空号。不能因筛选顺序或历史记录改变在线队号。
  const occupied = new Set(roomMemberBadges(room?.self?.id,room?.peers,room?.self?.memberMark).values());
  // 在线自动分配的②也占用手填的 2。离线记录不能让队友在口头报号时碰号。
  for (const badge of occupied) if (/^[①-⑳]$/.test(badge)) occupied.add(String(badge.codePointAt(0)-0x245f));
  const marks = new Map();
  const ordered = [...saved].sort((a,b)=>a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
  for (const p of ordered) if (p.memberMark && !occupied.has(p.memberMark)) {
    occupied.add(p.memberMark);
    marks.set(p.id,p.memberMark);
  }
  let n=0;
  for (const p of ordered) if (!marks.has(p.id)) {
    let badge;
    do { n++; badge=n<=20 ? String.fromCodePoint(0x245f+n) : '['+n+']'; }
    while (occupied.has(badge) || occupied.has(String(n)));
    marks.set(p.id,badge);
  }
  return saved.map(p => {
    const at = new Date(p.at);
    const pad = n => String(n).padStart(2, '0');
    const sync = at.getFullYear() + '-' + pad(at.getMonth()+1) + '-' + pad(at.getDate()) +
      ' ' + pad(at.getHours()) + ':' + pad(at.getMinutes());
    const nick = peerLabel(p, saved);
    return { id: 'peer:' + p.id, peerId: p.id, nick, name: nick + '（离线）', badge:marks.get(p.id),
      ...(showSync && {sync}),
      saved: { id: p.id, scope: p.scope, at: p.at, mode },
      options: { checked: new Set(p.quests), hiddenObjectives: new Set(p.hidden) } };
  });
}

// 详情逐人独立成行。地图和图例的短标签仍用同一组编号，不能把同步时间挤进标签。
export function questOwnerLines(owners, peers, selfBadge, nameOf, badgeOf, selfName) {
  const people=[];
  for (const pid of owners) {
    if (!pid) { people.push({badge:selfBadge || '',name:selfName || '你'}); continue; }
    const peer=peers?.get(pid);
    people.push({badge:peer?.badge || badgeOf?.get(pid) || '',name:peer?.name || nameOf(pid),sync:peer?.sync});
  }
  return people.sort((a,b)=>a.badge.localeCompare(b.badge,'zh',{numeric:true}));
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

// 只筛本机看到的点位。房间仍需收到本人的完整剧情、行动任务，顺路也要能重新选回仅共享剧情的队友。
export function questMarkerScope(room, selection) {
  const peers = selectedCarryPeers(room, selection);
  const mine = !selection || selection.includes('self') || !peers.length;
  const ids = new Set(peers.map(p => p.id));
  function personal(items, ownersText) {
    if (!selection) return items;
    const visible = [];
    for (const item of items) {
      const local = mine && item.mine;
      const others = item.peers.filter(id => ids.has(id));
      if (!local && !others.length) continue;
      const owners = new Set(local ? ['', ...others] : others);
      visible.push({ ...item, mine: local, peers: others, ownersText: ownersText(owners),
        operation: local ? item.operation : null });
    }
    return visible;
  }
  return { mine, peers, personal };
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

// 记住退出的稳定成员 ID，新增队友仍默认加入。断线时不把临时空名单写回。
export function rememberedMembers(excluded, members) {
  if (!excluded?.length) return null;
  return members.filter(m => !excluded.includes(m.id)).map(m => m.id);
}
export function bindMemberPickers(doc, onChange, forget) {
  const tracking = { ids: null };
  const entries = [
    ['pickCarry', 'qcarry-member', '本图要带', '全队'],
    ['pickRoute', 'route-members', '顺路跟踪', '全队'],
    ['pickPeers', 'quest-peers', '队友已接', '全部队友'],
  ];
  return Object.fromEntries(entries.map(([key, id, label, all]) => {
    const peersOnly = key === 'pickPeers';
    const pick = memberPicker(doc.getElementById(id), label, all, () => onChange(peersOnly), key === 'pickRoute', tracking, peersOnly, forget);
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
export function memberPicker(button, label, all, onChange, mine = false, tracking = { ids: mine ? new Set(['self']) : null }, peersOnly = false, forget) {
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
    if (peersOnly) {
      const history = document.getElementById?.('peer-history-rows');
      const records = members.filter(m=>m.saved);
      const revision = JSON.stringify(records.map(m=>[m.saved,m.name]));
      if (history && history.dataset.revision !== revision) {
        history.dataset.revision = revision;
        history.replaceChildren();
        if (!records.length) history.textContent = '当前房间和模式下没有离线记录';
        for (const m of records) {
          const line = document.createElement('div');
          const clear = document.createElement('button');
          clear.type = 'button';
          clear.textContent = '清除记录';
          clear.onclick = () => forget(m.saved);
          line.append(m.name, clear);
          history.append(line);
        }
      }
    }
    const next = JSON.stringify([ids && [...ids], members.map(m => [m.id, m.name, m.badge, m.saved, m.sync])]);
    const chosen = selectedMembers(members, ids);
    button.hidden = !members.some(m => m.id !== 'self');
    if (signature !== next) {
      signature = next;
      if (button.hidden && menu.matches(':popover-open')) menu.hidePopover();
      menu.replaceChildren();
      let rowIndex = 0;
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
        const index = rowIndex++;
        if (badge) line.dataset.member = badge;
        line.append(input, name);
        menu.append(line);
      }
      row(all, !ids || (peersOnly && chosen.length === members.length), null);
      for (const m of members) {
        row(m.name, chosen.includes(m), m.id, m.badge);
        if (!peersOnly || !m.saved) continue;
        const info = document.createElement('div');
        info.className = 'quest-peer-saved';
        if (!m.sync) continue;
        info.textContent = '同步于 ' + m.sync;
        menu.append(info);
      }
      if (showCount) {
        const offline = chosen.filter(m => m.saved).length;
        button.textContent = chosen.length + (offline ? ' · 离线 ' + offline : '') + ' ▾';
        button.setAttribute('aria-label', '已选 ' + chosen.length + ' 名队友，查看或修改');
      } else button.textContent = (mine ? '跟踪 · ' : '') + (!ids && members.length > 1 ? all : chosen.length === 1 ? chosen[0].name : '已选 ' + chosen.length + ' 人') + ' ▾';
      button.title = label + ' · ' + chosen.map(m => (m.badge || '') + m.name + (m.sync ? ' 同步于 ' + m.sync : '')).join('、');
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
