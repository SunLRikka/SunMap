'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const panel = byId('panel');
  const rows = byId('rows');
  const scroll = byId('scroll');
  const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
  const roubles = value => Number.isFinite(value) ? `₽${format.format(value)}` : '—';
  const sources = { rig: '胸挂', pockets: '口袋', backpack: '背包', right: '右侧物资',
    special1: '特殊装备栏 格 1', special2: '特殊装备栏 格 2', special3: '特殊装备栏 格 3',
    earpiece: '耳机', headwear: '头部装备', faceCover: '面罩', armband: '袖标', armor: '护甲', eyewear: '眼镜', dogtag: '狗牌',
    primary: '主武器（吊索）', secondary: '主武器（背部）', holster: '枪套', scabbard: '刀鞘' };
  const advice = { keep: '建议保留', low: '低单格价', review: '待确认', value: '—' };
  const priceSources = { stable: '稳定估值', flea: '跳蚤', trader: '商人', manual: '手动' };
  const priceHeadings = [
    ['unitPrice', byId('unit-heading'), byId('sort-unit')],
    ['totalPrice', byId('total-heading'), byId('sort-total')],
    ['perSlot', byId('cell-heading'), byId('sort-cell')],
    ['advice', byId('advice-heading'), byId('sort-advice')],
  ];
  let phase;
  let revision = 0;
  let current;
  let sortKey;
  let ascending = true;
  let scaleSetting = 1;
  const sortStorageKey = 'sunmap.backpack-value.sort';
  try {
    const remembered = JSON.parse(window.localStorage.getItem(sortStorageKey));
    if (priceHeadings.some(([key]) => key === remembered?.key) && typeof remembered.ascending === 'boolean') {
      sortKey = remembered.key;
      ascending = remembered.ascending;
    }
  } catch { /* 浏览器存储不可用时仍允许排序 */ }

  function visibleSortKey() {
    return priceHeadings.find(([key, heading]) => key === sortKey && !heading.hidden)?.[0];
  }

  function resize() {
    const width = window.innerWidth || 544;
    const height = window.innerHeight || 335;
    // Keep the icon and text in proportion with the available area.
    const scale = Math.sqrt((width / 544) * (height / 335));
    panel.style.zoom = scaleSetting * Math.min(1.5, Math.max(.75, scale));
  }

  function updateSortHeadings() {
    const activeKey = visibleSortKey();
    for (const [key, heading, button] of priceHeadings) {
      const direction = key === activeKey ? (ascending ? 'ascending' : 'descending') : 'none';
      heading.setAttribute('aria-sort', direction);
      button.lastElementChild.textContent = direction === 'none' ? '↕' : ascending ? '↑' : '↓';
    }
  }

  function orderEntries(entries) {
    const key = visibleSortKey();
    if (!key) return [...entries].sort((a, b) => Number(!a.itemId) - Number(!b.itemId));
    if (key === 'advice') {
      // 待核对和无有效报价的项目保持在最后，不能因此被标成可丢。
      const rank = entry => {
        if (!entry.itemId || entry.needsReview || entry.advice === 'review') return 3;
        if (entry.advice === 'keep') return ascending ? 2 : 0;
        if (entry.advice === 'low' && Number.isFinite(entry.perSlot)) return ascending ? 0 : 2;
        return 1;
      };
      return [...entries].sort((a,b) => rank(a) - rank(b) ||
        (a.advice === 'low' && b.advice === 'low' ? a.perSlot - b.perSlot : 0));
    }
    const priced = [], unpriced = [];
    for (const entry of entries) {
      if (entry.itemId && Number.isFinite(entry[key])) priced.push(entry);
      else unpriced.push(entry);
    }
    priced.sort((a, b) => (a[key] - b[key]) * (ascending ? 1 : -1));
    return [...priced, ...unpriced];
  }

  function cell(row, text, className = '') {
    const element = document.createElement('td');
    element.className = className;
    element.textContent = text;
    row.append(element);
    return element;
  }

  function needIndicator(decision, recommendation, needs) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.className = 'recommendation';
    summary.textContent = recommendation;
    const list = document.createElement('ul');
    for (const need of needs) {
      const item = document.createElement('li');
      item.textContent = `${need.text}${need.count > 0 ? ` ×${need.count}` : ''}${need.fir ? ' · 需√' : ''}`;
      list.append(item);
    }
    summary.title = [...list.children].map(node => node.textContent).join('\n');
    details.append(summary, list);
    decision.append(details);
    return summary;
  }

  function showLoad(load) {
    const el = byId('load-advice');
    if (!el) return;
    el.hidden = !load;
    if (!load) { el.textContent = ''; return; }
    const weight = n => +n.toFixed(3) || '<0.001';
    const { kg, maxKg, excess, best } = load;
    const parts = [(load.severe ? '严重超重 ' : '步行可能不回耐力 ') + kg.toFixed(1) + ' kg'];
    if (excess) parts.push('约需减重 ' + excess.toFixed(1) + ' kg');
    if (best) {
      const count = best.count > 1 ? ' ×' + best.count : '';
      parts.push('可先丢' + sources[best.source] + '里的' + best.name + count +
        '（' + weight(best.perCell) + ' kg/格）');
    }
    el.textContent = parts.join(' · ');
    el.title = [maxKg && '当前最大承重 ' + maxKg + ' kg', excess && '按当前最大承重估算步行负重门槛，临时效果可能影响恢复',
      best && '可减约 ' + weight(best.kg) + ' kg，按列表中低价物品的每格重量排序'].filter(Boolean).join('。');
  }

  function render(payload, sorting = false) {
    showLoad(payload.status === 'inventory' ? payload.loadAdvice : null);
    const followUp = phase === 'provisional' && payload?.phase === 'final';
    phase = payload?.phase;
    current = payload;
    const handover = byId('handover-list');
    if (handover && (payload?.status === 'handover' || !handover.hidden)) {
      const active = payload?.status === 'handover';
      panel.querySelector('h1').textContent = active ? '商人上交估价' : '局内背包估值';
      byId('dismiss').setAttribute('aria-label', active ? '关闭上交估价' : '关闭背包估值');
      byId('filters').hidden = active;
      handover.hidden = !active;
      handover.replaceChildren();
      if (active) {
        byId('summary').textContent = 'Esc 收起 · 换页后重新按游戏截图键';
        byId('empty').hidden = scroll.hidden = true;
        window.SunMapHandover.append(handover, payload);
        handover.scrollTop = 0;
        panel.hidden = false;
        resize();
        return;
      }
    }
    if (payload?.status !== 'inventory') { panel.hidden = true; return; }
    const display = payload.display || {};
    for (const box of document.querySelectorAll?.('[data-filter]') || []) {
      box.checked = display.backpackFilters?.[box.dataset.filter] !== false;
      box.onchange = () => window.api.filterBackpack(box.dataset.filter, box.checked);
    }
    if (!sorting && typeof display.backpackSort === 'string') {
      const [key, direction] = display.backpackSort.split('-');
      sortKey = key;
      ascending = direction !== 'desc';
    }
    const showSlots = display.backpackHudShowSlots !== false;
    const showCell = display.backpackHudShowPerSlot !== false;
    const showAdvice = display.backpackHudShowAdvice !== false;
    byId('slots-heading').hidden = !showSlots;
    byId('cell-heading').hidden = !showCell;
    byId('advice-heading').hidden = !showAdvice;
    const showUnit = display.backpackHudShowUnitPrice !== false;
    const showTotal = display.backpackHudShowTotalPrice !== false;
    const showSource = display.backpackHudShowSource !== false;
    const showNeeds = display.backpackHudShowNeeds !== false;
    byId('unit-heading').hidden = !showUnit;
    byId('total-heading').hidden = !showTotal;
    updateSortHeadings();
    scaleSetting = display.backpackHudScale || 1;
    resize();
    const entries = orderEntries(Array.isArray(payload.rows) ? payload.rows : []);
    const { knownValue = 0, unresolvedRows = 0, lowRows = 0, keepRows = 0 } = payload.totals || {};
    const lowNeeds = entries.filter(row => row.lowNeed).length;
    const keep = Math.max(0, keepRows - lowNeeds);
    byId('summary').textContent = [
      `总估值 ${roubles(payload.inventoryValue ?? knownValue)}`,
      payload.inventoryRows && `显示 ${entries.length}/${payload.inventoryRows} 项`,
      `低价线 ${roubles(payload.threshold)}/格`,
      lowRows && `${lowRows} 项低单格价`,
      lowNeeds && `${lowNeeds} 项低价需求`,
      keep && `${keep} 项建议保留`,
      unresolvedRows && `${unresolvedRows} 项待确认`,
    ].filter(Boolean).join(' · ');
    const fragment = document.createDocumentFragment();
    for (const entry of entries) {
      const row = document.createElement('tr');
      row.dataset.advice = Object.hasOwn(advice, entry.advice) ? entry.advice : 'review';
      const item = cell(row, '', 'item');
      if (display.backpackHudShowIcon !== false && /^app:\/\/data\/item-icons\/[a-zA-Z0-9_-]+\.webp$/.test(entry.iconUrl ?? '')) {
        const icon = document.createElement('img');
        icon.src = entry.iconUrl;
        icon.alt = '';
        item.append(icon);
      }
      if (display.backpackShowPeerNeeds !== false && entry.itemId && !entry.needsReview && Array.isArray(entry.peerNeeds) && entry.peerNeeds.length) {
        const badge = document.createElement('span');
        badge.className = 'peer-need';
        badge.dataset.sunTip = ['队友需要', ...entry.peerNeeds].join('\n');
        badge.setAttribute('aria-label', badge.dataset.sunTip);
        badge.setAttribute('role', 'img');
        item.append(badge);
      }
      const label = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${entry.name ?? '未确认物品'}${entry.count > 1 ? ` ×${entry.count}` : ''}`;
      label.append(title);
      if (entry.itemId) {
        title.title = '点击维护该物品的手动单价';
        title.dataset.editable = 'true';
        title.addEventListener('click', () => window.api?.editBackpackPrice?.(entry.itemId));
      }
      if (showSource || entry.fir === 'confirmed') {
        const source = document.createElement('small');
        const origin = sources[entry.source === 'equipment' ? entry.container : entry.source] || '来源待确认';
        source.textContent = [showSource && origin, showSource && entry.source === 'right' && sources[entry.container],
          entry.fir === 'confirmed' && '√'].filter(Boolean).join(' · ');
        label.append(source);
      }
      if (entry.itemId) {
        const ignore = document.createElement('button');
        ignore.className = 'ignore';
        ignore.textContent = '忽略';
        ignore.title = '不进估值，可在设置中恢复';
        ignore.addEventListener('click', () => window.api.ignoreBackpackItem(entry.itemId));
        label.append(ignore);
      }
      item.append(label);
      if (showSlots) cell(row, Number.isFinite(entry.width) && Number.isFinite(entry.height) ? `${entry.width}×${entry.height}` : '—', 'numeric');
      let priceColumn;
      if (showUnit) priceColumn = cell(row, roubles(entry.unitPrice), 'numeric');
      if (showTotal) {
        priceColumn = cell(row, roubles(entry.totalPrice), 'numeric');
        if (showSource && priceSources[entry.priceSource]) {
          const detail = document.createElement('small');
          detail.textContent = priceSources[entry.priceSource];
          priceColumn.append(detail);
        }
      }
      const perSlot = showCell ? cell(row, roubles(entry.perSlot), 'numeric') : label;
      if (showSource && Array.isArray(entry.purchaseQuotes)) {
        priceColumn ??= perSlot;
        for (const quote of entry.purchaseQuotes) {
          const buy = document.createElement('small');
          buy.className = 'purchase-quote';
          buy.dataset.state = quote.state;
          buy.dataset.source = quote.source;
          const marker = quote.source === 'flea' ? (quote.reason ? ' · ' + quote.reason : '')
            : quote.state === 'locked' ? ' · 未解锁' : quote.state === 'unknown' ? ' · 待确认' : '';
          buy.textContent = quote.name + (Number.isFinite(quote.price) ? ' ' + roubles(quote.price) : '') + marker;
          if (quote.reason) buy.title = quote.reason;
          priceColumn.append(buy);
        }
      }
      if (!showAdvice) { fragment.append(row); continue; }
      const reasons = Array.isArray(entry.reasons) ? entry.reasons : [];
      const task = reasons.includes('任务缺口');
      const hideout = reasons.includes('藏身处缺口');
      const needLabel = task && hideout ? '任务/藏身处需求' : task ? '任务需求' : hideout ? '藏身处需求' : '';
      const recommendation = entry.lowNeed
        ? `${window.AquaDropMark.symbol(payload.display)} ${showNeeds ? needLabel + ' · ' : ''}无需√，低价可考虑丢弃`
        : showNeeds && needLabel && row.dataset.advice === 'keep'
        ? `${needLabel}${entry.firPending ? '（确认√中…）' : ' · 建议保留'}`
        : advice[row.dataset.advice];
      const decision = cell(row, '', 'advice');
      const needs = showNeeds && Array.isArray(entry.requirements) ? entry.requirements : [];
      let badge;
      if (needs.length) badge = needIndicator(decision, recommendation, needs);
      else {
        badge = document.createElement('span');
        badge.className = 'recommendation';
        badge.textContent = recommendation;
        decision.append(badge);
      }
      if (entry.lowNeed) window.AquaDropMark.tint(badge, display);
      if (payload.display?.profitableConversionHints !== false && entry.conversionHint && window.AquaConversionHint) {
        const hint = document.createElement('div');
        hint.className = 'conversion-hint';
        window.AquaConversionHint.render(hint, entry.conversionHint);
        if (!hint.hidden) decision.append(hint);
      }
      const details = reasons.filter(reason => reason !== '任务缺口' && reason !== '藏身处缺口'
        && (showNeeds || !reason.includes('战局中获取')));
      const ownedKey = entry.requirements?.find(need => need.ownedKey)?.ownedKey;
      if (ownedKey) details.push('任务开锁 · ' + ownedKey);
      if (details.length) {
        const detail = document.createElement('small');
        detail.textContent = details.join(' · ');
        decision.append(detail);
      }
      fragment.append(row);
    }
    rows.replaceChildren(fragment);
    scroll.hidden = !entries.length;
    if (sorting || !followUp) scroll.scrollTop = 0;
    byId('empty').textContent = payload.inventoryRows ? '当前筛选下没有物品，勾选其他类别即可查看' : '可见网格中暂无可估值的物品';
    byId('empty').hidden = Boolean(entries.length);
    panel.hidden = false;
  }

  function receive(payload) {
    const next = ++revision;
    if (phase === 'provisional' && payload?.phase === 'final' && window.requestAnimationFrame) {
      const finish = () => {
        if (next !== revision) return;
        revision++;
        render(payload);
      };
      // A backgrounded overlay can stop receiving animation frames.
      const fallback = window.setTimeout(finish, 150);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        window.clearTimeout(fallback);
        finish();
      }));
    } else render(payload);
  }
  function dismiss() {
    revision++;
    panel.hidden = true;
    window.api?.dismissBackpackValue?.();
  }
  for (const [key, heading, button] of priceHeadings) {
    button.addEventListener('click', () => {
      if (panel.hidden || heading.hidden) return;
      ascending = sortKey === key ? !ascending : true;
      sortKey = key;
      try { window.localStorage.setItem(sortStorageKey, JSON.stringify({ key, ascending })); } catch {}
      const sort = key + (ascending ? '-asc' : '-desc');
      window.api?.sortBackpack?.(sort);
      render(current, true);
    });
  }
  window.addEventListener('resize', resize);
  byId('dismiss').addEventListener('click', dismiss);
  document.addEventListener('keydown', event => {
    if (panel.hidden) return;
    if (event.key === 'Escape') return dismiss();
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        current?.status !== 'inventory' || current.display?.backpackCloseOnTab === false) return;
    event.preventDefault();
    dismiss();
  });
  const unsubscribe = window.api?.onBackpackValue?.(receive);
  if (typeof unsubscribe === 'function') window.addEventListener('unload', unsubscribe, { once: true });
})();
