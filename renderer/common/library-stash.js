import { queryTokens, matchText } from './item-search.js';

const position = s => '第 ' + (s.y + 1) + ' 行 ' + (s.x + 1) + ' 列';
const key = (index, s) => [index, s.x, s.y].join(':');
const shot = v => '图 ' + v.frame + (v.last > v.frame ? '–' + v.last : '');

export function stashModel(snapshot, query, itemById) {
  const { layout, stashRows, saleStatus } = snapshot;
  const positions = new Map(), boxes = new Map(), views = [];
  const stock = new Map(stashRows.map(row => [row.id, row]));
  let stashes = 0, cases = 0;
  for (const [index, v] of (layout?.views || []).entries()) {
    const name = v.kind === 'container' ? '容器 ' + ++cases : '仓库 ' + ++stashes;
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
    const item = itemById(row.id);
    const canSell = saleStatus === 'ready' && !!row.canSell;
    const reason = canSell ? '任务和藏身处暂无需求' : row.keepReason || (saleStatus === 'off' ? '卖出建议已关闭' : '需求资料不足');
    const matches = matchText([row.name, item?.short, item?.nameEn, row.id, ...spots.map(p => p.name)].join(' '), q);
    const observed = spots.reduce((n, p) => n + p.s.count, 0);
    return { ...row, spots, observed, item, matches, canSell, reason };
  });
  rows.sort((a, b) => (snapshot.sellFirst ? Number(b.canSell) - Number(a.canSell) : 0) ||
    b.subtotal - a.subtotal || a.name.localeCompare(b.name, 'zh'));
  return { rows, views, boxes };
}

