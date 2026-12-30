import { priceReasonHtml } from './price-reason.js';
import { ITEM_SEARCH_KEYS, queryTokens, matchFields } from './item-search.js';
import { currencies, ledgerSales, demandForItem, estimateMarket, timeSlot, craftBudget, seasonComparison } from './market-insights.js';

const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});
const price = (value, unit) => value == null ? '—' : number.format(value) + ' ' + currencies[unit];
const slotName = i => [i, i + 1].map(n => String(n * 4).padStart(2, '0')).join('–') + ' 时';
const option = (value, selected, label) => '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>' + label + '</option>';

// 复用同一台机器的成交快照。切页、切模式及关闭开关时让未完成请求失效。
export function createLedger(load, priceInsight = globalThis.api?.priceInsight) {
  let active, pending, selected, filterMode, slot, currency, page = 0, soonOnly = false, loadedAt = 0;
  let reasonSeq = 0;
  function request(mode, refresh = false) {
    loadedAt = Date.now();
    pending = load({ mode, section: 'sales', refresh }).catch(() => null);
    return pending;
  }
  function reset(itemId) {
    reasonSeq++;
    pending = null;
    selected = itemId;
    filterMode = undefined;
    page = 0;
  }
  function read(mode, enabled) {
    if (mode !== active) { reset(selected); active = mode; }
    if (!enabled) { pending = null; return null; }
    if (!pending || Date.now() - loadedAt >= 60000) return request(mode);
    return pending;
  }
  // 商人升级也会改变正在看的回收价。原位更新说明，保留成交记录、筛选及双层滚动位置。
  async function refreshReason(host, { mode, escapeHtml, priceReasons, priceContext }) {
    const root = host.firstElementChild;
    const reason = root?.querySelector?.('[data-demand-model]');
    if (!selected || !reason || root.dataset.mode !== mode || priceReasons === false || !priceInsight) return;
    const seq = ++reasonSeq;
    reason.replaceChildren();
    try {
      const info = await priceInsight({ mode, itemId: selected });
      if (seq !== reasonSeq || host.firstElementChild !== root || !info) return;
      reason.innerHTML = priceReasonHtml(info, escapeHtml, false, priceContext);
    } catch {}
  }
  function draw(host, context) {
    const {mode, modeLabel, notes, enabled, economy, query, itemById, escapeHtml, fmtTime, refresh} = context;
    const { filters = {}, saveFilters } = context;
    if (filterMode !== mode) {
      filterMode = mode;
      currency = filters.ledgerCurrency;
      slot = filters.ledgerSlot;
      soonOnly = filters.ledgerSoonOnly ?? false;
    }
    const now = Date.now();
    const sales = enabled ? ledgerSales(notes, mode, now) : [];
    const terms = queryTokens(query);
    const matches = it => matchFields(it, ITEM_SEARCH_KEYS, terms);
    const getItem = id => itemById(id) || {id, name: '未收录物品 · ' + id};
    const rows = sales.filter(s => !terms.length || matches(getItem(s.itemId)));
    const soon = rows.filter(s => s.status === 'soon');
    const visible = soonOnly ? soon : rows;
    const totals = {};
    const items = new Map();
    for (const s of visible) totals[s.currency] = (totals[s.currency] || 0) + s.amount;
    for (const s of rows) {
      if (!items.has(s.itemId)) items.set(s.itemId, getItem(s.itemId));
    }
    if (selected && matches(getItem(selected))) items.set(selected, getItem(selected));
    // 优先展示刚卖过的物品，未成交时展示有报价的候选；全部物品仍可通过顶部搜索定位。
    const list = economy.items.filter(it => matches(it) && !items.has(it.id));
    list.sort((a, b) => (b.p?.[mode]?.offers || 0) - (a.p?.[mode]?.offers || 0));
    for (const it of list.slice(0, 80)) items.set(it.id, it);
    const item = items.get(selected) || items.values().next().value;
    selected = item?.id;
    const unit = currency || rows.find(s => s.itemId === selected && s.season === 2)?.currency || (mode === 'pvps' ? 'EUR' : 'RUB');
    const currentSlot = slot ?? timeSlot(now);
    const total = Object.entries(totals).map(([c, n]) => price(n, c)).join(' · ');
    const scope = soonOnly ? '24 小时内到期' : terms.length ? '搜索结果' : '累计成交';
    const empty = !enabled ? '设置中已关闭跳蚤账本，仍可查看行情和需求。'
      : !notes?.available || notes.mode !== mode ? '未能读取本模式的游戏日志。'
      : !sales.length ? '本模式暂未记录到成交。' : soonOnly ? '没有一天内到期的匹配记录。' : '没有匹配的成交。';
    const pages = Math.max(1, Math.ceil(visible.length / 40));
    page = Math.min(page, pages - 1);
    const heading = '<div class="ledger-row"><h2>' + modeLabel + ' · 跳蚤账本</h2>' +
      '<button data-ledger="refresh"' + (enabled ? '' : ' disabled') + '>重读日志</button></div>';
    const salesHtml = visible.slice(page * 40, page * 40 + 40).map(s => {
      const due = s.status === 'unknown' ? '期限未知' : s.status === 'elapsed' ? '已过期限' : fmtTime(s.expiresAt).slice(5);
      return '<tr' + (s.itemId === selected ? ' class="selected"' : '') + '><td>' +
        '<button class="ledger-item" data-sale="' + escapeHtml(s.itemId) + '" data-currency="' + s.currency + '">' +
        escapeHtml(getItem(s.itemId).name) + '</button><small>' + fmtTime(s.at) + ' · ' +
        (s.season === 1 || s.season === 2 ? 'S' + s.season : '赛季未知') + '</small></td>' +
        '<td>' + price(s.unit, s.currency) + '<small>× ' + s.qty + '</small></td><td>' + price(s.amount, s.currency) +
        '</td><td class="ledger-' + s.status + '">' + due + '</td></tr>';
    }).join('');
    const ledger = '<section class="ledger-sales">' + heading +
      '<p>' + (visible.length ? scope + ' · ' + visible.length + ' 笔 · ' + total : '') + '</p>' +
      (enabled && notes?.partial ? '<p class="ledger-soon">部分日志未能读取，成交记录可能不全。</p>' : '') +
      '<div class="ledger-row"><span class="muted">未扣手续费，收款状态请在游戏内确认。</span>' +
      '<button data-ledger="soon" aria-pressed="' + soonOnly + '" class="' + (soon.length ? 'ledger-soon' : '') +
      '">24 小时内到期 · ' + soon.length + '</button></div>' +
      (salesHtml ? '<div class="ledger-table"><table class="lib-table"><thead><tr><th>物品 / 成交时间</th><th>单价 / 数量</th><th>总额</th><th>收款期限</th></tr></thead><tbody>' +
        salesHtml + '</tbody></table></div>' : '<p class="ledger-empty">' + empty + '</p>') +
      (pages > 1 ? '<div class="ledger-row"><button data-ledger="prev"' + (page ? '' : ' disabled') + '>上一页</button>' +
        (page + 1) + ' / ' + pages + '<button data-ledger="next"' + (page + 1 < pages ? '' : ' disabled') + '>下一页</button></div>' : '') +
      '</section>';
    const selection = Array.from(items.values(), it => option(escapeHtml(it.id), selected, escapeHtml(it.name))).join('');
    const controls = '<div class="ledger-row"><h2>行情与估价</h2>' +
      '<select aria-label="分析物品" data-ledger="item">' + selection + '</select>' +
      '<select aria-label="成交币种" data-ledger="currency">' + Object.keys(currencies).map(k => option(k, unit, k)).join('') + '</select>' +
      '<select aria-label="当地成交时段" data-ledger="slot">' + Array.from({length: 6}, (_, i) => option(i, currentSlot, slotName(i))).join('') + '</select></div>';
    const body = item ? controls + insightHtml(item, sales, context, now, currentSlot, unit)
      : '<p class="ledger-empty">没有匹配物品，请调整顶部搜索词。</p>';
    host.innerHTML = '<div class="ledger" data-mode="' + mode + '">' + ledger + '<section class="ledger-insight">' + body + '</section></div>';
    const root = host.firstElementChild;
    void refreshReason(host, context);
    // 单栏时行情在成交表下方。换币种、时段或物品后保留两层滚动位置，翻页和筛选才回到表首。
    function repaint(el) {
      const table = root.querySelector('.ledger-table');
      const top = root.scrollTop, rowTop = table?.scrollTop, left = table?.scrollLeft;
      draw(host, context);
      const next = host.firstElementChild;
      next.scrollTop = top;
      if (table) next.querySelector('.ledger-table')?.scrollTo(left, rowTop);
      if (el.dataset.sale) next.querySelector('.ledger-insight')?.scrollIntoView({ block: 'nearest' });
      else next.querySelector('[data-ledger="' + el.dataset.ledger + '"]')?.focus({ preventScroll: true });
    }
    root.onchange = e => {
      const el = e.target;
      // 点击成交时临时查看原始币种，只有主动切换下拉框才会改变偏好。
      if (el.dataset.ledger === 'item') { selected = el.value; currency = filters.ledgerCurrency; }
      else if (el.dataset.ledger === 'currency') {
        currency = el.value;
        saveFilters?.({ ledgerCurrency: currency });
      } else if (el.dataset.ledger === 'slot') {
        slot = Number(el.value);
        saveFilters?.({ ledgerSlot: slot });
      } else return;
      repaint(el);
    };
    root.onclick = e => {
      const el = e.target.closest('button');
      if (!el || (!el.dataset.ledger && !el.dataset.sale)) return;
      if (el.dataset.sale) {
        selected = el.dataset.sale;
        currency = el.dataset.currency;
        repaint(el);
        return;
      }
      switch (el.dataset.ledger) {
        case 'refresh':
          request(mode, true);
          refresh();
          return;
        case 'soon':
          soonOnly = !soonOnly;
          saveFilters?.({ ledgerSoonOnly: soonOnly });
          page = 0;
          break;
        case 'prev': page--; break;
        case 'next': page++; break;
      }
      draw(host, context);
    };
  }
  return { read, reset, draw, refreshReason };
}

