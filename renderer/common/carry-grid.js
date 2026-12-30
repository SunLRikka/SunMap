import { fleaSearchTerm, fleaCopyHint } from './flea-search.js';

// 浮层挂在 body，提示与操作都不参与任务栏的排版。一次只保留一个，重建清单时释放。
let dismiss;
export function closeCarryPopup() { dismiss?.(); }
// 楼栋来自静态简介，不随仓库和商人数据变化。报价重算期间不要闪回截短前的名称。
const buildings = new Map();

export function carryCaption(name, building) {
  if (!building || name.includes(building)) return name;
  const dorm = name.match(/^宿舍(\d+)房间钥匙$/);
  return building + ' · ' + (dorm ? dorm[1] + '钥匙' : name);
}

export function carryGridText({ names, required, who, alt, tasks }) {
  const title = names.join(' 或 ') + ' ×' + required;
  const details = [title, who?.length && '需要 · ' + who.join('、'), alt > 1 && '任选一种，共 ' + alt + ' 种'];
  return { title, details: details.filter(Boolean).join('\n'), tasks: tasks?.join('、') || '' };
}

export function carrySupplyReport(entries, required) {
  const stock = entries.filter(e => e.total > 0).sort((a,b) => b.available - a.available);
  const obtainable = entries.some(e => e.available >= required || e.obtainable);
  const summary = entries.map(e => {
    const line = [];
    if (entries.length > 1) line.push(e.name);
    if (e.total > 0) {
      line.push('仓库 ' + e.total + (e.reserved ? ' · 预留 ' + e.reserved : '') + ' · 可拿 ' + e.available);
      if (e.fir && e.total > e.fir && e.available) line.push('先拿不带勾的，保留带勾物品');
      if (e.available < required) line.push('还缺 ' + (required - e.available));
    }
    if (e.flea) line.push(e.flea);
    if (e.offers?.length) line.push(...e.offers.map(s => '• ' + s));
    else if (!(e.available >= required)) line.push('未收录可用报价，可在资料库查看来源');
    return line.join('\n');
  }).join('\n');
  return { stock, obtainable, summary };
}

// 靠近边缘时换到指针另一侧，避免提示挡住正在看的格子。
export function carryPopupPosition(x, y, width, height, vw, vh) {
  const axis = (v, size, limit) => Math.max(6, Math.min(limit - size - 6,
    v + size + 18 <= limit ? v + 12 : v - size - 12));
  return { left: axis(x, width, vw), top: axis(y, height, vh) };
}

