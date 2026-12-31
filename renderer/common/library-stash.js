import { categorySubset, categoryTreeHtml, categoryView, restoreCategoryView } from './item-categories.js';
import { stashArtHtml, wireStashArt } from './stash-art.js';
import { queryTokens, matchText } from './item-search.js';
import { traderPortraitUrl } from './mascot-portraits.js';
import * as flea from './flea-market.js';
const { fleaProfit, feeSourcesHtml } = flea.default || globalThis.AquaFleaMarket;

const position = s => '第 ' + (s.y + 1) + ' 行 ' + (s.x + 1) + ' 列';
const key = (index, s) => [index, s.x, s.y].join(':');
const shot = v => '图 ' + (v.frames?.join('、') || (v.frame + (v.last > v.frame ? '–' + v.last : '')));

export function stashModel(snapshot, query, itemById) {
  const { layout, stashRows, saleStatus } = snapshot;
  const positions = new Map(), boxes = new Map(), views = [];
  const stock = new Map(stashRows.map(row => [row.id, row]));
  let stashes = 0, cases = 0;
  for (const [index, v] of (layout?.views || []).entries()) {
    const label = v.kind === 'container' ? '容器 ' + ++cases : '仓库 ' + ++stashes;
    const outer = boxes.get(layout.links?.[index]);
    const title = [outer?.row.name, v.tag || outer?.s.tag].filter(Boolean).join(' · ');
    const name = title ? label + ' · ' + title : label;
    views.push({ ...v, name });
    for (const s of v.slots) {
      const row = stock.get(s.id);
      if (!row) continue;
      if (!positions.has(s.id)) positions.set(s.id, []);
      const spot = { index, s, name, key: key(index, s) };
      positions.get(s.id).push(spot);
      if (v.kind === 'stash' && row.container) boxes.set(spot.key, { ...spot, row });
    }
  }
  const q = queryTokens(query);
  const rows = stashRows.map(row => {
    const spots = positions.get(row.id) || [];
    const item = itemById(row.id) || row;
    const canSell = saleStatus === 'ready' && !row.customKeep && !!row.canSell;
    const reason = canSell ? '任务和藏身处暂无需求' : row.keepReason || (saleStatus === 'off' ? '卖出建议已关闭' : '需求资料不足');
    const keepLabels = row.customKeep && Array.isArray(row.keepLabels) ? row.keepLabels.filter(v => typeof v === 'string' && v) : [];
    const matches = matchText([row.name, ...keepLabels, item?.short, item?.nameEn, row.id, row.keyDetails?.building,
      ...(row.keyDetails?.maps || []), ...spots.flatMap(p => [p.name,p.s.tag,boxes.get(layout?.links?.[p.index])?.s.tag])].join(' '), q);
    const observed = spots.reduce((n, p) => n + p.s.count, 0);
    return { ...row, keepLabels, spots, observed, item, matches, canSell, reason };
  });
  rows.sort((a, b) => (snapshot.sellFirst ? Number(b.canSell) - Number(a.canSell) : 0) ||
    b.subtotal - a.subtotal || a.name.localeCompare(b.name, 'zh'));
  return { rows, views, boxes };
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const number = n => Number(n || 0).toLocaleString('zh-CN');
const rub = n => number(n) + ' ₽';
const sum = rows => rub(rows.reduce((n,r) => n + r.subtotal, 0));
const reason = r => r.canSell ? (r.traderId ? '卖给' : '') + (r.source || '可卖') :
  r.customKeep ? r.keepLabels.join(' · ') || '自定义保留' : r.keepReason === '任务' && r.keepDetails?.length ? r.keepDetails[0] : r.keepReason || '';
const spotName = p => p.s.tag || p.name;
const cashText = n => Number(n).toLocaleString('en-US').replace(/,/g, ' ');

const fleaPortrait = `<svg class="stash-portrait stash-flea" viewBox="0 0 32 32" aria-hidden="true">
  <circle cx="16" cy="16" r="16" fill="#214343"/>
  <path d="M7 15v10h18V15M12 25v-7h5v7M20 18h2v2h-2z" stroke="#dcf4e9" stroke-width="1.6" fill="none"/>
  <path d="M7 7h18l3 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" fill="#8bd6bb"/>
</svg>`;

function vendorSelection(trader, traders) {
  const ids = [...traders.keys(), 'flea'];
  // 换库存后缺失的商人只在本次显示中忽略，不把临时回退写进筛选偏好。
  const requested = Array.isArray(trader) ? trader : trader === 'direct' ? [...traders.keys()] : trader ? [trader] : ids;
  const available = requested.filter(id => traders.has(id) || id === 'flea');
  const active = new Set(requested.length && !available.length ? ids : available);
  function preset() {
    if (active.size === ids.length) return '';
    if (!active.size) return [];
    if (!active.has('flea') && active.size === traders.size) return 'direct';
    if (active.size === 1) return active.values().next().value;
    return [...active];
  }
  const saved = Array.isArray(trader) || available.length < requested.length ? preset() : trader;
  const value = Array.isArray(saved) ? (saved.length ? 'multi' : 'none') : saved;
  return { active, value, toggle(id) {
    if (active.has(id)) active.delete(id);
    else active.add(id);
    return preset();
  } };
}

export function stashClassPath(row, depth) {
  const path = row.handbookPath?.map(node => node.name) || [row.types?.includes('keys') ? '钥匙' : '其他物品'];
  if (!row.handbookPath && path[0] === '钥匙') {
    // 旧库存找不到手册分类时，仍可按已收录锁位查找。
    path.splice(1, Infinity, row.keyDetails?.maps.join(' / ') || '未收录锁位', row.keyDetails?.building || '其他建筑');
  }
  path.length = Math.min(depth,path.length);
  return path;
}

export function orderStashRows(rows, order, unit, positionOf, depth) {
  const price = row => unit ? row.unitPrice : row.subtotal;
  return [...rows].sort((a,b) =>
    (depth ? positionOf(a) - positionOf(b) : 0) ||
    (order === 'sell' ? Number(b.canSell) - Number(a.canSell) : 0) ||
    Number(!price(a)) - Number(!price(b)) ||
    ((price(b) || 0) - (price(a) || 0)) * (order === 'asc' ? -1 : 1) ||
    a.name.localeCompare(b.name, 'zh'));
}

function groupedCards(rows, card, depth, folded, parents = []) {
  const groups = new Map();
  for (const r of rows) {
    const key = stashClassPath(r, depth)[parents.length];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups].map(([key,list]) => {
    if (!key) return list.map(card).join('');
    const path = [...parents,key], id = JSON.stringify(path);
    return `<details class="stash-section" data-section="${esc(id)}" ${folded.has(id) ? '' : 'open'}>
      <summary>${esc(key)} · ${list.length}<span>${sum(list)}</span></summary>${groupedCards(list,card,depth,folded,path)}</details>`;
  }).join('');
}

function placeCase(box, left, top) {
  const toolbar = box.closest('.stash-panel').querySelector('.stash-grid-tools');
  const minTop = Math.min(toolbar.getBoundingClientRect().bottom + 4, innerHeight - box.offsetHeight);
  box.style.left = Math.max(0, Math.min(left, innerWidth - box.offsetWidth)) + 'px';
  box.style.top = Math.max(0, minTop, Math.min(top, innerHeight - box.offsetHeight)) + 'px';
}

function dragCase(box) {
  const title = box.querySelector('.case-title');
  title.onpointerdown = e => {
    if (e.button || e.target.closest('button')) return;
    const x = e.clientX - box.offsetLeft, y = e.clientY - box.offsetTop;
    title.setPointerCapture(e.pointerId);
    title.onpointermove = move => placeCase(box, move.clientX - x, move.clientY - y);
    title.onlostpointercapture = () => { title.onpointermove = null; };
  };
}

export function slotBadge(row, slot) {
  if (row.activeNeeds?.length && (!row.activeFirOnly || slot.fir)) return 'task';
  return slot.fir ? 'fir' : '';
}

function checkMark(badge) {
  if (!badge) return '';
  const label = badge === 'task' ? '已接任务需要' : '战局带出或制作';
  return `<svg class="stash-check ${badge}" viewBox="0 0 20 18" role="img" aria-label="${label}">
    <circle cx="8.5" cy="9" r="7.2" stroke-width="1.55"/><path d="M4 8.5 8.3 13 18 2" stroke-width="2.6"/></svg>`;
}

function profitHtml(row) {
  const params = row.fleaParams;
  if (!params) return '';
  const peak = fleaProfit(params.base, params.traderPrice, params.intelligence, params.management);
  if (!peak) return '';
  const gain = peak.gain == null ? '' : peak.gain === 0 ? '与商人回收持平' :
    '比商人回收' + (peak.gain > 0 ? '多得 ' : '少得 ') + rub(Math.abs(peak.gain));
  return `<details class="stash-profit"><summary>手续费试算</summary>
    ${feeSourcesHtml(params.intelligence, params.management)}
    <div><b>${row.conditionText ? '满耐久单件' : '单件'}理论最高到手</b><strong>${rub(peak.net)}</strong></div>
    <div><span>对应挂价 ${rub(peak.price)}</span><span>手续费 ${rub(peak.fee)}（减免 ${number(peak.discount)}%）</span></div>
    ${gain ? '<div>' + gain + '</div>' : ''}
    <small>${params.blocked ? '<b>' + esc(params.blocked) + '。</b>' : ''}假设按此挂价成交，仅扣手续费，未含成本，不计入仓库估值。</small>
  </details>`;
}

export function stashDetailsHtml(row, views, time) {
  const positions = row.spots.map(p => `<button data-spot="${p.key}">${esc(spotName(p))} · ${shot(views[p.index])} · ${position(p.s)} ×${p.s.count}${p.s.condition ? ' · ' + esc(p.s.condition.current + '/' + p.s.condition.max) : ''}${p.s.fir ? ' ✓' : ''}</button>`);
  const mismatch = row.observed !== row.total && positions.length;
  const changed = row.spots.some(p => p.s.recorded !== row.total || p.s.uncertain);
  const keyInfo = row.keyDetails;
  const locks = keyInfo?.locks.map((lock,i) =>
    `<button data-door="${i}">定位 ${esc(lock.mapName)} · ${esc(keyInfo.building || lock.lockTypeText)} ${i+1} ↗</button>` +
    (lock.nearby.length ? '<small>门边 5 米内的高价值散物候选 · ' + esc(lock.nearby.join('、')) + '（未确认房间归属）</small>' : '')).join('');
  return `<form method="dialog"><button aria-label="关闭明细">关闭</button></form>
    <h2>${esc(row.name)}</h2><p>库存 ${row.total}　战局中发现 ${row.fir}　${row.conditionText ? '折合均价' : '单价'} ${rub(row.unitPrice)}</p>
    ${row.conditionText ? '<p>剩余耐久　'+esc(row.conditionText)+'</p>' : ''}
    <p>${esc(row.source)} · ${esc(row.saleNote)}</p>
    ${profitHtml(row)}
    <p>${esc(row.reason)}${row.reserved ? ' · 需预留 ' + row.reserved + (row.reservedFir ? '（其中带√ ' + row.reservedFir + '）' : '') : ''}</p>
    ${row.keepDetails?.filter(d => d !== row.reason).map(d => '<div>' + esc(d) + '</div>').join('') || ''}
    ${row.activeNeeds?.length ? '<p>已接任务 · ' + esc(row.activeNeeds.join('、')) + '</p>' : ''}
    ${keyInfo ? `<p>关联开锁任务 · ${esc(keyInfo.related.join('、') || '未收录')}</p>
      <div class="stash-positions">${locks || '未收录可靠的门锁坐标'}</div><p><button data-key-info>钥匙资料 ↗</button></p>` : ''}
    ${mismatch ? `<p>截图合计 ${row.observed} 件，可能重复或有变动。以核对后的 ${row.total} 件为准。</p>` : ''}
    ${changed ? '<p>有数量调整或识别不确定的位置，请在游戏内核对。</p>' : ''}
    <div class="stash-positions">${positions.join('') || '未记录位置，可重新截图识别。'}</div>
    ${positions.length ? `<p>上次识别　${esc(new Date(time).toLocaleString('zh-CN'))}</p>
    <small>行列从截图左上完整格起算。空格可能未识别，✓ 表示战局带出或制作。</small>` : ''}`;
}

export function createStashView({ host, notify, link, keep, copy, detail, setQuery, gotoDoor }) {
  let filter = 'all', selected = '', pos = '', batch = '', size = 62, base = -1, opened = -1;
  let trader = '', category = '', restore = null, searchAll = false;
  let unit = localStorage.getItem('stash.price') === 'unit';
  const savedDepth = localStorage.getItem('stash.depth');
  let depth = ['0','1','2','3'].includes(savedDepth) ? Number(savedDepth) : 2;
  let labelFilter = '', order = localStorage.getItem('stash.order');
  const folded = new Set();
  function boundCase() {
    const box = host.querySelector('.stash-case');
    if (box?.style.left) placeCase(box, box.offsetLeft, box.offsetTop);
  }
  window.addEventListener('resize', boundCase);
  return function render(snapshot, query, target, revealHidden = false) {
    const { mode, layout, saleStatus, stashBalances: cash, filters: saved, saveFilters } = snapshot;
    const { rows, views, boxes } = stashModel(snapshot, query, () => null);
    const tree = snapshot.tree && categorySubset(snapshot.tree, rows);
    const rank = new Map();
    const collect = nodes => nodes.forEach(n=>{ rank.set(n.id, rank.size); collect(n.children); });
    if (tree) {
      collect(tree.roots);
      for (const row of rows) row.handbookPath = snapshot.tree.paths.get(row.id);
    }
    const byId = new Map(rows.map(row => [row.id,row]));
    const links = layout?.links || {};
    const attached = new Map(Object.entries(links).map(([i,slot]) => [slot, Number(i)]));
    const parent = i => boxes.get(links[i]);
    const nextBatch = mode + '/' + (layout?.time || 0);
    const changed = nextBatch !== batch;
    if (changed) {
      batch = nextBatch;
      labelFilter = '';
      trader = saved?.stashTrader || ''; category = saved?.stashCategory || ''; restore = null;
      searchAll = false;
      filter = saved?.stashFilter || 'all';
      selected = pos = '';
      base = views.findIndex(v => v.kind === 'stash');
      opened = base < 0 && views.length ? 0 : -1;
    }
    function switchTo(index) {
      if (views[index]?.kind === 'container') {
        opened = index;
        base = parent(index)?.index ?? base;
      } else { base = index; opened = -1; }
    }
    const locate = spot => {
      pos = spot?.key || '';
      if (spot) switchTo(spot.index);
      else opened = -1;
    };
    if (target) {
      restore = null;
      filter = 'all'; searchAll = false;
      category = ''; selected = target;
      const spots = byId.get(target)?.spots;
      locate(spots?.find(p => parent(p.index) || views[p.index].kind === 'stash') || spots?.[0]);
      if (!spots) notify('当前模式库存里没有这件物品');
    }
    const sell = rows.filter(r => r.canSell);
    const filters = [['all','全部',rows],['sell','推荐卖出',sell],['keep','保留',rows.filter(r => r.keepReason)],
      ['custom','自定义保留',rows.filter(r => r.customKeep)],['missing','未定位',rows.filter(r => !r.spots.length)]];
    const traders = new Map(sell.filter(r => r.traderId).map(r => [r.traderId,r.source]));
    if (!filters.some(([id]) => id === filter)) filter = 'all';
    const channels = vendorSelection(trader, traders);
    // 跨筛选查找只在输入关键词时生效。清空搜索框后回到原分类和出售对象，不覆盖各模式的偏好。
    const labels = [...new Set(rows.flatMap(row => row.keepLabels))].sort((a,b)=>a.localeCompare(b,'zh'));
    if (labelFilter && labelFilter !== '-' && !labels.includes(labelFilter.slice(1))) labelFilter = '';
    const all = searchAll && !!query?.trim();
    const activeFilter = all ? 'all' : filter;
    const node = all ? null : tree?.nodes.get(category);
    const matches = filters.find(f => f[0] === activeFilter)[2].filter(r => activeFilter !== 'custom' || !labelFilter ||
      (labelFilter === '-' ? !r.keepLabels.length : r.keepLabels.includes(labelFilter.slice(1)))).filter(r => r.matches && (!node || node.items.has(r.id)) &&
      (activeFilter !== 'sell' || channels.active.has(r.traderId || 'flea')));
    const visible = new Set(matches.map(r => r.id));
    if (!visible.has(selected)) selected = pos = '';
    const tabs = filters.map(([id,name,list]) => `<button data-filter="${id}" aria-pressed="${id === activeFilter}">${name} ${list.length}</button>`).join('');
    const portrait = r => {
      if (!r.traderId) return fleaPortrait;
      const url = traderPortraitUrl(r?.traderSlug);
      return url ? '<img class="stash-portrait" alt="" src="' + url + '">' : '';
    };
    const vendors = activeFilter === 'sell' ? [...traders, ['flea','跳蚤市场']].map(([id, name]) => {
      const art = id === 'flea' ? fleaPortrait : portrait(sell.find(r => r.traderId === id));
      return '<button type="button" data-vendor="'+esc(id)+'" title="'+esc(name)+'" aria-label="'+esc(name)+
        '" aria-pressed="'+channels.active.has(id)+'">'+(art || esc(name || id))+'</button>';
    }).join('') : '';
    const card = r => {
      return `<button class="stash-card" data-item-id="${esc(r.id)}" title="单击定位 · 右键明细">
        ${stashArtHtml({ id:r.id, grid:r.icon, icon:r.icon })}
        <span><strong data-name title="复制物品名">${esc(r.name)}</strong> ×${r.total}<small class="${r.canSell ? 'stash-sale' : ''}">${r.canSell ? portrait(r) : ''}${esc(reason(r))}</small></span>
        <span title="${esc(r.saleNote)}">${r.unitPrice ? rub(unit ? r.unitPrice : r.subtotal) : '—'}</span></button>`;
    };
    const positionOf = r => rank.get(r.handbookPath?.[Math.min(depth,r.handbookPath.length)-1]?.id) ?? Infinity;
    const sorting = ['asc','desc','sell'].includes(order) ? order : snapshot.sellFirst ? 'sell' : 'desc';
    const sorted = orderStashRows(matches, sorting, unit, positionOf, depth);
    const cards = depth ? groupedCards(sorted,card,depth,folded) : sorted.map(card).join('');
    const categoryMenu = tree ? categoryTreeHtml(tree, node?.id || '', esc) : '';
    const groups = `<select class="stash-depth" aria-label="仓库分组">
      ${['直接散开','按大类合并','按子类合并','精细分类'].map((s,i) => `<option value="${i}" ${depth === i ? 'selected' : ''}>${s}</option>`).join('')}
      </select>`;
    const tagSelect = activeFilter === 'custom' ? `<select class="stash-label-filter" aria-label="保留标签">
      <option value="">全部标签</option><option value="-" ${labelFilter === '-' ? 'selected' : ''}>未设标签</option>
      ${labels.map(v=>`<option value="+${esc(v)}" ${labelFilter === '+'+v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : '';
    const controls = activeFilter === 'sell' ? `<label class="stash-channel">推荐卖给 <select class="stash-trader" aria-label="推荐出售对象">
      <option value="" ${channels.value === '' ? 'selected' : ''}>全部</option>
      <option value="flea" ${channels.value === 'flea' ? 'selected' : ''}>跳蚤市场（${sell.filter(r=>!r.traderId).length}）</option>
      <option value="direct" ${channels.value === 'direct' ? 'selected' : ''}>仅商人</option>
      ${[...traders].map(([id,name]) => `<option value="${esc(id)}" ${channels.value === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}
      <option value="none" ${channels.value === 'none' ? 'selected' : ''}>全不选</option>
      ${channels.value === 'multi' ? '<option value="multi" selected disabled>已选 '+channels.active.size+' 个渠道</option>' : ''}</select></label>` : '';
    function grid(index) {
      const v = views[index];
      if (!v) return `<p class="empty">${rows.length ? '没有仓库格子记录，截图识别后可定位物品。' : '点击「截图识别」录入仓库。'}</p>`;
      const cells = v.slots.map(s => {
        const r = byId.get(s.id);
        if (!r) return '';
        const id = key(index,s), box = boxes.has(id);
        const dim = !visible.has(s.id) && id !== links[opened];
        const badge = slotBadge(r,s);
        const durability = s.condition ? esc(s.condition.current + '/' + s.condition.max) : '';
        const hint = [r.name, durability, s.fir && '战局带出或制作', badge === 'task' && '任务 · ' + r.activeNeeds.join('、'),
          r.canSell && '推荐卖出', r.customKeep && '自定义保留', box && '双击打开'].filter(Boolean).join('　');
        return `<button class="stash-slot${r.canSell ? ' sell' : ''}${dim ? ' dim' : ''}${id === links[opened] ? ' parent' : ''}"
          data-pos="${id}" data-item-id="${esc(s.id)}" title="${esc(hint)}"
          style="grid-column:${s.x+1}/span ${s.w};grid-row:${s.y+1}/span ${s.h}">
          ${stashArtHtml(r,s)}<small data-item-label="${esc(r.id)}">${esc(r.short || r.name)}</small>
          ${s.tag ? `<em>${esc(s.tag)}</em>` : ''}
          ${r.canSell ? '<span class="stash-sell">卖</span>' : r.customKeep ? '<span class="stash-retain">留</span>' : ''}
          ${checkMark(badge)}${s.uncertain || s.count > 1 ? '<b>' + (s.uncertain ? '?' : '×' + s.count) + '</b>' : durability ? '<b class="stash-condition">' + durability + '</b>' : ''}</button>`;
      }).join('');
      return `<div class="stash-scroll" data-index="${index}"><div class="stash-grid" style="--cols:${v.cols};--rows:${v.rows}">${cells}</div></div>`;
    }
    function caseWindow() {
      if (opened < 0) return '';
      const box = parent(opened);
      const options = [...boxes].filter(([id]) => !attached.has(id) || attached.get(id) === opened)
        .map(([id,p]) => `<option value="${id}" ${id === links[opened] ? 'selected' : ''}>${esc(p.s.tag || p.row.name)} · ${esc(p.name)} · ${position(p.s)}</option>`).join('');
      return `<aside class="stash-case" role="dialog" aria-label="容器物品">
        <div class="case-title"><strong>${esc(box?.row.name || '容器')}</strong><span>${esc(views[opened].tag || box?.s.tag || views[opened].name)}</span>
        <button data-close-case aria-label="关闭容器">×</button></div>
        <div class="case-tools">${box ? '<button data-parent>定位外箱</button>' : ''}
        <select class="stash-bind" aria-label="手动关联外箱"><option value="">${box ? '解除关联' : '手动关联外箱'}</option>${options}</select></div>
        ${grid(opened)}</aside>`;
    }
    const options = views.map((v,i) => `<option value="${i}" ${i === (opened >= 0 ? opened : base) ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
    const scroll = new Map([...host.querySelectorAll('.stash-scroll')].map(el => [el.dataset.index,[el.scrollLeft,el.scrollTop]]));
    const previous = host.querySelector('.stash-cards')?.scrollTop || 0;
    const previousTree = changed ? null : categoryView(host.querySelector('#f-category'));
    const oldBox = !changed && host.querySelector('.stash-case');
    const offset = oldBox?.style?.left && [oldBox.offsetLeft, oldBox.offsetTop];
    const openDetails = !changed && !target && selected && host.querySelector('.stash-details[open]');
    host.style.setProperty('--cell',size + 'px');
    const left = `<aside class="stash-catalog" aria-label="仓库分类">
      <div class="stash-search-tools">
        <label title="输入关键词时跨分类、出售状态和商人查找"><input type="checkbox" data-search-all ${searchAll ? 'checked' : ''}>搜索全部</label>
        <button type="button" data-clear-filters>清空筛选</button>
      </div>
      ${categoryMenu || '<p class="empty">暂无分类</p>'}</aside>
      <div class="stash-left"><div class="stash-tabs">${tabs}</div>
      <div class="stash-sort"><span>匹配 ${matches.length} 种</span>${groups}${tagSelect}${controls}${restore ? '<button data-restore>还原筛选</button>' : ''}
      <label>价格 <select class="stash-price"><option value="total">总价</option><option value="unit" ${unit ? 'selected' : ''}>单价</option></select></label>
      <select class="stash-order" aria-label="物品排序">
      ${[['desc','从贵到便宜'],['asc','从便宜到贵'],['sell','可卖优先']].map(([key,name])=>
        `<option value="${key}" ${key===sorting?'selected':''}>${name}</option>`).join('')}</select></div>
      ${vendors ? '<div class="stash-vendors">'+vendors+'</div>' : ''}
      <div class="stash-info"></div>
      <div class="stash-cards">${cards || '<p class="empty">没有符合条件的物品</p>'}</div></div>`;
    // 右侧点到筛掉的物品只重建左边，外箱留在鼠标下才能接到第二击。
    if (revealHidden) {
      host.querySelector('.stash-results').innerHTML = left;
      for (const node of host.querySelectorAll('.stash-slot.dim')) node.classList.remove('dim');
    } else host.innerHTML = `<section class="stash-panel">
      <div class="stash-tools"><b>物资估值　${sum(rows)}</b>
      <span>${saleStatus === 'ready' ? '可卖　' + sum(sell) : saleStatus === 'off' ? '卖出建议已关闭' : '暂缺需求资料'}</span>
      <div class="stash-legend">${checkMark('fir')} 战局 / 制作 ${checkMark('task')} 任务所需</div>
      ${cash ? `<small class="stash-money">₽ ${cashText(cash.rub)}　€ ${cashText(cash.eur)}　$ ${cashText(cash.usd)}</small>` : ''}</div>
      <div class="stash-layout"><div class="stash-results">${left}</div>
      <div class="stash-right"><div class="stash-grid-tools">
      ${options ? `<select class="stash-view" aria-label="切换仓库或容器">${options}</select>
      <label>格子 <input type="range" min="36" max="96" step="2" value="${size}" aria-label="格子大小"></label>` : ''}
      </div>${grid(base)}</div></div>${caseWindow()}<dialog class="stash-details"></dialog></section>`;
    wireStashArt(host);
    const panel = host.querySelector('.stash-panel');
    const cardsBox = panel.querySelector('.stash-cards');
    const modal = panel.querySelector('dialog');
    restoreCategoryView(panel.querySelector('#f-category'), previousTree);
    for (const section of cardsBox.querySelectorAll('[data-section]')) {
      section.ontoggle = () => {
        if (!section.isConnected) return;
        if (section.open) folded.delete(section.dataset.section);
        else folded.add(section.dataset.section);
      };
    }
    const box = panel.querySelector('.stash-case');
    if (box && !revealHidden) {
      if (offset) placeCase(box, ...offset);
      dragCase(box);
    }
    if (!changed) {
      cardsBox.scrollTop = previous;
      for (const el of panel.querySelectorAll('.stash-scroll')) el.scrollTo(...(scroll.get(el.dataset.index) || [0,0]));
    }
    // 格子选中时只更新操作栏和高亮。重建格子会吞掉第二次点击。
    function select(reveal = false) {
      const row = byId.get(selected);
      const info = panel.querySelector('.stash-info');
      info.innerHTML = row ? `<strong title="${esc(row.name)}">${esc(row.name)} ×${row.total}</strong>
        <button data-keep aria-pressed="${!!row.customKeep}">${row.customKeep ? '取消自定义保留' : '自定义保留'}</button>
        ${row.customKeep ? '<button data-tags>标签</button>' : ''}
        <button data-copy title="Shift + 单击复制全名">复制搜索词</button>
        <button data-detail>明细</button>` : '<small>选中物品查看明细 · 双击容器打开</small>';
      for (const node of panel.querySelectorAll('[data-item-id]')) {
        const active = node.dataset.itemId === selected;
        node.setAttribute('aria-pressed', String(active));
        node.classList.toggle('focused', active && node.dataset.pos === pos);
      }
      if (reveal) {
        revealCard();
        for (const el of panel.querySelectorAll('.stash-slot.parent,.stash-slot.focused')) el.scrollIntoView({block:'center',inline:'center'});
      }
    }
    function revealCard() {
      const card = panel.querySelector('.stash-card[aria-pressed=true]');
      for (let section = card?.closest('details'); section; section = section.parentElement.closest('details')) section.open = true;
      card?.scrollIntoView({block:'nearest'});
    }
    function showDetails(row) {
      modal.innerHTML = stashDetailsHtml(row,views,layout?.time) +
        `<p><button data-library>物品资料 ↗</button> <button data-inspect-item="${esc(row.id)}">原版详情</button></p>`;
      if (row.customKeep) {
        const editor = document.createElement('form');
        editor.className = 'stash-labels';
        editor.innerHTML = `<label>保留标签<input name="tags" maxlength="408" placeholder="例如　日常补给，留给队友" value="${esc(row.keepLabels.join('，'))}"></label>
          <button type="submit">保存标签</button><small>多个标签用逗号隔开，留空只保留物品。</small>
          <div>${labels.map(v => `<button type="button" data-tag="${esc(v)}">${esc(v)}</button>`).join('')}</div>`;
        const input = editor.elements.tags;
        const read = () => [...new Set(input.value.split(/[,，、]/u).map(v=>v.trim()).filter(Boolean))];
        function syncTags() {
          const current = read();
          for (const b of editor.querySelectorAll('[data-tag]')) b.setAttribute('aria-pressed', String(current.includes(b.dataset.tag)));
        }
        input.oninput = syncTags;
        editor.onclick = e => {
          const tag = e.target.closest('[data-tag]')?.dataset.tag;
          if (!tag) return;
          const tags = read();
          input.value = (tags.includes(tag) ? tags.filter(v=>v!==tag) : [...tags,tag]).join('，');
          syncTags();
        };
        editor.onsubmit = async e => {
          e.preventDefault();
          const tags = read();
          if (tags.length > 12 || tags.some(s=>s.length>32)) return notify('最多 12 个标签，每个最多 32 个字符');
          if (await keep({ mode, itemId:row.id, keep:true, labels:tags }) !== false) modal.close();
        };
        syncTags();
        modal.querySelector('h2').after(editor);
      }
      modal.showModal();
    }
    select(!revealHidden && (!!target || !!pos));
    if (revealHidden) revealCard();
    const draw = () => render(snapshot,query);
    const changeTrader = value => {
      trader = value;
      saveFilters?.({ stashTrader: trader });
      draw(); host.querySelector('.stash-cards').scrollTop = 0;
    };
    const close = () => { opened = -1; selected = pos = ''; draw(); };
    function openBox(slot) {
      if (!boxes.has(slot)) return;
      if (!attached.has(slot)) return notify('尚未关联。请在上方选择容器截图，手动关联外箱。');
      switchTo(attached.get(slot));
      selected = pos = '';
      draw();
    }
    panel.ondblclick = e => openBox(e.target.closest('[data-pos]')?.dataset.pos);
    panel.oncontextmenu = e => {
      const target = e.target.closest('[data-item-id]');
      if (!target) return;
      e.preventDefault();
      selected = target.dataset.itemId;
      pos = target.dataset.pos || '';
      select();
      showDetails(byId.get(selected));
    };
    panel.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset, row = byId.get(selected);
      if ('vendor' in d) {
        changeTrader(channels.toggle(d.vendor));
      } else if ('clearFilters' in d) {
        filter = 'all'; labelFilter = ''; trader = category = selected = pos = ''; restore = null; searchAll = false;
        saveFilters?.({ stashCategory:'', stashFilter:'all', stashTrader:'' });
        setQuery('');
        render(snapshot, '');
        host.querySelector('.stash-cards').scrollTop = 0;
      } else if ('category' in d) {
        e.preventDefault();
        category = d.category; restore = null; searchAll = false;
        saveFilters?.({ stashCategory: category });
        draw();
        host.querySelector('.stash-cards').scrollTop = 0;
      } else if ('restore' in d && restore) {
        const prev = restore;
        restore = null;
        filter = prev.filter; trader = prev.trader; category = prev.category; searchAll = prev.searchAll;
        selected = prev.selected; pos = prev.pos;
        setQuery(prev.query);
        render(snapshot, prev.query);
        host.querySelector('.stash-cards').scrollTop = prev.scroll;
      } else if (d.filter) {
        restore = null; searchAll = false;
        filter = d.filter; selected = pos = '';
        saveFilters?.({ stashFilter: filter });
        draw();
        host.querySelector('.stash-cards').scrollTop = 0;
      } else if (d.spot) {
        modal.close();
        locate(row.spots.find(p => p.key === d.spot)); draw();
      } else if (d.itemId) {
        if (!d.pos && e.target.closest('.stash-art')) return detail(d.itemId);
        if (!d.pos && e.target.closest('[data-name]')) return copy(byId.get(d.itemId), true);
        if (d.pos && boxes.has(d.pos) && e.detail === 0 && e.isTrusted) return openBox(d.pos);
        if (d.pos && !visible.has(d.itemId)) {
          restore ||= { filter, trader, category, query, selected, pos, searchAll, scroll: cardsBox.scrollTop };
          filter = 'all'; trader = ''; category = ''; selected = d.itemId; pos = d.pos;
          setQuery('');
          render(snapshot, '', undefined, true);
          return;
        }
        selected = d.itemId;
        if (!d.pos) { locate(byId.get(selected).spots[0]); draw(); }
        else {
          pos = d.pos;
          select();
          revealCard();
        }
      } else if ('closeCase' in d) close();
      else if ('parent' in d) {
        const p = parent(opened);
        selected = p.row.id; locate(p); draw();
      } else if ('keep' in d) keep({ mode, itemId:selected, keep:!row.customKeep });
      else if ('copy' in d) copy(row, e.shiftKey);
      else if ('library' in d) detail(selected);
      else if ('keyInfo' in d) detail(selected, 'keys');
      else if ('door' in d) gotoDoor(row, row.keyDetails.locks[Number(d.door)]);
      else if ('tags' in d) { showDetails(row); modal.querySelector('input[name=tags]')?.focus(); }
      else if ('detail' in d) showDetails(row);
    };
    panel.onchange = e => {
      if (e.target.matches('[data-search-all]')) {
        searchAll = e.target.checked;
        draw(); host.querySelector('.stash-cards').scrollTop = 0;
      }
      if (e.target.matches('.stash-view')) { switchTo(Number(e.target.value)); selected = pos = ''; draw(); }
      if (e.target.matches('.stash-bind')) link({ mode, time: layout.time, view:opened, slot:e.target.value });
      if (e.target.matches('.stash-price')) {
        unit = e.target.value === 'unit'; localStorage.setItem('stash.price', e.target.value); draw();
      }
      if (e.target.matches('.stash-label-filter')) {
        labelFilter = e.target.value;
        draw(); host.querySelector('.stash-cards').scrollTop = 0;
      }
      if (e.target.matches('.stash-order')) {
        order = e.target.value; localStorage.setItem('stash.order', order);
        draw(); host.querySelector('.stash-cards').scrollTop = 0;
      }
      if (e.target.matches('.stash-depth')) {
        depth = Number(e.target.value); localStorage.setItem('stash.depth', e.target.value); draw(); host.querySelector('.stash-cards').scrollTop = 0;
      }
      if (e.target.matches('.stash-trader')) {
        changeTrader(e.target.value === 'none' ? [] : e.target.value);
      }
    };
    panel.oninput = e => {
      if (e.target.type !== 'range') return;
      size = Number(e.target.value);
      host.style.setProperty('--cell',size + 'px');
      boundCase();
    };
    if (openDetails) panel.querySelector('[data-detail]')?.click();
  };
}
