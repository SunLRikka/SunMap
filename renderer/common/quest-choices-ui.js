import { carryArt } from './item-art.js';

function element(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

const fold = text => text.normalize('NFKC').toLowerCase();

// 图标沿用任务专属物品、钥匙等分流，名称由公共复制入口处理。
export function questItemButtons(doc, item, art, openItem) {
  const picture = doc.createElement('button');
  picture.type = 'button';
  picture.className = 'qi-picture';
  picture.title = '查看物品详情';
  picture.addEventListener('click', event => {
    event.stopPropagation();
    openItem(item.itemId);
  });
  const firBadge = doc.createElement('span');
  firBadge.className = 'qi-fir-badge';
  firBadge.title = '需要战局内找到的物品';
  firBadge.textContent = '√';
  picture.append(art, firBadge);
  const name = doc.createElement('button');
  name.type = 'button';
  name.className = 'qi-name quest-item-link';
  function update(label, firOnly) {
    if (name.dataset.itemCopy === label && firBadge.hidden === !firOnly) return;
    name.dataset.itemCopy = name.textContent = label;
    picture.setAttribute('aria-label', '查看' + label + (firOnly ? '，需要战局内找到' : ''));
    firBadge.hidden = !firOnly;
  }
  update(item.name, item.firOnly);
  return { picture, name, update };
}

// 任务详情和设置用同一组复选框。主进程只改这一次勾选，不覆盖另一个窗口的选择。
export function choiceGrid(api, mode, questId, group, adjust, openItem = id => api.openLibrary({ tab: 'items', id })) {
  const host = element('div', 'qi-choices');
  const hint = element('p', 'qi-choice-hint');
  const grid = element('div', 'qi-choice-grid');
  const status = element('div', 'qi-status');
  status.setAttribute('role', 'status');
  const rows = new Map();
  host.append(hint, grid, status);
  for (const { itemId, name } of group.options) {
    const tile = element('div', 'qi-choice');
    tile.dataset.itemId = itemId;
    const select = element('div', 'qi-choice-select');
    const check = element('input', 'qi-choice-check');
    check.type = 'checkbox';
    check.setAttribute('aria-label', '追踪' + name);
    check.title = '选择追踪 · ' + name;
    const buttons = questItemButtons(document, { itemId, name, firOnly: group.firOnly }, carryArt(itemId, name), openItem);
    buttons.name.className = 'qi-choice-name quest-item-link';
    select.append(check, buttons.picture);
    const line = element('div', 'qi-choice-stock');
    const stock = element('span', '');
    const stepper = delta => {
      const button = element('button', 'qi-adjust', delta > 0 ? '+' : '−');
      button.type = 'button';
      button.title = (group.firOnly ? '带√' : '不带√') + '库存' + (delta > 0 ? ' +1' : ' −1');
      button.setAttribute('aria-label', name + ' · ' + button.title);
      button.addEventListener('click', event => {
        event.stopPropagation();
        adjust(itemId, delta, group.firOnly ? 'fir' : 'nonFir');
      });
      return button;
    };
    const minus = adjust && stepper(-1);
    if (adjust) line.append(minus, stock, stepper(1));
    else line.append(stock);
    check.addEventListener('change', async event => {
      event.stopPropagation();
      const tracked = check.checked;
      check.disabled = true;
      status.textContent = '';
      try {
        await api.questInventoryChoices({ mode, questId, objectiveId: group.objectiveId, itemId, tracked });
      } catch {
        check.checked = !tracked;
        status.textContent = '追踪选择未保存，请重新打开核对。';
      } finally {
        check.disabled = false;
      }
    });
    tile.append(select, buttons.name, line);
    grid.append(tile);
    rows.set(itemId, { tile, check, stock, minus, buttons, search: fold(name + ' ' + itemId) });
  }
  function update(item, priceLabel) {
    const count = item.selected.length;
    const primary = item.options.find(o => o.itemId === item.selected[0]);
    hint.textContent = count ? '已选 ' + count + ' 种 · 合计库存 ' + (item.firOnly ? item.fir : item.total)
      + ' · 收集清单把差额记在「' + primary.name + '」' : '任意组合均可。勾选后只追踪所选物品，清空恢复全部候选。';
    for (const o of item.options) {
      const r = rows.get(o.itemId);
      r.check.checked = o.tracked;
      r.buttons.update(o.name, item.firOnly);
      const price = priceLabel?.(o.itemId);
      r.stock.textContent = '库存 ' + (item.firOnly ? o.fir : o.total) + (price ? ' · ' + price : '');
      if (r.minus) r.minus.disabled = (item.firOnly ? o.fir : o.total - o.fir) === 0;
    }
  }
  function filter(query) {
    let visible = false;
    for (const { tile, search } of rows.values()) {
      tile.hidden = !!query && !search.includes(query);
      if (!tile.hidden) visible = true;
    }
    return visible;
  }
  update(group);
  return { host, update, filter };
}

export function mountChoiceSettings(root, api, getMode) {
  const body = root.querySelector('.qi-choice-settings-body');
  const search = root.querySelector('input');
  const status = root.querySelector('.qi-status');
  let sequence = 0, currentMode, entries = new Map();
  function filter() {
    const query = fold(search.value.trim());
    for (const { panel, item, grid } of entries.values()) {
      const match = fold(item.questName + item.name).includes(query);
      panel.hidden = !match && !item.options.some(o => fold(o.name).includes(query));
      grid?.filter(match ? '' : query);
    }
    status.textContent = [...entries.values()].some(r => !r.panel.hidden) ? '' : '没有匹配的收集任务';
  }
  async function refresh() {
    if (!root.open || !root.closest('dialog')?.open) return;
    const token = ++sequence;
    const mode = getMode();
    if (mode !== currentMode) {
      currentMode = mode;
      entries.clear();
      body.replaceChildren();
      search.value = '';
    }
    try {
      const groups = await api.questInventoryChoices({ mode });
      if (token !== sequence || mode !== getMode() || !root.open) return;
      const next = new Map();
      const finished = element('details', 'qi-choice-done');
      finished.open = !!body.querySelector('.qi-choice-done')?.open;
      finished.append(element('summary', '', '已完成收集 · ' + groups.filter(item => item.submitted).length));
      const nodes = [];
      for (const item of groups.sort((a,b) => Number(b.checked) - Number(a.checked))) {
        const entry = entries.get(item.key) || {};
        if (!entry.panel) {
          entry.panel = element('details', 'qi-choice-task');
          entry.panel.dataset.choiceKey = item.key;
          entry.title = element('summary', '');
          entry.panel.append(entry.title);
          entry.panel.addEventListener('toggle', () => {
            if (!entry.panel.open || entry.grid) return;
            entry.grid = choiceGrid(api, mode, entry.item.questId, entry.item);
            entry.panel.append(entry.grid.host);
            filter();
          });
        }
        entry.item = item;
        entry.title.textContent = (item.checked && !item.submitted ? '已接 · ' : '') + item.questName + ' · ' + item.name +
          ' ×' + item.questCount + (item.selected.length ? ' · 已选 ' + item.selected.length + ' 种' : ' · 全部候选');
        entry.grid?.update(item);
        if (item.submitted) finished.append(entry.panel);
        else nodes.push(entry.panel);
        next.set(item.key, entry);
      }
      entries = next;
      if (finished.children.length > 1) nodes.push(finished);
      body.replaceChildren(...nodes);
      filter();
    } catch {
      if (token === sequence) status.textContent = '无法读取追踪选择，请重新展开。';
    }
  }
  root.addEventListener('toggle', refresh);
  search.addEventListener('input', filter);
  api.onQuestInventoryChanged(refresh);
  api.onLibraryCollectionChanged(refresh);
  return refresh;
}
