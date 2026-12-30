import { fleaSearchTerm, fleaCopyHint } from './flea-search.js';

// 浮层挂在 body，提示与操作都不参与任务栏的排版。一次只保留一个，重建清单时释放。
let dismiss;
export function closeCarryPopup() { dismiss?.(); }

export function carryGridTip({ names, required, tasks, who, alt }, flea) {
  return [names.join(' 或 ') + ' ×' + required, flea || '跳蚤等级未收录',
    who?.length && '需要 · ' + who.join('、'), alt > 1 && alt + ' 种同类任选一种',
    tasks?.length && '任务 · ' + tasks.join('、')].filter(Boolean).join('\n');
}

// 靠近边缘时换到指针另一侧，避免提示挡住正在看的格子。
export function carryPopupPosition(x, y, width, height, vw, vh) {
  const axis = (v, size, limit) => Math.max(6, Math.min(limit - size - 6,
    v + size + 18 <= limit ? v + 12 : v - size - 12));
  return { left: axis(x, width, vw), top: axis(y, height, vh) };
}

export function carryTile(row, data, actions) {
  const { names, ids, required, taskIds } = data;
  const terms = names.map(name => fleaSearchTerm({ name }));
  const alternatives = [];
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
  if (actions.skip) {
    const skip = button('本局不参与', '本局跳过我需要此物品的目标，保留已接和任务进度', () => {
      closeCarryPopup();
      actions.skip();
    });
    skip.className = 'carry-skip';
    controls.append(skip);
  }
  const heading = text => {
    const title = document.createElement('strong');
    title.textContent = text;
    controls.append(title);
  };
  if (taskIds?.length) heading('来源任务');
  for (const id of taskIds || []) {
    const task = actions.taskName(id);
    const jump = button(task, '查看来源任务 · ' + task, () => { closeCarryPopup(); actions.task(id); });
    jump.className = 'carry-task';
    const { color, number } = actions.taskStyle(id);
    if (color || number) {
      const badge = document.createElement('span');
      badge.className = 'quest-row-color show';
      badge.style.background = color || 'var(--accent)';
      badge.dataset.number = number || '';
      if (number) jump.setAttribute('aria-label', '查看来源任务 · ' + number + ' 号 · ' + task);
      jump.prepend(badge);
    }
    controls.append(jump);
  }
  heading('物品资料');
  for (let i = 0; i < ids.length; i++) {
    controls.append(button('资料库 · ' + names[i], names[i] + '资料库', () => { closeCarryPopup(); actions.item(ids[i]); }));
    if (i) {
      alternatives[i] = button('复制 · ' + names[i], fleaCopyHint(terms[i]), e => copy(i, e));
      controls.append(alternatives[i]);
    }
  }
  const stock = data.stock || [];
  const take = entry => { closeCarryPopup(); actions.stash(entry.id); };
  for (const entry of stock) {
    controls.append(button('去仓库拿 · ' + (ids.length > 1 ? entry.name + ' ' : '') + '×' + entry.total,
      '在仓库定位 ' + entry.name, () => take(entry)));
  }
  popup.append(info, controls);
  let pinned = false, access, anchor;
  const hint = () => carryGridTip(pinned ? { ...data, tasks: [] } : data, access) +
    (pinned ? '' : '\n' + gesture);
  function position(event) {
    if (event?.clientX || event?.clientY) anchor = { x: event.clientX, y: event.clientY };
    if (!anchor) {
      const rect = tile.getBoundingClientRect();
      anchor = { x: rect.right, y: rect.top };
    }
    const { left, top } = carryPopupPosition(anchor.x, anchor.y, popup.offsetWidth, popup.offsetHeight, innerWidth, innerHeight);
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
  }
  function show(menu = false, event) {
    if (pinned && !menu) return;
    if (!popup.isConnected) {
      closeCarryPopup();
      const abort = new AbortController();
      const opts = { capture: true, signal: abort.signal };
      dismiss = () => {
        abort.abort();
        popup.remove();
        pinned = false;
        anchor = null;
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
    position(event);
  }
  async function copy(index, event) {
    const name = event.shiftKey ? names[index] : terms[index];
    closeCarryPopup();
    try { await navigator.clipboard.writeText(name); }
    catch { actions.toast('复制失败 · ' + name); return; }
    actions.toast('已复制 · ' + name);
  }
  const tile = button('', '复制 ' + names[0] + ' ×' + required, e => copy(0, e));
  tile.className = 'qcarry-chip';
  tile.dataset.tasks = data.tasks?.join('、') || '';
  const icon = document.createElement('img');
  icon.alt = names[0];
  const base = 'app://data/item-icons/' + encodeURIComponent(ids[0]);
  icon.onerror = () => { icon.onerror = null; icon.src = base + '-icon.webp'; };
  icon.src = base + '-grid.webp';
  const count = document.createElement('b');
  count.textContent = '×' + required;
  const meta = document.createElement('span');
  meta.className = 'carry-meta';
  meta.append(count);
  if (data.neededBy) {
    const owners = document.createElement('span');
    owners.className = 'carry-needed';
    owners.textContent = '需' + data.neededBy;
    meta.append(owners);
    tile.setAttribute('aria-label', '复制 ' + names[0] + ' ×' + required + '，需要 ' + data.who.join('、'));
  }
  const caption = document.createElement('span');
  caption.className = 'carry-caption';
  caption.textContent = names[0];
  tile.append(icon, caption, meta);
  row.append(tile);
  if (stock.length) {
    const first = stock[0];
    const locate = button('仓 ×' + first.total, '去仓库拿 ' + first.name + ' ×' + first.total, () => take(first));
    locate.className = 'carry-stash';
    row.append(locate);
  }
  const instructions = () => (stock.length ? '仓库有 ' + stock.map(s => s.name + ' ×' + s.total).join('、') + ' · 点「仓」定位\n' : '') +
    fleaCopyHint(terms[0]) +
    (actions.toggle ? '\n中键切换已带 · 右键详情' : '\n右键查看队友需求');
  let gesture = instructions();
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
  row.onpointerenter = event => { if (!document.querySelector('.carry-pop.interactive')) show(false, event); };
  row.onpointermove = event => { if (!pinned && popup.isConnected) position(event); };
  row.onpointerleave = () => { if (!pinned && popup.isConnected) closeCarryPopup(); };
  row.oncontextmenu = event => { event.preventDefault(); show(true, event); };
  tile.onfocus = () => show();
  tile.onblur = () => { if (popup.isConnected && !pinned) closeCarryPopup(); };
  actions.hint(tile, ids, (text, locked, shorts) => {
    shorts.forEach((short, i) => {
      if (!short) return;
      terms[i] = fleaSearchTerm({ name: names[i], short });
      if (!i) caption.textContent = short;
      if (i) {
        alternatives[i].title = fleaCopyHint(terms[i]);
        alternatives[i].setAttribute('aria-label', alternatives[i].title);
      }
    });
    gesture = instructions();
    tile.setAttribute('aria-description', gesture);
    access = text;
    tile.classList.toggle('locked', locked);
    if (popup.isConnected) { info.textContent = hint(); position(); }
  }, true);
  return row;
}
