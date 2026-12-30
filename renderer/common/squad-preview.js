import { carryArt } from './item-art.js';
import { carryMembers } from './carry-members.js';
import { keyUsers } from './quest-carry-view.js';

// 预选图还可能更改。只读「本图要带」的需求，既不切图也不沿用当前地图的已带标记。
function previewRows({ keys, members }) {
  const rows = keys.map(item => ({
    ids: item.ids, names: item.names, owner: '共用钥匙',
    people: item.ids && keyUsers(members, item.ids).filter(m => m.badge)
      .map(({ badge: mark, name, fullName, color }) => ({ mark, name, fullName, color })),
    text: '共用钥匙 · ' + item.names.join(' 或 ') + (item.neededBy ? ' · 需' + item.neededBy : ''),
  }));
  for (const { name, fullName, bring, badge, color } of members) {
    for (const item of bring.items) rows.push({
      ids: [item.id], names: [item.name], count: item.count || 1,
      owner: badge ? '' : name, people: badge ? [{ mark: badge, name, fullName, color }] : null,
      text: (badge || '') + name + ' · ' + item.name + ' ×' + (item.count || 1),
    });
  }
  return rows;
}

export function previewLines(list) {
  return previewRows(list).map(row => row.text);
}

// 侧栏悬浮在地图上。按两侧收起按钮之间的空地居中，窄窗放不下时优先让出任务栏。
export function previewPlacement(w, h, carry, area = {}) {
  const pad = 10, top = Math.ceil(area.top ?? 54) + pad;
  const bottom = Math.floor(Math.min(h, area.bottom ?? h)) - pad;
  let left = Math.ceil(area.left ?? 0) + pad, right = Math.floor(area.right ?? w) - pad;
  if (right - left < 220) right = w - pad;
  if (right - left < 220) left = pad;
  const region = (x, y, width, height) => {
    const size = Math.min(width, 370);
    return { left: Math.round(x + (width - size) / 2), top: y, width: size, maxHeight: Math.min(400, height) };
  };
  const all = region(left, top, right - left, bottom - top);
  if (!carry?.width || !carry.height || carry.right <= all.left - pad ||
      carry.left >= all.left + all.width + pad || carry.bottom <= top - pad) return all;
  const below = Math.ceil(carry.bottom) + pad, beside = Math.ceil(carry.right) + pad;
  const areas = [
    region(left, top, right - left, Math.floor(carry.top) - top - pad),
    region(left, below, right - left, bottom - below),
    region(beside, top, right - beside, all.maxHeight),
    region(left, top, Math.floor(carry.left) - left - pad, all.maxHeight),
  ];
  // 别让一条又高又窄、连物品名都放不下的空隙胜过可滚动的完整清单。
  const score = r => Math.max(0, r.width) * Math.max(0, r.maxHeight) * (r.width < 220 ? 0.25 : 1);
  return areas.sort((a,b) => score(b) - score(a))[0];
}

export function mountSquadPreview(box, getList) {
  let shown, dismissed, timer, signature;
  const doc = box.ownerDocument;
  const carry = doc.getElementById('quest-carry');
  const root = doc.getElementById('map-root');
  const panels = ['quest-panel', 'legend-panel'].map(id => doc.getElementById(id));
  const questEdge = doc.getElementById('quest-edge'), legendEdge = doc.getElementById('legend-edge');
  const position = () => {
    if (box.hidden) return;
    const map = root?.getBoundingClientRect();
    // 顶部清单很长时给预选保留 140px 和上下间距，两份清单都能独立滚动。
    if (map) root.style.setProperty('--preview-carry-limit', Math.max(64, Math.floor(map.height) - 170) + 'px');
    const bounds = previewPlacement(innerWidth, innerHeight, carry?.getBoundingClientRect(), {
      top: map?.top, bottom: map?.bottom, left: questEdge?.getBoundingClientRect().right,
      right: legendEdge?.getBoundingClientRect().left,
    });
    for (const [key, value] of Object.entries(bounds)) box.style[key] = value + 'px';
  };
  const observer = new ResizeObserver(position);
  // 开合侧栏会平移顶部清单，即使尺寸不变也要重新避让。
  const moves = new MutationObserver(position);
  const hide = () => {
    clearTimeout(timer);
    observer.disconnect();
    moves.disconnect();
    root?.style.removeProperty('--preview-carry-limit');
    box.hidden = true;
    delete box.dataset.mapId;
    box.replaceChildren();
    shown = null;
  };
  return (s, invalidate = false) => {
    const p = s?.squadPreview;
    if (!p || p.id === dismissed || p.until <= Date.now() || p.mode !== s.gameMode ||
        s.raidActive || s.preflight?.until > Date.now() ||
        s.config?.squadPreview === false || s.config?.carryReminder === false) {
      if (shown) hide();
      return;
    }
    const current = shown === p.id && box.dataset.mapId === p.mapId;
    if (current && !invalidate) return;
    const list = getList(p.mapId);
    if (!list) return hide();
    const rows = previewRows(list);
    // 队友心跳和已带数量更新也会触发清单刷新，保持预览的滚动位置和已加载的图片。
    const next = JSON.stringify(rows);
    if (current && next === signature) return requestAnimationFrame(position);
    signature = next;
    const el = (tag, text) => {
      const node = doc.createElement(tag);
      if (text) node.textContent = text;
      return node;
    };
    const close = el('button', '收起');
    close.type = 'button';
    close.onclick = () => { dismissed = p.id; hide(); };
    const ul = el('ul');
    for (const row of rows) {
      const li = el('li');
      li.setAttribute('aria-label', row.text);
      const who = el('span', row.owner);
      if (row.people?.length) who.append(carryMembers(row.people));
      const items = el('span');
      items.className = 'preview-items';
      row.names.forEach((name, i) => {
        if (i) items.append(el('small', '或'));
        const item = el('span');
        if (row.ids?.[i]) item.append(carryArt(row.ids[i], name));
        item.append(name);
        items.append(item);
      });
      li.append(who, items, el('b', row.count && '×' + row.count));
      ul.append(li);
    }
    box.replaceChildren(close, el('strong', '组队预选 · ' + p.name),
      el('p', '按所选成员预览，最终以进图为准。'),
      rows.length ? ul : el('p', '当前勾选的任务暂无携带需求。'));
    box.dataset.mapId = p.mapId;
    box.hidden = false;
    for (const node of [doc.documentElement, root, ...panels, carry]) if (node) observer.observe(node);
    for (const node of [...panels, carry]) if (node) moves.observe(node, {
      attributes: true, attributeFilter: ['class', 'data-placement'],
    });
    requestAnimationFrame(position);
    shown = p.id;
    clearTimeout(timer);
    timer = setTimeout(hide, Math.max(0, p.until - Date.now()));
  };
}
