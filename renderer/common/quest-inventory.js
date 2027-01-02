import { QUEST_MODES } from './quest-progress.js';
import { choiceGrid, questItemButtons } from './quest-choices-ui.js';

const labels = { regular: 'PVP', pve: 'PVE', pvps: 'PVPS' };
const progressLabels = { all: '全部进度', collecting: '待收集', ready: '可提交', submitted: '已交' };
const rubles = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const isStock = (v) => v && isCount(v.total) && isCount(v.fir) && v.fir <= v.total;
const isPrice = value => Number.isFinite(value) && value >= 0;
const isIcon = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*\.(?:webp|png|jpe?g)$/i.test(value);
const rowKey = item => typeof item.key === 'string' && item.key ? item.key : item.itemId;
const searchText = value => value.normalize('NFKC').toLowerCase();

// 主地图和独立大地图各有一份。库存改动由主进程确认。
export function createQuestInventory(doc, api, { canSubmit, setSubmitted, openItem } = {}) {
  let mode = null;
  let generation = 0;
  let disposed = false;
  const panels = new WeakMap();
  const writes = new Map(); // 每个 mode/itemId 的最后一笔操作，保留连击顺序。
  const submissions = new Map();
  const filtersByMode = new Map();
  const filterKey = () => 'sunmap.questInventory.progress.' + mode;
  function savedFilter() {
    let value = filtersByMode.get(mode);
    try { value ||= doc.defaultView?.localStorage.getItem(filterKey()); } catch {}
    return Object.hasOwn(progressLabels, value) ? value : 'collecting';
  }
  function changeFilter(value) {
    if (!Object.hasOwn(progressLabels, value)) return;
    filtersByMode.set(mode, value);
    for (const panel of mountedPanels()) {
      if (panel.operation) continue;
      panel.filter.value = value;
      applyFilters(panel);
    }
  }
  function onStorage(event) {
    // 另一个窗口可能仍在改刚切走的模式，切回来时重新读取它的选择。
    if (event.key == null || event.key.startsWith('sunmap.questInventory.progress.')) {
      filtersByMode.clear();
      if (event.key == null || event.key === filterKey()) changeFilter(savedFilter());
    }
  }
  doc.defaultView?.addEventListener('storage', onStorage);

  function el(tag, cls, text) {
    const node = doc.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function mountedPanels() {
    return Array.from(doc.querySelectorAll('.quest-inventory'), host => panels.get(host)).filter(Boolean);
  }

  function create(questId, { onRows, compact = false, collapsible = false, operation } = {}) {
    const host = el(collapsible ? 'details' : 'section', 'quest-inventory');
    if (collapsible) {
      host.dataset.questSection = 'items';
      host.open = true;
    }
    const title = el(collapsible ? 'summary' : 'h5', 'qi-title');
    const status = el('div', 'qi-status');
    status.setAttribute('role', 'status');
    const retry = el('button', 'qi-retry', '重新读取');
    retry.type = 'button';
    const filters = el('div', 'qi-filters');
    const search = el('input', 'qi-search');
    search.type = 'search';
    search.placeholder = '搜索物品';
    search.setAttribute('aria-label', '搜索需求物品');
    const filter = el('select', 'qi-filter');
    filter.setAttribute('aria-label', '按需求进度筛选');
    for (const [value, label] of Object.entries(progressLabels)) {
      const option = el('option', '', label);
      option.value = value;
      filter.append(option);
    }
    filter.value = savedFilter();
    filters.append(search, filter);
    const list = el('div', 'qi-list');
    const noMatches = el('p', 'qi-no-matches', '没有符合筛选条件的物品');
    const p = { host, questId, onRows, operation, compact, title, status, retry, filters, search, filter, list, noMatches,
      readOnlyStock:collapsible && !operation, rows: new Map(), request: 0, queued: false };
    retry.addEventListener('click', e => { e.stopPropagation(); readSoon(p); });
    search.addEventListener('input', () => applyFilters(p));
    filter.addEventListener('change', () => {
      changeFilter(filter.value);
      try { doc.defaultView?.localStorage.setItem(filterKey(), filter.value); } catch {}
    });
    host.append(title, status, retry, filters, list, noMatches);
    panels.set(host, p);
    reset(p);
    return host;
  }

  function reset(p) {
    p.filter.value = p.operation ? 'all' : savedFilter();
    p.rows.clear();
    p.list.replaceChildren();
    p.filters.hidden = p.noMatches.hidden = true;
    p.loaded = false;
    p.readFailed = false;
    p.writeError = '';
    p.retry.hidden = true;
    p.host.hidden = false;
    p.title.textContent = p.operation && mode ? `物品需求 · ${labels[mode]}` : '物品需求';
    p.status.textContent = mode ? '正在读取库存…' : '等待游戏模式…';
    readSoon(p);
  }

  function setMode(value) {
    const next = QUEST_MODES.includes(value) ? value : null;
    if (next === mode) return;
    mode = next;
    generation++;
    mountedPanels().forEach(reset);
  }

  function refresh() {
    if (!disposed) mountedPanels().forEach(readSoon);
  }

  function showItem(id) {
    if (openItem) openItem(id);
    else api.openLibrary?.({ tab: 'items', id, mode });
  }

  function itemIcon() {
    const icon = el('img', 'qi-icon');
    icon.alt = '';
    icon.loading = 'lazy';
    icon.addEventListener('error', () => { icon.hidden = true; });
    return icon;
  }

  function addRow(p, item) {
    const row = el('div', 'qi-item');
    const heading = el('div', 'qi-heading');
    const icon = itemIcon();
    const buttons = questItemButtons(doc, item, icon, showItem);
    const progress = el('span', 'qi-progress');
    heading.append(buttons.picture, buttons.name);
    const countLine = el('div', 'qi-count-line');
    const counts = el('span', 'qi-counts');
    const bar = el('progress', 'qi-submit-progress');
    const gapBar = el('progress', 'qi-submit-progress qi-stock-progress');
    const price = el('span', 'qi-price');
    countLine.append(counts, bar, progress);
    if (p.readOnlyStock) countLine.append(gapBar);
    const stock = el(p.readOnlyStock ? 'span' : 'summary', 'qi-stock');
    const editor = el(p.readOnlyStock ? 'div' : 'details', p.readOnlyStock ? 'qi-stock-info' : 'qi-editor');
    const controls = !p.readOnlyStock && el('div', 'qi-controls');

    function stepper(basis, label) {
      const group = el('div', 'qi-stepper');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', `${item.name} · ${label}`);
      function button(delta, symbol) {
        const btn = el('button', 'qi-adjust', symbol);
        btn.type = 'button';
        btn.setAttribute('aria-label', `${item.name} · ${label} ${symbol}1`);
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (btn.isConnected && !btn.disabled) adjust(p, item.itemId, delta, basis);
        });
        return btn;
      }
      const minus = button(-1, '−');
      const plus = button(1, '+');
      const value = el('span', 'qi-stepper-value');
      group.append(el('span', 'qi-stepper-label', label), minus, value, plus);
      controls.append(group);
      return { minus, plus, value };
    }
    const fir = controls && stepper('fir', '带√');
    const nonFir = controls && stepper('nonFir', '不带√');
    const submitLabel = el('label', 'qi-submit');
    const checkbox = el('input', 'qi-submitted');
    checkbox.type = 'checkbox';
    if (p.operation) {
      checkbox.classList.toggle('quest-obj-complete', true);
      submitLabel.classList.toggle('quest-obj-complete-label', true);
    }
    submitLabel.append(checkbox, el('span', '', '已交'));
    const partial = el('div', 'qi-stepper qi-partial');
    partial.hidden = true;
    partial.setAttribute('role', 'group');
    partial.setAttribute('aria-label', String(item.name) + ' · 按件上交');
    const decrement = el('button', 'qi-adjust qi-partial-minus', '−');
    const increment = el('button', 'qi-adjust qi-partial-plus', '+');
    decrement.type = increment.type = 'button';
    decrement.setAttribute('aria-label', String(item.name) + ' · 撤回一件');
    increment.setAttribute('aria-label', String(item.name) + ' · 上交一件');
    const partialValue = el('input', 'qi-partial-value');
    partialValue.type = 'number';
    partialValue.min = '0';
    partialValue.step = '1';
    partialValue.setAttribute('aria-label', `${item.name} · 已交数量`);
    const partialTotal = el('span', 'qi-partial-total');
    partial.append(decrement, partialValue, partialTotal, increment);
    const submission = el('div', 'qi-submission');
    submission.append(submitLabel, partial);
    if (controls) {
      stock.title = '展开调整带勾和不带勾的库存';
      editor.append(stock, controls);
    } else editor.append(stock, price);
    if (p.operation) {
      const label = el('label', 'qi-target', '校正目标数量');
      const target = el('input', 'op-target');
      target.type = 'number';
      target.min = String(Math.max(1, item.submittedCount));
      target.max = '99999';
      target.value = String(item.questCount);
      target.disabled = !p.operation.editable();
      target.addEventListener('change', () => {
        const value = target.valueAsNumber;
        if (value === item.questCount) return;
        if (!isCount(value) || value < Number(target.min) || value > 99999 ||
            !p.operation.setTarget(item.objectiveId, value)) {
          target.value = String(item.questCount);
          p.status.textContent = '请核对目标数量，不能小于已交数量。';
        }
      });
      label.append(target);
      editor.append(label);
    }
    const choices = item.options && choiceGrid(api, mode, p.questId, item, controls && ((...args) => adjust(p, ...args)), showItem);
    if (choices) {
      row.classList.toggle('qi-choice-group', true);
      row.dataset.objectiveId = item.objectiveId;
      row.append(el('strong', 'qi-choice-label', item.name), countLine, price, submission, choices.host);
    } else row.append(heading, countLine, editor, submission);
    const r = { row, buttons, icon, counts, bar, stock, progress, submitLabel, checkbox, partial, partialValue, partialTotal, decrement, increment, item, choices, iconFile: undefined,
      gapBar, price, fir, nonFir };
    checkbox.addEventListener('change', e => { e.stopPropagation(); void submit(p, r, checkbox.checked); });
    partialValue.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Enter') { event.preventDefault(); partialValue.blur(); }
    });
    partialValue.addEventListener('change', event => {
      event.stopPropagation();
      if (partialValue.disabled) return;
      const n = partialValue.valueAsNumber;
      if (!isCount(n) || n > r.item.questCount) {
        partialValue.value = String(r.item.submittedCount);
        p.status.textContent = `请输入 0 到 ${r.item.questCount} 之间的整数`;
        return;
      }
      void submit(p, r, n);
    });
    for (const [button, delta] of [[decrement, -1], [increment, 1]]) {
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (!button.disabled) void submit(p, r, r.item.submittedCount + delta);
      });
    }
    return r;
  }

  function applyFilters(p) {
    const query = searchText(p.search.value || '').trim();
    let visible = 0;
    for (const r of p.rows.values()) {
      const item = r.item;
      const match = !query || searchText(item.name).includes(query);
      const searchMatch = r.choices ? r.choices.filter(match ? '' : query) : match || searchText(item.itemId).includes(query);
      r.row.hidden = !searchMatch || (p.filter.value !== 'all' && r.state !== p.filter.value);
      if (!r.row.hidden) visible++;
    }
    p.filters.hidden = !!p.operation || !p.rows.size;
    p.search.hidden = p.rows.size <= 3 && ![...p.rows.values()].some(row => row.choices);
    p.noMatches.textContent = !query && p.filter.value === 'collecting'
      ? '没有待收集的物品，切换进度可查看其他物品。' : '没有符合筛选条件的物品';
    p.noMatches.hidden = p.rows.size === 0 || visible > 0;
    if (p.compact && !p.readFailed) {
      const empty = !visible && !query && p.filter.value === 'collecting';
      p.host.hidden = (empty || !p.rows.size) && !p.writeError;
      if (empty) p.noMatches.hidden = p.filters.hidden = true;
    }
  }

  // 一个任务可能同时有多种可替代品，也可能在不同目标要求同一物品。报价以目标为准。
  function renderPrice(row, group) {
    const options = group?.options || [];
    const prices = new Map(options.map(o => [o.itemId, o.unitPrice]));
    const priceLabel = id => {
      if (!prices.has(id)) return '';
      const unit = prices.get(id);
      return isPrice(unit) ? '₽' + rubles.format(unit) + '/件' : '暂无报价';
    };
    row.choices?.update(row.item, priceLabel);
    row.price.hidden = !options.length;
    if (!options.length) { row.price.textContent = ''; return; }
    const best = Math.min(...options.map(o => o.unitPrice).filter(isPrice));
    const unit = row.choices ? best : prices.get(row.item.itemId);
    const total = isPrice(unit) ? unit * group.count : null;
    row.price.textContent = isPrice(total)
      ? (row.choices ? '最低市值 ' : '市值 ') + '₽' + rubles.format(total)
      : '暂无报价';
    row.price.title = isPrice(total) ? '待交 ' + group.count + ' 件 × ₽' + rubles.format(unit) : '';
  }

  function render(p, items, purchases) {
    const prices = new Map((purchases?.groups || []).map(group => [group.objectiveId, group]));
    const rows = new Map();
    for (const item of items) {
      const key = rowKey(item);
      const previous = p.rows.get(key);
      const r = previous?.item.itemId === item.itemId ? previous : addRow(p, item);
      r.item = item;
      renderPrice(r, prices.get(item.objectiveId));
      r.buttons.update(item.name, item.firOnly);
      const iconFile = isIcon(item.icon) ? item.icon : null;
      if (r.iconFile !== iconFile) {
        r.iconFile = iconFile;
        r.icon.hidden = !iconFile;
        if (iconFile) r.icon.src = `app://data/item-icons/${iconFile}`;
        else r.icon.removeAttribute('src');
      }
      r.counts.textContent = `需要 ×${item.questCount}`;
      r.bar.hidden = !item.objectiveId;
      r.stock.textContent = `库存 ${item.total}` + (item.firOnly ? ' · 可用 ' + item.fir : '');
      const ready = item.ready ?? (item.remaining === 0);
      r.state = item.submitted === true ? 'submitted' : ready ? 'ready' : 'collecting';
      const gap = item.missingForQuest ?? Math.max(0, item.questCount - (item.submittedCount || 0) -
        (item.firOnly ? item.fir : item.total));
      r.progress.textContent = r.state === 'collecting' && gap ? '还缺 ' + gap : progressLabels[r.state];
      r.gapBar.max = item.questCount;
      r.gapBar.value = Math.max(0, item.questCount - gap);
      r.gapBar.title = item.name + ' · 已交及可用库存 ' + r.gapBar.value + '/' + item.questCount;
      r.gapBar.setAttribute('aria-label', r.gapBar.title);
      r.row.classList.toggle('qi-complete', r.state !== 'collecting');
      if (r.fir) {
        r.nonFir.value.textContent = String(item.total - item.fir);
        r.fir.value.textContent = String(item.fir);
        r.nonFir.plus.disabled = r.fir.plus.disabled = false;
        r.nonFir.minus.disabled = item.total === item.fir && !writes.has(`${mode}:${item.itemId}`);
        r.fir.minus.disabled = item.fir === 0 && !writes.has(`${mode}:${item.itemId}`);
      }
      rows.set(key, r);
    }
    // 同一批物品调数量时保留原按钮、键盘焦点和滚动位置。
    const nodes = Array.from(rows.values(), r => r.row);
    if (p.list.children.length !== nodes.length || nodes.some((node, i) => node !== p.list.children[i])) {
      p.list.replaceChildren(...nodes);
    }
    if (rows.size <= 3 && !items.some(item => item.options)) p.search.value = '';
    p.rows = rows;
    p.loaded = true;
    p.readFailed = false;
    applyFilters(p);
    updateSubmissionControls(p);
    if (!p.compact) p.host.hidden = rows.size === 0;
    p.status.textContent = p.writeError;
    p.retry.hidden = true;
  }

  function readSoon(p) {
    p.request++;
    if (p.queued) return;
    p.queued = true;
    queueMicrotask(async () => {
      p.queued = false;
      if (disposed || !mode || !p.host.isConnected) return;
      const request = p.request;
      const readMode = mode;
      const at = generation;
      const current = () => !disposed && p.host.isConnected && p.request === request && generation === at;
      let data;
      try {
        if (p.operation) {
          // 计数来自截图或手动核对。读取仓库仅用于判断还缺多少，不能拿库存覆盖已交数量。
          const { items, mode: expected } = p.operation;
          if (expected !== readMode) return;
          const result = await api.questInventoryOperation({ mode: readMode, itemIds: [...new Set(items.map(i => i.itemId))] });
          data = { mode:result.mode, questId:p.questId, items:items.map(i => {
            const stock = result.stock[i.itemId];
            const need = i.questCount - i.submittedCount;
            const gap = Math.max(0, need - (i.firOnly ? stock.fir : stock.total));
            return { ...i, ...stock, totalRequired:need, firRequired:i.firOnly ? need : 0,
              remaining:gap, firRemaining:i.firOnly ? gap : 0, missingForQuest:gap };
          }) };
        } else data = await api.questInventoryQuest({ mode: readMode, questId: p.questId });
        if (!current()) return;
        if (data?.mode !== readMode || data.questId !== p.questId || !Array.isArray(data.items) ||
            !data.items.every(i => i && typeof i.itemId === 'string' && typeof i.name === 'string' &&
              isStock(i) && [i.questCount, i.totalRequired, i.firRequired, i.remaining, i.firRemaining].every(isCount))) throw new Error('invalid inventory');
        if (new Set(data.items.map(rowKey)).size !== data.items.length) throw new Error('duplicate requirement key');
        render(p, data.items, data.purchases);
      } catch {
        if (!current()) return;
        p.host.hidden = false;
        p.readFailed = true;
        // 恢复权威库存后再允许修改，保留已渲染的行和覆盖范围。
        for (const row of p.rows.values()) if (row.fir) {
          row.nonFir.minus.disabled = row.nonFir.plus.disabled = row.fir.minus.disabled = row.fir.plus.disabled = true;
        }
        updateSubmissionControls(p);
        p.status.textContent = [p.writeError, '库存读取失败，请重新读取。'].filter(Boolean).join(' ');
        p.retry.hidden = false;
        return;
      }
      try {
        p.onRows?.(data.items);
      } catch (error) {
        console.warn('同步任务物品需求行失败', error);
      }
    });
  }

  function panelsForItem(itemId) {
    return mountedPanels().filter(p => !p.loaded || [...p.rows.values()].some(({item}) =>
      item.itemId === itemId || item.options?.some(o => o.itemId === itemId)));
  }

  function submissionKey(p, item) {
    return JSON.stringify([generation, p.questId, item.objectiveId]);
  }

  function updateSubmissionControls(p) {
    const editable = p.operation ? p.operation.mode === mode && p.operation.editable() :
      typeof setSubmitted === 'function' && canSubmit?.(p.questId) === true;
    for (const r of p.rows.values()) {
      const tracked = typeof r.item.objectiveId === 'string' && r.item.objectiveId.length > 0;
      const pending = submissions.get(submissionKey(p, r.item));
      const multi = tracked && r.item.questCount > 1 && isCount(r.item.submittedCount);
      const disabled = !tracked || !editable || p.readFailed || Boolean(pending);
      r.submitLabel.hidden = !tracked;
      const value = pending?.value ?? (multi ? r.item.submittedCount : r.item.submitted === true);
      r.checkbox.checked = value === true || value === r.item.questCount;
      r.checkbox.indeterminate = multi && typeof value === 'number' && value > 0 && value < r.item.questCount;
      r.checkbox.disabled = disabled;
      r.submitLabel.title = multi ? '勾选表示全部已交，取消清零。也可以按件调整数量。' : '标记已交';
      r.checkbox.setAttribute('aria-label', `${r.item.name} · 已交`);
      r.partial.hidden = !multi;
      const count = value === true ? r.item.questCount : value === false ? 0 : value;
      if (tracked) {
        r.bar.max = r.item.questCount;
        r.bar.value = count;
        r.counts.textContent = '已交 ' + count + '/' + r.item.questCount;
        r.bar.title = r.item.name + ' · ' + r.counts.textContent;
        r.bar.setAttribute('aria-label', r.bar.title);
      }
      if (!multi) continue;
      r.partialValue.disabled = disabled;
      r.partialValue.max = String(r.item.questCount);
      if (disabled || r.partialValue !== doc.activeElement) r.partialValue.value = String(count);
      r.partialTotal.textContent = '/' + r.item.questCount;
      r.decrement.disabled = disabled || count <= 0;
      r.increment.disabled = disabled || count >= r.item.questCount;
    }
  }

  async function submit(p, r, value) {
    const { objectiveId, submitted, submittedCount, questCount } = r.item;
    if (disposed || !mode || !r.row.isConnected) return;
    if (typeof value === 'boolean' ? (r.checkbox.disabled || value === Boolean(submitted))
      : (!isCount(value) || value > questCount || value === submittedCount)) return;
    const key = submissionKey(p, r.item);
    const at = generation;
    submissions.set(key, { value });
    p.writeError = '';
    p.status.textContent = '';
    mountedPanels().forEach(updateSubmissionControls);
    try {
      // 同一目标可有多行库存，先等这些物品已排队的数量修改落定。
      const itemIds = new Set([...p.rows.values()].filter(row => row.item.objectiveId === objectiveId)
        .flatMap(({ item }) => item.options?.map(o => o.itemId) || [item.itemId]));
      await Promise.all([...itemIds].map(itemId => writes.get(`${mode}:${itemId}`)));
      if (disposed || generation !== at) return;
      const accepted = p.operation ? p.operation.setSubmitted(objectiveId, value) :
        await setSubmitted(p.questId, objectiveId, value);
      if (accepted === false) throw new Error('submission rejected');
    } catch {
      if (!disposed && generation === at && p.host.isConnected) {
        p.writeError = '已交状态修改未确认，请重新核对。';
        p.status.textContent = p.writeError;
      }
    } finally {
      submissions.delete(key);
      if (!disposed && generation === at) refresh();
    }
  }

  // changed 和 adjust 应答都可能到达。以最新查询为准，旧应答不会倒灌持有量。
  function changed(message) {
    if (message?.mode === mode && message.choiceQuestId) {
      mountedPanels().filter(p => p.questId === message.choiceQuestId).forEach(readSoon);
      return;
    }
    if (message?.mode === mode && message.reset) {
      generation++;
      writes.clear();
      refresh();
      return;
    }
    if (!message || message.mode !== mode || typeof message.itemId !== 'string' || !isStock(message)) return;
    panelsForItem(message.itemId).forEach(readSoon);
  }

  function adjust(p, itemId, delta, basis) {
    if (disposed || !mode || p.readFailed) return;
    const writeMode = mode;
    const at = generation;
    const key = `${writeMode}:${itemId}`;
    const prior = writes.get(key) || Promise.resolve();
    p.writeError = '';
    p.status.textContent = '';
    const operation = prior.then(async () => {
      try {
        if (disposed || generation !== at) return;
        const result = await api.questInventoryAdjust({ mode: writeMode, itemId, delta, basis, ...(p.operation && { operation:true }) });
        if (result?.mode !== writeMode || result.itemId !== itemId || !isStock(result)) throw new Error('invalid adjustment');
        changed(result);
      } catch {
        if (!disposed && mode === writeMode) {
          if (generation === at && p.host.isConnected) {
            p.writeError = '库存修改未确认，请核对数量后重试。';
            p.status.textContent = p.writeError;
          }
          panelsForItem(itemId).forEach(readSoon);
        }
      } finally {
        if (writes.get(key) === operation) {
          writes.delete(key);
          if (!disposed && mode === writeMode) panelsForItem(itemId).forEach(readSoon);
        }
      }
    });
    writes.set(key, operation);
    // 允许各自从零连续点 +1、−1，主进程会按序处理。
    if (delta === 1) {
      for (const panel of panelsForItem(itemId)) for (const row of panel.rows.values()) {
        if (panel.readFailed || row.item.itemId !== itemId) continue;
        if (row.fir) (basis === 'fir' ? row.fir : row.nonFir).minus.disabled = false;
      }
    }
  }

  const unsubscribe = api.onQuestInventoryChanged(changed);
  function dispose() {
    doc.defaultView?.removeEventListener('storage', onStorage);
    disposed = true;
    generation++;
    unsubscribe();
  }
  return { create, setMode, refresh, dispose };
}