export function createStashView({ host, escapeHtml, itemById, itemIconHtml, wireImages, rub, modeLabel, link }) {
  let filter = 'all', view = 0, selected = '', lastBatch = '', size = 58;
  return function render(snapshot, query, tools) {
    const { layout, mode, saleStatus } = snapshot;
    const batch = mode + '/' + (layout?.time || 0);
    if (batch !== lastBatch) { lastBatch = batch; filter = 'all'; view = 0; selected = ''; }
    const { rows, views, boxes } = stashModel(snapshot, query, itemById);
    const byId = new Map(rows.map(row => [row.id, row]));
    const links = layout?.links || {};
    const attached = new Map(Object.entries(links).map(([i, id]) => [id, views[Number(i)]?.name]));
    const sell = rows.filter(row => row.canSell);
    const sum = list => rub(list.reduce((a, b) => a + b.subtotal, 0));
    const reason = row => row.canSell ? '可卖' : row.keepReason ? '保留 · ' + row.keepReason : row.reason;
    const filters = [['all','全部', rows], ['sell','推荐卖出', sell], ['keep','建议保留',rows.filter(r => r.keepReason)],
      ['missing','未定位',rows.filter(r => !r.spots.length)]];
    const matched = (filters.find(f => f[0] === filter) || filters[0])[2].filter(r => r.matches);
    const visible = new Set(matched.map(row => row.id));
    if (!visible.has(selected)) selected = '';
    const active = byId.get(selected);
    const header = '<div class="stash-tools">' + tools + '<b>' + escapeHtml(modeLabel(mode)) + ' · ' + rows.length +
      ' 种 · 估值 ' + sum(rows) + '</b><span>' + (saleStatus === 'ready' ? '可卖估值 ' + sum(sell) :
        saleStatus === 'off' ? '卖出建议已关闭，可在设置中开启' : '需求资料不足，暂停推荐卖出') + '</span></div>';
    const when = layout?.time ? new Date(layout.time).toLocaleString('zh-CN', { hour12: false }) : '';
    const tabs = filters.map(([id, name, list]) => '<button type="button" data-filter="' + id + '" aria-pressed="' +
      (filter === id) + '">' + name + ' ' + list.length + '</button>').join('');
    const cards = matched.map(r => '<button type="button" class="stash-card" data-item-id="' + escapeHtml(r.id) +
      '" aria-pressed="' + (selected === r.id) + '">' + itemIconHtml(r.item || r, '') + '<span><strong>' + escapeHtml(r.name) +
      ' ×' + r.total + '</strong><small class="' + (r.canSell ? 'stash-sale' : '') + '">' + escapeHtml(reason(r)) +
      ' · ' + (r.spots.length ? escapeHtml(r.spots[0].name) + (r.spots.length > 1 ? ' 等 ' + r.spots.length + ' 处' : '') : '未定位') +
      '</small></span><span>' + rub(r.subtotal) + '</span></button>').join('');
    const info = active ? '<div class="stash-info"><button data-act="item-detail" data-id="' + escapeHtml(active.id) + '">' +
      escapeHtml(active.name) + ' ↗</button>　库存 ' + active.total + ' · 战局中发现 ' + active.fir + ' · 单价 ' + rub(active.unitPrice) +
      '<div>' + escapeHtml(active.canSell ? '可卖 ' + active.total + ' 件 · ' + active.reason : reason(active)) + '</div>' +
      (active.spots.length && active.observed !== active.total ? '<div>截图合计 ' + active.observed + ' 件，可能重复或经过修改。按已核对库存 ' + active.total + ' 件计算。</div>' : '') +
      (active.spots.some(p => p.s.recorded !== active.total || p.s.uncertain) ? '数量已调整或识别不确定，位置仅供参考。' : '') +
      (active.spots.map(({ index, name, s }) => '<button data-spot="' + key(index,s) + '">' + name + ' · ' + position(s) +
        ' ×' + s.count + (s.fir ? ' ✓' : '') + '</button>').join(' ') || '没有截图位置，重新识别可补录。') + '</div>' : '';
    const current = views[view];
    function grid() {
      if (!current) return '<div class="placeholder">' + (rows.length ? '这批库存还没有格子记录。' : '尚未录入仓库物品。') +
        '在游戏里逐屏拍摄仓库，打开容器后分别截图。点击「仓库截图识别」核对并同步，即可查看位置。</div>';
      const choices = views.map((v,i) => '<option value="' + i + '"' + (i === view ? ' selected' : '') + '>' + v.name +
        ' · ' + shot(v) + ' · ' + v.slots.filter(s => visible.has(s.id)).length + ' 处</option>').join('');
      const bind = current.kind !== 'container' || !boxes.size ? '' : '<label>所在位置 <select class="stash-bind">' +
        '<option value="">选择对应的仓库容器</option>' + [...boxes].map(([id, b]) => '<option value="' + escapeHtml(id) +
          '"' + (links[view] === id ? ' selected' : attached.has(id) ? ' disabled' : '') + '>' +
          escapeHtml(b.row.name + ' · ' + b.name + ' · ' + position(b.s)) + '</option>').join('') + '</select></label>';
      const cells = current.slots.map(s => {
        const r = byId.get(s.id);
        if (!r) return '';
        const text = escapeHtml(r.name + ' · ' + position(s) + ' · ' + s.w + '×' + s.h + ' · ' + reason(r));
        const linked = attached.get(key(view,s));
        const dim = !visible.has(r.id) || (selected && selected !== s.id);
        return '<button class="stash-slot' + (dim ? ' dim' : '') + (r.canSell ? ' sell' : '') +
          '" data-item-id="' + escapeHtml(r.id) + '" data-pos="' + key(view,s) + '" title="' + text + '" aria-label="' + text +
          '" aria-pressed="' + (selected === s.id) + '" style="grid-column:' + (s.x+1) + '/span ' + s.w + ';grid-row:' + (s.y+1) +
          '/span ' + s.h + '">' + itemIconHtml(r.item || r, '') + '<small>' + escapeHtml(linked || r.item?.short || r.name) +
          '</small><b>' + (r.canSell ? '可卖 ' : '') + (s.fir ? '✓ ' : '') + (s.uncertain ? '?' : s.count > 1 ? '×' + s.count : '') + '</b></button>';
      }).join('');
      return '<div class="stash-grid-tools"><select class="stash-view" aria-label="切换仓库或容器">' + choices +
        '</select>' + bind + '<label>格子 <input type="range" min="36" max="96" step="2" value="' + size +
        '" aria-label="格子大小"></label></div><div class="stash-scroll"><div class="stash-grid" style="--cell:' + size +
        'px;--cols:' + current.cols + ';--rows:' + current.rows + '">' + cells + '</div></div>' +
        '<small class="stash-caption">' + escapeHtml(when) + ' · 坐标从截图左上完整格起算，空格可能未识别。✓ 战局中发现。多图可能重复，数量以核对清单为准。</small>';
    }
    const previous = host.querySelector('.stash-cards')?.scrollTop || 0;
    const oldGrid = host.querySelector('.stash-scroll');
    const sameGrid = oldGrid?.dataset.index === batch + '/' + view;
    const oldTop = oldGrid?.scrollTop, oldLeft = oldGrid?.scrollLeft;
    host.innerHTML = '<section class="stash-panel">' + header + '<div class="stash-layout"><div class="stash-left"><div class="stash-tabs">' +
      tabs + '</div><div class="stash-cards">' + (cards || '<p>没有符合条件的物品</p>') + '</div></div><div class="stash-right">' +
      info + grid() + '</div></div></section>';
    wireImages(host);
    const panel = host.querySelector('.stash-panel');
    const cardsBox = panel.querySelector('.stash-cards');
    cardsBox.scrollTop = previous;
    const viewport = panel.querySelector('.stash-scroll');
    if (viewport) {
      viewport.dataset.index = batch + '/' + view;
      if (sameGrid) { viewport.scrollTop = oldTop; viewport.scrollLeft = oldLeft; }
    }
    const draw = () => render(snapshot,query,tools);
    function focus(index, id) {
      view = index;
      draw();
      host.querySelector('[data-pos="' + id + '"]')?.scrollIntoView({ block: 'center', inline: 'center' });
    }
    panel.onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      const { filter: choice, spot, itemId, pos } = button.dataset;
      if (choice) { filter = choice; selected = ''; draw(); host.querySelector('.stash-cards').scrollTop = 0; }
      if (spot) focus(Number(spot.split(':')[0]), spot);
      if (!itemId) return;
      if (!byId.get(itemId).matches) return;
      if (!visible.has(itemId)) filter = 'all';
      selected = selected === itemId ? '' : itemId;
      const target = byId.get(itemId).spots[0];
      if (pos) focus(view, pos);
      else if (selected && target) focus(target.index,target.key);
      else draw();
      if (pos) host.querySelector('.stash-card[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    };
    panel.onchange = e => {
      if (e.target.matches('.stash-view')) { view = Number(e.target.value); selected = ''; draw(); }
      if (e.target.matches('.stash-bind')) link({ mode, time: layout.time, view, slot: e.target.value });
    };
    panel.oninput = e => {
      if (e.target.type !== 'range') return;
      size = Number(e.target.value);
      panel.querySelector('.stash-grid').style.setProperty('--cell',size+'px');
    };
  };
}