function trend(points, unit, label, fmtTime) {
  if (!points.length) return '';
  const low = Math.min(...points.map(p => p.unit)), high = Math.max(...points.map(p => p.unit));
  const first = points[0].at, last = points.at(-1).at;
  const xy = points.map(p => [first === last ? 240 : 8 + 464 * (p.at - first) / (last - first),
    low === high ? 54 : 96 - 86 * (p.unit - low) / (high - low)]);
  const detail = points.map((p, i) => '<circle cx="' + xy[i][0] + '" cy="' + xy[i][1] + '" r="3"><title>' +
    fmtTime(p.at) + ' · ' + price(p.unit, unit) + '</title></circle>').join('');
  return '<figure class="ledger-chart"><figcaption>' + label + ' · ' + points.length + ' 个样本 · ' +
    price(low, unit) + ' – ' + price(high, unit) + '</figcaption><svg viewBox="0 0 480 106" role="img" aria-label="' + label +
    '"><path d="M8 10H472 M8 53H472 M8 96H472"/><polyline points="' + xy.join(' ') + '"/>' + detail +
    '</svg><div class="ledger-row muted">' + fmtTime(first) + '<span>' + fmtTime(last) + '</span></div></figure>';
}

function insightHtml(item, sales, context, now, slot, unit) {
  const { mode, economy, escapeHtml, fmtTime, blockedOnFlea, fleaQuote } = context;
  const q = item.p?.[mode];
  const { offers } = fleaQuote(q);
  const blocked = blockedOnFlea(item);
  const data = estimateMarket({item, sales, mode, currency: unit, now, slot, blocked, offers, fetchedAt: economy.fetchedAt});
  const { prediction, s1, s2, sample } = data;
  const delta = s1.count >= 3 && s2.count >= 3 ? ' · 变化 ' + ((s2.median / s1.median - 1) * 100).toFixed(1) + '%' : '';
  const amount = n => price(n, unit);
  const reason = blocked ? '不可在跳蚤交易' : offers === 0 ? '快照中暂无挂单' : !prediction ?
    '样本不足，暂不估价' : prediction.source === 'offers' ? '仅供参考 · 挂单波动区间' : '预计可成交单价';
  const desc = !prediction ? '近 28 天有 ' + sample.count + ' 笔同币种 S2 成交，至少需要 3 笔。'
    : prediction.source === 'offers' ? '个人成交样本不足。区间取自近 24 小时挂单高低价，未预测个人成交。'
    : '最近 28 天 S2 ' + (data.sameTime ? '同一时段' : '同一时段不足 3 笔，改用全天') + ' · ' +
       sample.count + ' 笔。取每笔单价的中间 50%，' +
       (prediction.adjustment ? '向近期最低挂单校正 ' + (prediction.adjustment * 100).toFixed(1) + '%。' : '未作行情调整。');
  const review = data.check ? '<p class="muted" data-check>用更早的个人成交逐笔回看 ' + data.check.count +
    ' 笔，单价绝对百分比误差中位数 ' + (data.check.error * 100).toFixed(1) + '%。未用今天的挂单修正历史结果。</p>' : '';
  const primary = prediction ? amount(prediction.low) + ' – ' + amount(prediction.high) : '—';
  const chart = trend(data.current.slice().reverse(), unit, '近 28 天 S2 个人成交', fmtTime) +
    trend(data.history.map(p => ({at: p.at, unit: p.low})), 'RUB', '快照近 7 天最低挂单', fmtTime);
  return '<div class="ledger-row"><strong>' + escapeHtml(item.name) + '</strong>' +
    (item.p ? '<button data-act="item-detail" data-id="' + escapeHtml(item.id) + '">物品资料</button>' : '') + '</div>' +
    '<div data-demand-model></div>' +
    '<div class="ledger-prices"><div><small>' + reason + '</small><b data-estimate>' + primary + '</b></div>' +
    '<div><small>最低挂单' + (mode === 'pvps' ? '估值' : '') + '</small><b>' + price(data.last, 'RUB') + '</b></div>' +
    '<div><small>24 小时均价</small><b>' + price(!blocked && q?.avg > 0 ? q.avg : null, 'RUB') + '</b></div></div>' +
    (data.last && q?.avg > 0 ? '<p>最低挂单比 24 小时均价' +
      (data.last >= q.avg ? '高 ' : '低 ') + Math.abs((data.last / q.avg - 1) * 100).toFixed(1) + '%' +
      (offers == null ? '' : ' · ' + offers + ' 个挂单') + '</p>' : '') +
    '<p class="muted">' + (blocked || offers === 0 ? '' : desc + ' ') + '报价 ' + (Number.isFinite(data.quoteAt) ? fmtTime(data.quoteAt) : '—') +
    (data.fresh ? '' : ' · 无近期扫描，未参与估价') + '</p>' + review +
    (chart || '<p class="ledger-empty">暂无成交或带时间的历史报价，无法绘制走势。</p>') +
    '<h3>分时成交中位数 · 当地时间</h3><div class="ledger-slots">' +
    data.bySlot.map((s, i) => '<div' + (i === slot ? ' class="active"' : '') + '><small>' + slotName(i) +
      '</small><b>' + amount(s.median) + '</b><small>' + s.count + ' 笔</small></div>').join('') +
    '</div><h3>同模式、同币种的历史成交</h3><p>S1 · ' + amount(s1.median) + '（' + s1.count + ' 笔）　S2 · ' +
    amount(s2.median) + '（' + s2.count + ' 笔）' + delta + '</p><p class="muted">' +
    (!s1.count ? '缺少 S1 历史成交，无法比较两季个人成交价。' : !delta ? '两季各需至少 3 笔才计算中位数变化。' : '变化按两季个人成交单价的中位数计算。') +
    ' 赛季按游戏版本推断，1.3 对应 S1，1.4 对应 S2。未知赛季只记账。</p>' + comparisonHtml(item, context, blocked, unit) + demandHtml(item.id, context);
}

