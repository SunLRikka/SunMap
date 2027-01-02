import { categorySubset, categoryTreeHtml, categoryView, restoreCategoryView, categoryDepth, categoryDepthHtml, categoryGroups } from './item-categories.js';
import { profileIcon } from './profile-icons.js';
import { stashArtHtml, wireStashArt } from './stash-art.js';
import { queryTokens, matchText } from './item-search.js';
import { traderPortraitUrl } from './mascot-portraits.js';
import { showItemEffects } from './item-effects.js';
import { pointAtItem } from './item-pointer.js';
import { stashMoney } from './stash-money.js';
import { refreshNode, refreshDetailBody } from './library-refresh.js';

const key = (index, s) => [index, s.x, s.y].join(':');

export function stashModel(snapshot, query, itemById) {
  const { layout, stashRows, saleStatus } = snapshot;
  const positions = new Map(), boxes = new Map(), views = [];
  const stock = new Map(stashRows.map(row => [row.id, row]));
  let stashes = 0, cases = 0;
  // 手动导入时容器截图可以先于仓库。先按稳定格位建立外箱索引，再从关联关系取图和标签。
  for (const [index,v] of (layout?.views || []).entries()) {
    if (v.kind !== 'stash') continue;
    for (const s of v.slots) {
      const row = stock.get(s.id);
      if (row?.container) boxes.set(key(index,s), { index,s,row,key:key(index,s) });
    }
  }
  for (const [index,v] of (layout?.views || []).entries()) {
    const label = v.kind === 'container' ? '容器 ' + ++cases : '仓库 ' + ++stashes;
    const outer = boxes.get(layout.links?.[index]);
    const container = outer?.row || (v.containerId && (stock.get(v.containerId) || itemById(v.containerId) || {id:v.containerId}));
    const tag = v.tag || outer?.s.tag;
    const name = tag || container?.name || label;
    views.push({ ...v, name, tag, container });
    for (const s of v.slots) {
      const row = stock.get(s.id);
      if (!row) continue;
      if (!positions.has(s.id)) positions.set(s.id, []);
      const spot = { index, s, name, container, key: key(index, s) };
      positions.get(s.id).push(spot);
    }
  }
  const q = queryTokens(query);
  const rows = stashRows.map(row => {
    const spots = positions.get(row.id) || [];
    const item = itemById(row.id) || row;
    const canSell = saleStatus === 'ready' && !row.customKeep && !row.craftMaterial && !row.barterMaterial && !!row.canSell;
    const reason = canSell ? '任务和藏身处暂无需求' : row.keepReason || (row.craftMaterial ? '配方材料' : row.barterMaterial ? '交换材料' :
      saleStatus === 'off' ? '卖出建议已关闭' : '需求资料不足');
    const keepLabels = row.customKeep && Array.isArray(row.keepLabels) ? row.keepLabels.filter(v => typeof v === 'string' && v) : [];
    const uses = row.taskMaterials?.flatMap(r=>[r.name,...r.needs.map(n=>n.name)]) || [];
    const matches = matchText([row.name, ...uses, ...keepLabels, item?.short, item?.nameEn, row.id, row.keyDetails?.building,
      ...(row.keyDetails?.maps || []), ...spots.flatMap(p => [p.name,p.container?.name,p.s.tag,boxes.get(layout?.links?.[p.index])?.s.tag])].join(' '), q);
    const observed = spots.reduce((n, p) => n + p.s.count, 0);
    return { ...row, keepLabels, spots, observed, item, matches, canSell, reason,
      valuation:row.subtotal, unitPrice:row.currentPrice ?? row.unitPrice, subtotal:row.currentTotal ?? row.subtotal };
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
  r.customKeep ? r.keepLabels.join(' · ') || '自定义保留' : r.keepReason === '任务' && r.keepDetails?.length ? r.keepDetails[0] : r.reason;

const fleaPortrait = '<span class="stash-portrait stash-flea">' + profileIcon('flea') + '</span>';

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

function groupedCards(groups, card, folded) {
  return groups.map(({node,rows,children}) => {
    const content = children.length ? groupedCards(children,card,folded) : rows.map(card).join('');
    if (!node) return content;
    return `<details class="stash-section" data-section="${esc(node.id)}" ${folded.has(node.id) ? '' : 'open'}>
      <summary>${esc(node.name)} · ${rows.length}<span>${sum(rows)}</span></summary>${content}</details>`;
  }).join('');
}

// 价格变化会打乱排序。只移动同一物品的原节点，不能让旧行在鼠标下换成另一件物品。
// 格子按位置和物品双重匹配，同一把钥匙可能在多个位置各有一把。
export function refreshStashRows(host, next) {
  const keyOf = el => el.dataset.section ? 'section:' + el.dataset.section : el.dataset.itemId
    ? (el.dataset.pos || 'item') + ':' + el.dataset.itemId : el.tagName;
  const nodes = [...next.children];
  const keep = new Set(nodes.map(keyOf));
  const old = new Map();
  for (const node of [...host.children]) {
    const id = keyOf(node);
    if (keep.has(id)) old.set(id, node);
    else node.remove();
  }
  let cursor = host.firstElementChild;
  for (const fresh of nodes) {
    const id = keyOf(fresh);
    const node = old.get(id);
    if (node) {
      if (node.dataset.section) refreshStashRows(node, fresh);
      else refreshNode(node, fresh);
    }
    if (node === cursor) cursor = cursor.nextElementSibling;
    else host.insertBefore(node || fresh, cursor);
  }
}

function refreshStashPanel(panel, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const next = template.content.firstElementChild;
  // 右键明细、拖动中的容器和操作栏各自有临时状态，不参与外壳替换。
  for (const selector of ['.stash-tools', '.stash-catalog', '.stash-tabs', '.stash-sort', '.stash-vendors',
    '.stash-grid-tools', '.case-title', '.case-tools']) {
    const current = panel.querySelector(selector), fresh = next.querySelector(selector);
    if (current && fresh) refreshNode(current, fresh);
    else if (current) current.remove();
    else if (fresh && selector === '.stash-vendors') panel.querySelector('.stash-info').before(fresh);
  }
  refreshStashRows(panel.querySelector('.stash-cards'), next.querySelector('.stash-cards'));
  for (const grid of next.querySelectorAll('.stash-grid')) {
    const index = grid.parentElement.dataset.index;
    const old = panel.querySelector(`.stash-scroll[data-index="${index}"] .stash-grid`);
    if (old) refreshStashRows(old, grid);
  }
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

function vendorPortrait(row) {
  const url = traderPortraitUrl(row.traderSlug);
  return url ? '<img class="stash-portrait" alt="" src="' + url + '">' : '';
}

function unlockBadge(flea) {
  if (!flea?.level) return '';
  return `<span class="stash-unlock ${flea.unlocked ? '' : 'locked'}">Lv ${flea.level}${flea.unlocked ? ' 已解锁' : flea.locked ? ' 解锁' : ' · 等级待核对'}</span>`;
}

function quotesHtml(row) {
  const f = row.flea;
  if (!f) return '';
  const dealer = row.vendorPrice ? vendorPortrait(row) + esc(row.vendorName) + ' 回收' : '商人回收';
  return `<div class="stash-quotes">
    <div>${dealer}<strong>${row.vendorPrice ? rub(row.vendorPrice) : '暂无报价'}</strong></div>
    <div>${fleaPortrait}跳蚤市场 ${unlockBadge(f)}<strong>${f.price ? rub(f.price) : esc(f.unavailable)}</strong></div>
    ${f.price ? `<div class="stash-net">${f.fee != null ? '手续费 ' + rub(f.fee) + '<strong>净价 ' + rub(f.net) + '</strong>' : '手续费待核对'}</div>` : ''}
    ${row.currentPrice && row.futurePrice > row.currentPrice ? '<div class="stash-gain">解锁后按现价每件可多得 ' + rub(row.futurePrice - row.currentPrice) + '</div>' : ''}
    ${row.conditionText ? '<small>以上为整件报价，当前均价按余量估算。</small>' : ''}
  </div>`;
}

function materialLinks(row) {
  const links = (row.taskMaterials || []).map(route=>{
    const action = route.kind==='craft' ? '制作' : '交换';
    const task = route.needs.map(n=>{
      const name = n.taskId ? '<button data-task="'+esc(n.taskId)+'">'+esc(n.name)+' ↗</button>' : esc(n.name);
      return '<div>'+name+(n.carry?' · 进图要带':'')+' · 缺 '+n.missing+(n.fir?' √':'')+
        (route.needs.length>1?' · 单独补齐需 '+Math.ceil(n.missing/route.yield)+' 次':'')+'</div>';
    }).join('');
    const units = Number((route.count*route.batches).toFixed(3));
    return '<section><button data-recipe="'+esc(route.recipeId)+'" data-kind="'+route.kind+'">'+action+'配方 ↗</button> '+
      '<span data-item-copy="'+esc(route.name)+'">'+esc(route.name)+'</span> ×'+route.yield+' / 次'+
      '<small>'+action+' '+route.batches+' 次需本材料 ×'+units+'</small>'+task+'</section>';
  });
  for (const favorite of row.craftNeeds || []) {
    if (row.taskMaterials?.some(r=>r.kind==='craft' && r.recipeId===favorite.recipeId)) continue;
    links.push('<section><button data-recipe="'+esc(favorite.recipeId)+'" data-kind="craft">收藏配方 ↗</button> '+
      '<span data-item-copy="'+esc(favorite.name)+'">'+esc(favorite.name)+'</span> · 每次需 ×'+favorite.count+'</section>');
  }
  return links.length ? '<div class="stash-materials">'+links.join('')+'</div>' : '';
}

export function stashDetailsHtml(row) {
  const positions = row.spots.map(p => `<button data-spot="${p.key}" data-hint="${esc(p.container?.name || p.name)}">
    ${p.container ? stashArtHtml(p.container) : ''}<span>${esc(p.s.tag || p.name)}</span>
    <small>×${p.s.count}${p.s.condition ? ' · ' + esc(p.s.condition.current + '/' + p.s.condition.max) : ''}${p.s.fir ? ' ✓' : ''}</small>定位 ↗</button>`);
  const mismatch = row.observed !== row.total && positions.length;
  const changed = row.spots.some(p => p.s.recorded != null && p.s.recorded !== row.total || p.s.uncertain);
  const keyInfo = row.keyDetails;
  const locks = keyInfo?.locks.map((lock,i) =>
    `<button data-door="${i}">定位 ${esc(lock.mapName)} · ${esc(keyInfo.building || lock.lockTypeText)} ${i+1} ↗</button>` +
    (lock.nearby.length ? '<small>门边 5 米内的高价值散物候选 · ' + esc(lock.nearby.join('、')) + '（未确认房间归属）</small>' : '')).join('');
  return `<form method="dialog"><button aria-label="关闭明细">关闭</button></form>
    <h2 data-item-copy="${esc(row.name)}">${esc(row.name)}</h2><div class="stash-detail-body"><p>库存 ${row.total}　战局中发现 ${row.fir}　${row.conditionText ? '当前均价' : '当前单价'} ${row.unitPrice ? rub(row.unitPrice) : '—'}</p>
    ${row.conditionText ? '<p>剩余耐久　'+esc(row.conditionText)+'</p>' : ''}
    ${quotesHtml(row)}
    <div class="stash-effects"></div>
    ${row.canSell || !row.reason ? '' : `<p>${esc(row.reason)}${row.reserved ? ' · 需预留 ' + row.reserved + (row.reservedFir ? '（其中带√ ' + row.reservedFir + '）' : '') : ''}</p>`}
    ${materialLinks(row)}
    ${row.keepDetails?.filter(d => d !== row.reason && !(row.craftNeeds?.length && d.startsWith('制作「'))).map(d => '<div>' + esc(d) + '</div>').join('') || ''}
    ${row.activeNeeds?.length ? '<p>已接任务 · ' + esc(row.activeNeeds.join('、')) + '</p>' : ''}
    ${keyInfo ? `${keyInfo.related.length ? '<p>关联开锁任务 · ' + esc(keyInfo.related.join('、')) + '</p>' : ''}
      <div class="stash-positions">${locks || '未收录可靠的门锁坐标'}</div><p><button data-key-info>钥匙资料 ↗</button></p>` : ''}
    ${mismatch ? `<p>截图合计 ${row.observed} 件，可能重复或有变动。以核对后的 ${row.total} 件为准。</p>` : ''}
    ${changed ? '<p>有数量调整或识别不确定的位置，请在游戏内核对。</p>' : ''}
    <div class="stash-positions">${positions.join('') || '未记录位置，可重新截图识别。'}</div></div>`;
}

export function createStashView({ host, notify, link, keep, copy, detail, task, setQuery, gotoDoor, companion = () => false, jumpZoom = () => false }) {
  let filter = 'all', selected = '', pos = '', batch = '', size = 62, base = -1, opened = -1;
  let trader = '', category = '', restore = null, searchAll = false;
  let unit = localStorage.getItem('stash.price') === 'unit';
  const savedDepth = localStorage.getItem('stash.depth');
  let depth = categoryDepth(savedDepth);
  let labelFilter = '', order = localStorage.getItem('stash.order');
  const folded = new Set();
  function boundCase() {
    const box = host.querySelector('.stash-case');
    if (box?.style.left) placeCase(box, box.offsetLeft, box.offsetTop);
  }
  window.addEventListener('resize', boundCase);
  return function render(snapshot, query, target, { revealHidden = false, point = false, refresh = false } = {}) {
    const { mode, layout, saleStatus, stashBalances: cash, filters: saved, saveFilters } = snapshot;
    const { rows, views, boxes } = stashModel(snapshot, query, () => null);
    const tree = snapshot.tree && categorySubset(snapshot.tree, rows);
    const byId = new Map(rows.map(row => [row.id,row]));
    const links = layout?.links || {};
    const attached = new Map(Object.entries(links).map(([i,slot]) => [slot, Number(i)]));
    const parent = i => boxes.get(links[i]);
    const nextBatch = mode + '/' + (layout?.time || 0);
    const changed = nextBatch !== batch;
    const patch = refresh && !changed && !target && host.querySelector('.stash-panel');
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
    const filters = [['all','全部',rows],['sell','推荐卖出',sell],['keep','保留',rows.filter(r => r.keepReason || r.craftMaterial || r.barterMaterial)],
      ['craft','配方材料',rows.filter(r => r.craftMaterial === true || r.craftNeeds?.length)],
      ['barter','交换材料',rows.filter(r=>r.barterMaterial)],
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
    if (!visible.has(selected) && !(patch && byId.has(selected) && patch.querySelector('.stash-details[open]'))) selected = pos = '';
    const tabs = filters.map(([id,name,list]) => `<button data-filter="${id}" aria-pressed="${id === activeFilter}">${name} ${list.length}</button>`).join('');
    const portrait = r => r.traderId ? vendorPortrait(r) : fleaPortrait;
    const vendors = activeFilter === 'sell' ? [...traders, ['flea','跳蚤市场']].map(([id, name]) => {
      const art = id === 'flea' ? fleaPortrait : portrait(sell.find(r => r.traderId === id));
      return '<button type="button" data-vendor="'+esc(id)+'" data-hint="'+esc(name)+'" aria-label="'+esc(name)+
        '" aria-pressed="'+channels.active.has(id)+'">'+(art || esc(name || id))+'</button>';
    }).join('') : '';
    const card = r => {
      const price = unit ? r.unitPrice : r.subtotal;
      const future = unit ? r.futurePrice : r.futureTotal;
      const showFuture = r.flea?.locked && future > price;
      const links = [r.craftMaterial || r.craftNeeds?.length ? '配方材料' : '', r.barterMaterial ? '交换材料' : ''].filter(Boolean);
      const materials = links.length && (r.taskMaterials?.length || r.craftNeeds?.length);
      return `<button class="stash-card" data-item-id="${esc(r.id)}" aria-pressed="${r.id === selected}" data-hint="${esc(r.name)} · 单击定位 · 右键明细">
        ${stashArtHtml({ id:r.id, grid:r.icon, icon:r.icon })}
        <span class="stash-caption"><span><strong data-name data-hint="复制物品名 · ${esc(r.name)}">${esc(r.name)}</strong> ×${r.total}</span>
          ${materials ? '<small data-materials data-hint="'+esc(reason(r)+' · 查看配方与任务需求')+'">'+
            esc([r.customKeep && reason(r), ...links].filter(Boolean).join(' · '))+' ↗</small>' :
            '<small class="'+(r.canSell ? 'stash-sale' : '')+'">'+(r.canSell ? portrait(r) : '')+esc(reason(r))+'</small>'}</span>
        <span class="stash-amount" data-hint="${esc([r.source, showFuture && '跳蚤解锁后按当前净价估算'].filter(Boolean).join(' · '))}">
          <b>${price ? rub(price) : '—'}</b>
          ${showFuture ? `<small>Lv ${r.flea.level}　${rub(future)}</small>` : ''}</span></button>`;
    };
    const sorting = ['asc','desc','sell'].includes(order) ? order : snapshot.sellFirst ? 'sell' : 'desc';
    const sorted = orderStashRows(matches, sorting, unit);
    const fallbackPath = row => stashClassPath(row,depth).map((name,i,path) => ({ id:JSON.stringify(path.slice(0,i+1)), name }));
    const cards = groupedCards(categoryGroups(snapshot.tree,sorted,depth,undefined,fallbackPath),card,folded);
    const categoryMenu = tree ? categoryTreeHtml(tree, node?.id || '', esc) : '';
    const groups = categoryDepthHtml(depth,'stash');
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
        const hint = [r.name, s.tag, durability, s.count > 1 && '×' + s.count, s.fir && '战局带出或制作',
          badge === 'task' && '任务 · ' + r.activeNeeds.join('、'), reason(r),
          box && (attached.has(id) ? '双击打开' : '尚未关联容器')].filter(Boolean).join('　');
        return `<button class="stash-slot${r.canSell ? ' sell' : ''}${dim ? ' dim' : ''}${id === links[opened] ? ' parent' : ''}${s.id === selected && id === pos ? ' focused' : ''}" aria-pressed="${s.id === selected}"
          data-pos="${id}" data-item-id="${esc(s.id)}" data-hint="${esc(hint)}" aria-label="${esc(hint)}"
          style="grid-column:${s.x+1}/span ${s.w};grid-row:${s.y+1}/span ${s.h}">
          ${stashArtHtml(r,s,!box && !r.container)}<small data-item-label="${esc(r.id)}" data-item-copy="${esc(r.name)}">${esc(r.short || r.name)}</small>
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
        .map(([id,p],i) => `<option value="${id}" ${id === links[opened] ? 'selected' : ''}>${esc(p.s.tag || p.row.name + ' ' + (i+1))}</option>`).join('');
      const container = views[opened].container;
      return `<aside class="stash-case" role="dialog" aria-label="容器物品">
        <div class="case-title" data-hint="${esc(container?.name || views[opened].name)}">${container ? stashArtHtml(container) : ''}
        <strong>${esc(views[opened].name)}</strong>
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
    if (!patch) host.style.setProperty('--cell',size + 'px');
    const left = `<aside class="stash-catalog" aria-label="仓库分类">
      <div class="stash-search-tools">
        <label data-hint="输入关键词时跨分类、出售状态和商人查找"><input type="checkbox" data-search-all ${searchAll ? 'checked' : ''}>搜索全部</label>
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
    } else {
      const html = `<section class="stash-panel">
      <div class="stash-tools"><b data-hint="按稳定参考价估算，列表按当前可卖价显示">物资估值　${rub(rows.reduce((n,r)=>n+r.valuation,0))}</b>
      <span>${saleStatus === 'ready' ? '可卖　' + sum(sell) : saleStatus === 'off' ? '卖出建议已关闭' : '暂缺需求资料'}</span>
      <div class="stash-legend">${checkMark('fir')} 战局 / 制作 ${checkMark('task')} 任务所需</div>
      ${stashMoney(cash)}</div>
      <div class="stash-layout"><div class="stash-results">${left}</div>
      <div class="stash-right"><div class="stash-grid-tools">
      ${options ? `${views[opened]?.container ? stashArtHtml(views[opened].container) : ''}<select class="stash-view" aria-label="切换仓库或容器">${options}</select>
      <label>格子 <input type="range" min="36" max="96" step="2" value="${size}" aria-label="格子大小"></label>` : ''}
      </div>${grid(base)}</div></div>${caseWindow()}<dialog class="stash-details"></dialog></section>`;
      if (patch) refreshStashPanel(patch, html);
      else host.innerHTML = html;
    }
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
    if (box && !revealHidden && !patch) {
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
      const html = row ? `<strong data-item-copy="${esc(row.name)}">${esc(row.name)} ×${row.total}</strong>
        <button data-keep aria-pressed="${!!row.customKeep}">${row.customKeep ? '取消自定义保留' : '自定义保留'}</button>
        ${row.customKeep ? '<button data-tags>标签</button>' : ''}
        <button data-copy data-hint="Shift + 单击复制全名">复制搜索词</button>
        <button data-detail>明细</button>` : '<small>选中物品查看明细 · 双击容器打开</small>';
      if (patch) refreshDetailBody(info, html);
      else info.innerHTML = html;
      for (const node of panel.querySelectorAll('[data-item-id]')) {
        const active = node.dataset.itemId === selected;
        if (node.getAttribute('aria-pressed') !== String(active)) node.setAttribute('aria-pressed', String(active));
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
      modal.innerHTML = stashDetailsHtml(row) +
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
      wireStashArt(modal);
      modal.showModal();
      showItemEffects(modal.querySelector('.stash-effects'), row.id);
    }
    select(!patch && !revealHidden && (!!target || !!pos));
    if ((target || point) && pos) {
      const cell = panel.querySelector('.stash-slot.focused'), row = byId.get(selected);
      if (cell && row) {
        const slot = row.spots.find(p=>p.key === pos)?.s;
        const effect = row.canSell ? 'sell' : row.activeNeeds?.length || row.reserved ? 'need' : 'keep';
        const condition = slot?.condition;
        const value = row.fullCurrentPrice != null ? Math.round(row.fullCurrentPrice * (condition ? condition.current / condition.max : 1))
          : row.unitPrice * (slot?.count || 1);
        pointAtItem(cell, { id:row.id, name:row.name, value, effect, companion:companion(), zoom:jumpZoom() });
      }
    }
    if (revealHidden) revealCard();
    const draw = () => render(snapshot,query);
    const jump = spot => { locate(spot); render(snapshot,query,undefined,{ point:true }); };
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
        jump(row.spots.find(p => p.key === d.spot));
      } else if (d.itemId) {
        if (!d.pos && e.target.closest('[data-materials]')) {
          selected = d.itemId;
          select();
          showDetails(byId.get(selected));
          return;
        }
        if (!d.pos && e.target.closest('.stash-art')) return detail(d.itemId);
        if (!d.pos && e.target.closest('[data-name]')) return copy(byId.get(d.itemId), true);
        if (d.pos && boxes.has(d.pos) && e.detail === 0 && e.isTrusted) return openBox(d.pos);
        if (d.pos && !visible.has(d.itemId)) {
          restore ||= { filter, trader, category, query, selected, pos, searchAll, scroll: cardsBox.scrollTop };
          filter = 'all'; trader = ''; category = ''; selected = d.itemId; pos = d.pos;
          setQuery('');
          render(snapshot, '', undefined, { revealHidden:true });
          return;
        }
        selected = d.itemId;
        if (!d.pos) jump(byId.get(selected).spots[0]);
        else {
          pos = d.pos;
          select();
          revealCard();
        }
      } else if ('closeCase' in d) close();
      else if ('parent' in d) {
        const p = parent(opened);
        selected = p.row.id; jump(p);
      } else if ('keep' in d) keep({ mode, itemId:selected, keep:!row.customKeep });
      else if ('copy' in d) copy(row, e.shiftKey);
      else if (d.recipe && ['craft','barter'].includes(d.kind)) detail(d.recipe,d.kind,mode);
      else if (d.task) task?.(d.task);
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
    if (patch && modal.open) {
      const row = byId.get(selected);
      if (!row) modal.close();
      else {
        const t = document.createElement('template');
        t.innerHTML = stashDetailsHtml(row);
        const top = modal.scrollTop;
        refreshNode(modal.querySelector('.stash-detail-body'), t.content.querySelector('.stash-detail-body'));
        modal.scrollTop = top;
        wireStashArt(modal);
      }
    } else if (openDetails) panel.querySelector('[data-detail]')?.click();
  };
}
