// 队长编辑的是某位队员当前授权的快照，不能从聚合的队友勾选状态反推个人进度。
export function eligiblePeers(room, taskId) {
  if (room?.status !== 'online' || !room.self?.id || room.self.id !== room.leaderId || !room.caps?.includes('quest-edit')) return [];
  return room.peers.filter(p => p.sharing?.tasks !== false && room.questGrants?.[p.id]?.rows.some(r => !taskId || r.id === taskId));
}

export function editTargets(task, edit, done) {
  const objectives = (task?.objectives || []).filter(o => o.id && (!edit.objective || edit.objective === o.id));
  if (edit.action === 'complete' || edit.action === 'reopen') {
    return edit.objective && objectives.length === 1 && done.has(edit.objective) === (edit.action === 'reopen') ? [edit.objective] : [];
  }
  return ['pause','skip','resume'].includes(edit.action) ? objectives.filter(o => !done.has(o.id)).map(o => o.id) : [];
}

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function bindLeaderQuests({dialog, buttons, getRoom, getTask, send, notify}) {
  const select = dialog.querySelector('select'), search = dialog.querySelector('input');
  const list = dialog.querySelector('.leader-tasks'), status = dialog.querySelector('[role=status]');
  const help = dialog.querySelector('.hint');
  let focused = '', signature, pending, timer, prior;

  function settle(message) {
    clearTimeout(timer);
    pending = null;
    list.inert = false;
    status.textContent = message;
  }
  async function change(grant, task, objective, action) {
    if (pending) return;
    const edit = { target:select.value, token:grant.token, task, objective, action };
    pending = edit;
    list.inert = true;
    status.textContent = '正在等待队员同步…';
    timer = setTimeout(() => settle('暂未收到队员的新进度，请核对后重试。'), 8500);
    const sent = await send(edit).catch(() => false);
    if (!sent && pending === edit) settle('队长或授权已变化，请重新选择。');
  }
  function render(force = false) {
    const room = getRoom(), people = eligiblePeers(room, focused);
    if (select.value && !people.some(p => p.id === select.value)) {
      dialog.close();
      notify('当前队员已离线或权限已变化，已停止编辑。');
      return;
    }
    if (!people.length) {
      dialog.close();
      notify('暂无授权的在线队员。请确认双方已更新，并开启任务共享和队长代改。');
      return;
    }
    const pid = select.value || people[0].id;
    const grant = room.questGrants[pid];
    const key = JSON.stringify([focused,pid,grant.token,room.canEditCompletion,people.map(p => [p.id,p.nick])]);
    if (!force && key === signature) return;
    signature = key;
    if (pending && (pending.target !== pid || pending.token !== grant.token)) {
      settle(pending.target === pid ? '已收到队员最新进度' : '队员授权已变化');
    }
    select.replaceChildren(...people.map(p => new Option(
      people.some(other => other.id !== p.id && other.nick === p.nick) ? p.nick + ' · ' + p.id.slice(-5) : p.nick, p.id)));
    select.value = pid;
    help.textContent = '本局参与影响队员当前地图的路线和携带清单。暂停多局会保留到恢复参与。' +
      (room.canEditCompletion ? '勾选完成会写入队员的子目标进度。' : '');
    const query = search.value.trim().toLowerCase();
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(el => el.dataset.task));
    const scroll = list.scrollTop;
    const frag = document.createDocumentFragment();
    for (const row of grant.rows) {
      if (focused && focused !== row.id) continue;
      const task = getTask(row.id);
      if (!task?.objectives?.length || (query && ![task.name,...task.objectives.map(o => o.text)].some(s => s?.toLowerCase().includes(query)))) continue;
      const section = node('details'), head = node('summary');
      section.dataset.task = row.id;
      section.open = !!focused || !!query || expanded.has(row.id);
      head.append(node('strong',task.name || row.id));
      const done = new Set(row.done), paused = new Set(row.pause), skipped = new Set(row.skip);
      const open = task.objectives.filter(o => o.id && !done.has(o.id));
      function controls(line, objective, ids) {
        const controls = node('div', '', 'leader-controls');
        controls.onclick = e => e.stopPropagation();
        const addToggle = (label, checked, mixed, yes, no) => {
          const wrap = node('label'), input = node('input');
          input.type = 'checkbox';
          input.checked = checked;
          input.indeterminate = mixed;
          input.dataset.action = checked ? no : yes;
          input.onchange = () => {
            const action = input.checked ? yes : no;
            input.checked = checked;
            input.indeterminate = mixed;
            void change(grant, row.id, objective, action);
          };
          wrap.append(input,label);
          controls.append(wrap);
        };
        if (ids.length) {
          const active = ids.filter(id => !paused.has(id) && !skipped.has(id)).length;
          addToggle('本局参与',active === ids.length,active > 0 && active < ids.length,'resume','skip');
          const held = ids.every(id => paused.has(id));
          const button = node('button', held ? '恢复参与' : '暂停多局');
          button.type = 'button';
          button.onclick = () => change(grant,row.id,objective,held ? 'resume' : 'pause');
          controls.append(button);
        } else if (!objective || !room.canEditCompletion) controls.append(node('span','已完成'));
        if (objective && room.canEditCompletion) addToggle('完成',done.has(objective),false,'complete','reopen');
        line.append(controls);
      }
      controls(head,'',open.map(o => o.id));
      section.append(head);
      for (const o of task.objectives) {
        if (!o.id) continue;
        const line = node('div','','leader-objective');
        line.dataset.objective = o.id;
        line.append(node('span',o.text || '子目标 ' + (section.childElementCount)));
        controls(line,o.id,done.has(o.id) ? [] : [o.id]);
        section.append(line);
      }
      frag.append(section);
    }
    if (!frag.childNodes.length) frag.append(node('p','没有匹配的任务'));
    list.replaceChildren(frag);
    list.scrollTop = scroll;
  }
  function open(task = '', peer = '') {
    focused = task;
    search.value = '';
    search.hidden = !!task;
    select.replaceChildren(new Option('',peer));
    settle('');
    dialog.showModal();
    render(true);
    list.scrollTop = 0;
  }
  select.onchange = () => { settle(''); list.scrollTop = 0; render(true); };
  search.oninput = () => render(true);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclose = () => { if (!dialog.open) { settle(''); list.replaceChildren(); } };
  for (const b of buttons) b.onclick = e => { e.stopPropagation(); open(); };
  function sync() {
    const room = getRoom(), peers = eligiblePeers(room);
    const current = JSON.stringify(peers.map(p => [p.id,room.questGrants[p.id].token]));
    if (current !== prior) {
      prior = current;
      for (const b of buttons) b.hidden = !peers.length;
      for (const b of document.querySelectorAll('[data-leader-task]')) b.hidden = !eligiblePeers(room,b.dataset.leaderTask).length;
    }
    if (dialog.open) render();
  }
  sync();
  return { open, sync };
}