function comparisonHtml(item, { mode, economy, baseline, escapeHtml }, blocked, currency) {
  const heading = '<h3 data-season-baseline>S1 与 S2 · 挂单与配方快照</h3>';
  if (mode === 'pvps') return heading + '<p>赛季服交易使用欧元，快照只有卢布估值，且 S1 缺少赛季服配方。暂不跨季比较。</p>';
  const result = seasonComparison({ item, mode, baseline, economy, blocked, currency });
  if (!result) return heading + '<p>缺少历史快照，暂不跨季比较。</p>';
  const date = iso => escapeHtml(String(iso).slice(0, 10));
  const { before, after, change, uses, changes } = result;
  const comparison = currency !== 'RUB' ? '挂单快照仅有卢布价，未与其他币种混算。'
    : !before ? 'S1 缺少可靠的同模式最低挂单。'
    : 'S1 最低挂单 ' + price(before, 'RUB') + (after ? ' → 当前快照 ' + price(after, 'RUB') +
      '（' + (change > 0 ? '+' : '') + change.toFixed(1) + '%）' : '。当前快照缺少可比挂单。');
  const roles = ['制作消耗', '商人交换', '可复用工具'];
  const counts = uses && roles.map((name, i) => {
    const a = uses[i * 2], b = uses[i * 2 + 1];
    return a || b ? name + ' ' + a + ' → ' + b + ' 项' : '';
  }).filter(Boolean).join('，');
  const detail = changes.map(row => {
    const quantity = values => values.length ? '每次需 ' + values.join('、') + ' 件' : '快照未收录此用途';
    return '<p>' + roles[row.slot] + '「' + escapeHtml(row.product) + '」 · S1 ' + quantity(row.before) +
      '，S2 ' + quantity(row.after) + '。</p>';
  }).join('');
  return heading + '<p data-season-offers>' + comparison + '</p>' +
    (counts ? '<p data-season-uses>配方用途 · ' + counts + '</p>' + detail : '') +
    '<p class="muted">' + escapeHtml(baseline.source) + ' · UTC 快照日期。挂单 ' + date(baseline.s1.economyAt) +
    ' / ' + (economy.fetchedAt ? date(economy.fetchedAt) : '未知') + '，不代表成交。配方 ' +
    date(baseline.s1.marketAt) + ' / ' + date(baseline.s2.marketAt) + '。收录差异不能证明配方已新增或移除。</p>';
}

