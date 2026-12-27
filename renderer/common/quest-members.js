// 旧房间协议用空列表撤回共享，不能仅凭在线状态把队友列为可选成员。
export function sharingPeers(room) {
  return (room?.peers || []).filter(p => Array.isArray(room.quests?.[p.id]) && room.quests[p.id].length);
}

export function selectedMembers(members, ids) {
  if (!ids) return members;
  const selected = members.filter(m => ids.has(m.id));
  return selected.length ? selected : members.filter(m => m.id === 'self');
}

export function routeOwners(members, taskId, objectiveId) {
  return members.filter(({ options: o }) => o.checked.has(taskId) && !o.doneIds?.has(taskId)
    && !o.hiddenObjectives?.has(objectiveId));
}

// null 跟随全队，手选时只保留仍在共享的 ID。弹层使用顶层，避免被任务栏滚动容器裁掉。
export function memberPicker(button, label, all, onChange, mine = false) {
  let ids = mine ? new Set(['self']) : null;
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
    const next = JSON.stringify(members.map(m => [m.id, m.name]));
    if (ids && !mine) {
      ids = new Set(selectedMembers(members, ids).map(m => m.id));
      if (!ids.size) ids = null;
    }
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
      row(all, !ids, () => { ids = null; });
      for (const m of members) row(m.name, !!ids?.has(m.id), checked => {
        const active = new Set(ids);
        if (checked) active.add(m.id);
        else active.delete(m.id);
        ids = active.size ? active : null;
      });
      button.textContent = (mine ? '跟踪 · ' : '') + (!ids && members.length > 1 ? all : chosen.length === 1 ? chosen[0].name : '已选 ' + chosen.length + ' 人') + ' ▾';
      button.title = label + ' · ' + chosen.map(m => m.name).join('、');
    }
    return chosen;
  }
  // 路线早于房间重连恢复。尚未上线的成员不参与计算，等其再次共享后再按原 ID 选中。
  update.selection = () => ids && [...ids];
  update.restore = saved => {
    ids = saved === null ? null : new Set(saved || ['self']);
    signature = null;
  };
  return update;
}