export function carryTile(row, data, actions) {
  const { names, ids, required, taskIds } = data;
  const text = carryGridText(data);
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
  const report = document.createElement('div');
  report.className = 'carry-report';
  controls.prepend(report);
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
  const refreshBadges = [];
  for (const id of taskIds || []) {
    const task = actions.taskName(id);
    const jump = button(task, '查看来源任务 · ' + task, () => { closeCarryPopup(); actions.task(id); });
    jump.className = 'carry-task';
    // 暂停与携带无关的任务时保留物品节点，任务编号却可能变化，打开详情时再取。
    refreshBadges.push(() => {
      const { color, number } = actions.taskStyle(id);
      jump.querySelector('.quest-row-color')?.remove();
      jump.setAttribute('aria-label', '查看来源任务 · ' + (number ? number + ' 号 · ' : '') + task);
      if (!color && !number) return;
      const badge = document.createElement('span');
      badge.className = 'quest-row-color show';
      badge.style.background = color || 'var(--accent)';
      badge.dataset.number = number || '';
      jump.prepend(badge);
    });
    controls.append(jump);
    if (actions.lock) for (const [index, keyId] of ids.entries()) {
      const label = ids.length > 1 ? '定位门锁 · ' + names[index] : '定位门锁并展开任务';
      const locate = button(label, '定位门锁 · ' + task, () => { closeCarryPopup(); actions.lock(id, keyId); });
      locate.className = 'carry-lock';
      controls.append(locate);
    }
  }
  heading('物品资料');
  for (let i = 0; i < ids.length; i++) {
    controls.append(button('资料库 · ' + names[i], names[i] + '资料库', () => { closeCarryPopup(); actions.item(ids[i]); }));
    if (i) {
      alternatives[i] = button('复制 · ' + names[i], fleaCopyHint(terms[i]), e => copy(i, e));
      controls.append(alternatives[i]);
    }
  }
  const take = entry => { closeCarryPopup(); actions.stash(entry.id); };
  popup.append(info, controls);
  let pinned = false, anchor;
  const hint = () => {
    info.textContent = pinned ? text.details : text.title;
    if (pinned) {
      for (const update of refreshBadges) update();
      return;
    }
    const gestures = document.createElement('div');
    gestures.className = 'carry-gestures';
    for (const [key, action] of [['左', '复制'], ['中', actions.toggle && '已带'], ['右', '详情']]) {
      if (!action) continue;
      const press = document.createElement('kbd');
      press.textContent = key;
      gestures.append(press, action);
    }
    info.append(gestures);
  };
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
    hint();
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
  tile.dataset.itemLabel = ids[0];
  tile.dataset.tasks = text.tasks;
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
  const caption = document.createElement('span');
  caption.className = 'carry-caption';
  caption.textContent = carryCaption(names[0], buildings.get(ids[0]));
  tile.append(icon, caption);
  if (data.neededBy || data.heldBy) {
    const owners = document.createElement('span');
    owners.className = 'carry-needed';
    owners.textContent = [data.neededBy && '需' + data.neededBy, data.heldBy && (data.isKey ? '带' : '代') + data.heldBy].filter(Boolean).join(' ');
    if (data.who?.length) tile.setAttribute('aria-label', '复制 ' + names[0] + ' ×' + required + '，需要 ' + data.who.join('、'));
    tile.append(owners);
  }
  tile.append(meta);
  row.append(tile);
  tile.setAttribute('aria-description', '左键复制，Shift + 左键复制全名，右键详情' + (actions.toggle ? '，中键切换已带' : ''));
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
  const supplyControls = [];
  actions.hint(tile, ids, (text, locked, shorts, entries) => {
    for (const node of supplyControls.splice(0)) node.remove();
    shorts.forEach((short, i) => {
      if (!short) return;
      terms[i] = fleaSearchTerm({ name: names[i], short });
      if (i) {
        alternatives[i].title = fleaCopyHint(terms[i]);
        alternatives[i].setAttribute('aria-label', alternatives[i].title);
      }
    });
    const options = entries.map((entry,i) => ({ ...entry, id:ids[i], name:names[i] }));
    const { stock, obtainable, summary } = carrySupplyReport(options, required);
    report.textContent = summary || text;
    if (entries[0].building) {
      buildings.set(ids[0], entries[0].building);
      caption.textContent = carryCaption(names[0], entries[0].building);
    }
    if ((locked || entries[0].levelUnknown) && !obtainable && !stock.length) {
      const tier = document.createElement('span');
      tier.className = 'carry-tier';
      tier.textContent = entries[0].buy ? '跳蚤 ' + entries[0].buy + ' 级' : '禁售';
      row.append(tier);
      supplyControls.push(tier);
    }
    if (stock.length) {
      const first = stock[0];
      const locate = button((first.reserved ? '可拿 ' : '仓 ×') + first.available,
        first.name + ' · 仓库 ' + first.total + ' · 预留 ' + first.reserved + ' · 可拿 ' + first.available, () => take(first));
      locate.className = 'carry-stash';
      row.append(locate);
      supplyControls.push(locate);
      for (const entry of stock) {
        const takeButton = button('去仓库 · ' + (ids.length > 1 ? entry.name + ' ' : '') + '可拿 ×' + entry.available,
          '在仓库定位 ' + entry.name, () => take(entry));
        controls.append(takeButton);
        supplyControls.push(takeButton);
      }
    }
    if (popup.isConnected) position();
  }, true);
  return row;
}
