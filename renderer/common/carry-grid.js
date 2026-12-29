// 浮层挂在 body，提示与操作都不参与任务栏的排版。一次只保留一个，重建清单时释放。
let dismiss;
export function closeCarryPopup() { dismiss?.(); }

export function carryGridTip({ names, required, tasks, who, alt }, flea) {
  return [names.join(' 或 ') + ' ×' + required, flea || '跳蚤等级未收录',
    who?.length && '需要 · ' + who.join('、'), alt > 1 && alt + ' 种同类任选一种',
    tasks?.length && '任务 · ' + tasks.join('、')].filter(Boolean).join('\n');
}

export function carryTile(row, data, actions) {
  const { names, ids, required, taskIds } = data;
  const button = (text, label, handler) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    if (text) b.title = label;
    b.onclick = handler;
    return b;
  };
  const popup = document.createElement('div');
  popup.className = 'carry-pop';
  const info = document.createElement('div');
  const controls = document.createElement('div');
  controls.className = 'carry-actions';
  controls.append(...row.childNodes);
  for (let i = 0; i < ids.length; i++) {
    controls.append(button('资料库 · ' + names[i], names[i] + '资料库', () => { closeCarryPopup(); actions.item(ids[i]); }));
    if (i) controls.append(button('复制 · ' + names[i], '复制' + names[i], () => copy(names[i])));
  }
  for (const id of taskIds || []) {
    const task = actions.taskName(id);
    controls.append(button(task, '查看来源任务 · ' + task, () => { closeCarryPopup(); actions.task(id); }));
  }
  popup.append(info, controls);
  let pinned = false, access;
  const hint = () => carryGridTip(pinned ? { ...data, tasks: [] } : data, access) +
    (pinned ? '' : '\n' + gesture);
  function show(menu = false) {
    if (pinned && !menu) return;
    if (!popup.isConnected) {
      closeCarryPopup();
      const abort = new AbortController();
      const opts = { capture: true, signal: abort.signal };
      dismiss = () => {
        abort.abort();
        popup.remove();
        pinned = false;
        dismiss = null;
      };
      document.addEventListener('pointerdown', e => {
        if (!popup.contains(e.target) && !row.contains(e.target)) closeCarryPopup();
      }, opts);
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCarryPopup(); }, opts);
      window.addEventListener('resize', closeCarryPopup, opts);
      document.addEventListener('scroll', e => { if (!popup.contains(e.target)) closeCarryPopup(); }, opts);
      document.body.append(popup);
    }
    pinned = menu;
    popup.classList.toggle('interactive', menu);
    popup.setAttribute('role', menu ? 'group' : 'tooltip');
    info.textContent = hint();
    const anchor = row.closest('#qcarry-body').getBoundingClientRect();
    popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 8, anchor.right + 10)) + 'px';
    popup.style.bottom = Math.max(8, Math.min(innerHeight - popup.offsetHeight - 8, innerHeight - anchor.bottom)) + 'px';
  }
  async function copy(name) {
    closeCarryPopup();
    try { await navigator.clipboard.writeText(name); }
    catch { actions.toast('复制失败 · ' + name); return; }
    actions.toast('已复制 · ' + name);
  }
  const tile = button('', '复制 ' + names[0] + ' ×' + required, () => copy(names[0]));
  tile.className = 'qcarry-chip';
  tile.dataset.tasks = data.tasks?.join('、') || '';
  const icon = document.createElement('img');
  icon.alt = names[0];
  const base = 'app://data/item-icons/' + encodeURIComponent(ids[0]);
  icon.onerror = () => { icon.onerror = null; icon.src = base + '-icon.webp'; };
  icon.src = base + '-grid.webp';
  const count = document.createElement('b');
  count.textContent = '×' + required;
  tile.append(icon, count);
  row.append(tile);
  const gesture = actions.toggle ? '左键复制 · 中键切换已带 · 右键详情' : '左键复制 · 右键查看队友需求';
  tile.setAttribute('aria-description', gesture);
  tile.setAttribute('aria-haspopup', 'true');
  // 按下就阻止 Chromium 自动滚动，松开只处理一次。
  tile.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
  tile.onauxclick = e => {
    if (e.button !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    closeCarryPopup();
    if (actions.toggle) actions.toggle();
    else actions.toast('队友的清单 · 右键可查看代带选项');
  };
  row.onpointerenter = () => { if (!document.querySelector('.carry-pop.interactive')) show(); };
  row.onpointerleave = () => { if (!pinned && popup.isConnected) closeCarryPopup(); };
  row.oncontextmenu = event => { event.preventDefault(); show(true); };
  tile.onfocus = () => show();
  tile.onblur = () => { if (popup.isConnected && !pinned) closeCarryPopup(); };
  actions.hint(tile, ids[0], (text, locked) => {
    access = text;
    tile.classList.toggle('locked', locked);
    if (popup.isConnected) info.textContent = hint();
  });
  return row;
}