function demandHtml(id, {market, requirements, mode, itemById, hideoutName, traderName, escapeHtml, blockedOnFlea, fleaQuote}) {
  const d = demandForItem(id, mode, market, requirements, itemById(id));
  const upgrade = r => hideoutName(r.station) + ' Lv.' + r.level + ' ×' + r.count;
  const task = r => r.name + (r.placement ? '（放置）' : '') + ' ×' + r.count;
  const product = r => itemById(r.output)?.name || '未收录产物';
  const station = r => market?.hideout?.modules?.find(m => m.id === r.station);
  const groups = [
    ['设施运行 · SPT 参考', d.operating ? [d.operating] : []],
    ['可选献祭', d.ritual ? [d.ritual + '，也可用其他材料组合'] : []],
    ['藏身处升级', d.upgrades.filter(r => !r.fir).map(upgrade)],
    ['升级须战局中找到', d.upgrades.filter(r => r.fir).map(upgrade)],
    ['制作消耗', d.crafts.map(r => (station(r) ? hideoutName(station(r)) : '制作') + ' · ' + product(r) + ' ×' + r.count)],
    ['商人交换', d.barters.map(r => traderName(r.trader) + ' · ' + product(r) + ' ×' + r.count)],
    ['任务交付 · 不限来源', d.direct.filter(r => !r.placement).map(task)],
    ['任务放置 · 不限来源', d.direct.filter(r => r.placement).map(task)],
    ['必须战局中找到', d.found.map(task)],
    ['可复用工具', d.reusable.map(product)],
  ];
  const facts = groups.filter(([, rows]) => rows.length).map(([name, rows]) =>
    '<details><summary>' + name + ' · ' + rows.length + ' 项</summary><ul>' +
    rows.map(row => '<li>' + escapeHtml(row) + '</li>').join('') + '</ul></details>').join('');
  const extra = d.comparison ? '赛季服 / 常规服 · 消耗配方 ' + d.crafts.length + ' / ' + d.comparison.crafts.length +
    '，交换 ' + d.barters.length + ' / ' + d.comparison.barters.length + '。' : '';
  const quote = itemId => {
    const item = itemById(itemId);
    const rec = item?.p?.[mode];
    return !rec || blockedOnFlea(item) || fleaQuote(rec).offers === 0 ? null : rec.last;
  };
  const best = craftBudget(id, d.crafts, quote);
  const example = best && best.ceiling > 0 ? '<p>按快照挂单估算，制作「' + escapeHtml(product(best)) +
    '」时，扣去其余消耗材料后，这件原料每件最多可分摊 ' + price(best.ceiling, 'RUB') +
    '。未扣手续费、燃料和时间成本。</p>' : '';
  const normal = new Set(d.comparison?.barters.map(r => r.output));
  const added = d.comparison ? d.barters.filter(r => r.output && !normal.has(r.output)) : [];
  const difference = added.length ? '<p>赛季服快照收录了换取' +
    escapeHtml([...new Set(added.map(product))].slice(0, 3).join('、')) + '的配方，常规服快照未收录这些交换用途。</p>' : '';
  return '<h3>需求从哪里来</h3>' + example + difference + (facts || '<p>未收录该物品的相关用途。</p>') +
    '<p class="muted">' + extra + (!d.hasRecipes ? '缺少本模式配方。' : '') +
    (!d.hasTasks ? '缺少本模式任务需求。' : '') + (!d.hasHideout ? '缺少设施数据。' : '') +
    '数量为每项所需的原料数。任务限战局获取、可复用工具与消耗分列。当前用途只能解释潜在需求，无法证明跨季涨跌原因。</p>';
}
