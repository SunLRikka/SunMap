// 旧房间协议用空列表撤回共享，不能仅凭在线状态把队友列为可选成员。
export function sharingPeers(room) {
  return (room?.peers || []).filter(p => Array.isArray(room.quests?.[p.id]) && room.quests[p.id].length);
}

export function selectedMembers(members, ids) {
  if (!ids) return members;
  const selected = members.filter(m => ids.has(m.id));
  return selected.length ? selected : members.filter(m => m.id === 'self');
}

// 同一子目标可由多人共享。本机跳过只影响队友在这台设备上的可见性，不改房间快照和本人进度。
export function peerObjectiveMask(peer, skipped) {
  return new Set([...(peer.plan?.hidden || []), ...(skipped || [])]);
}

export function routeOwners(members, taskId, objectiveId) {
  return members.filter(({ options: o }) => o.checked.has(taskId) && !o.doneIds?.has(taskId)
    && !o.hiddenObjectives?.has(objectiveId));
}

// 三处入口共享同一组稳定 ID。null 包括以后加入的队友，暂时离线时保留手选 ID。
export function memberPicker(button, label, all, onChange, mine = false, tracking = { ids: mine ? new Set(['self']) : null }) {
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
    const next = JSON.stringify([ids && [...ids], members.map(m => [m.id, m.name])]);
    const chosen = selectedMembers(members, ids);
    button.hidden = !members.some(m => m.id !== 'self');
    if (signature !== next) {
      signature = next;
      if (button.hidden && menu.matches(':popover-open')) menu.hidePopover();
      menu.replaceChildren();
      function row(name, checked, change) {
        const line = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.addEventListener('change', () => {
          change(input.checked);
          signature = null;
          update(members);
          menu.querySelectorAll('input')[index]?.focus();
          onChange();
        });
        const index = menu.childElementCount;
        line.append(input, name);
        menu.append(line);
      }
      row(all, !ids, checked => {
        // 只操作「队友已接」时，不改变本人是否参与规划。
        if (!checked) tracking.ids = new Set(['self']);
        else tracking.ids = showCount && ids && !ids.has('self') ? new Set(members.map(m => m.id)) : null;
      });
      for (const m of members) row(m.name, chosen.includes(m), checked => {
        const active = new Set(ids || members.map(p => p.id));
        if (showCount && !ids) active.add('self');
        if (checked) active.add(m.id);
        else active.delete(m.id);
        tracking.ids = active.size ? active : new Set(['self']);
      });
      if (showCount) {
        button.textContent = chosen.length + ' ▾';
        button.setAttribute('aria-label', '已选 ' + chosen.length + ' 名队友，查看或修改');
      } else button.textContent = (mine ? '跟踪 · ' : '') + (!ids && members.length > 1 ? all : chosen.length === 1 ? chosen[0].name : '已选 ' + chosen.length + ' 人') + ' ▾';
      button.title = label + ' · ' + chosen.map(m => m.name).join('、');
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
