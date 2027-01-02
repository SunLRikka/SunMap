import { showSettingsPage } from './settings-live.js';

// 别名只补用户叫法。名称和页签直接来自现有控件，不维护第二份完整目录。
const aliases = {
  'set-squad-preview': '组队 队友 选图 本图要带 进图核对',
  'set-hide-peer-map-counts': '队友 任务数 数量 选图 地图菜单 只看自己',
  'set-raid-shot-routing': '截图分流 自动分类',
  'set-raid-review': '战后 复盘 回放 定位点',
  'set-raid-network': '网络统计 延迟 丢包 RTT',
  'set-price-reasons': '价格原因 估价 基线 波动 交易 资料库 查价 F3 商人 兑换 需求 价格说明',
  'f3-compact': '简洁 精简 显示 浮窗 查价 F3',
  'set-flea-ledger': '跳蚤市场 成交 收款 账单 账本 预测 价格',
  'set-personal-eta': 'ETA 撤离时间 跑速',
  'set-legacy-pass-points': 'S1 第一赛季 旧赛季 文件 刷点',
  'set-logs': '日志路径 日志文件夹 Logs',
  'set-shots': '截图路径 截图文件夹 Screenshots',
  'set-room-leader-edits': '队长 队友 代改 参与 暂停 完成 子目标 授权 林瞳阳',
  'set-room-quests': '队员 队友 本图要带 顺路 任务共享',
  'set-member-mark': '编号 我的编号 自定义编号 队伍编号 小队编号 队员编号 玩家编号 号码 本图要带 共享钥匙 昵称首字',
  'set-mini-radar': '雷达 小地图',
  'set-mini-opacity': '雷达透明度 小地图透明度 整体透明度',
  'set-auto-show-map': '自动开关 自动打开 自动关闭 匹配时打开 战局结束时关闭 小地图 雷达',
  'set-mini-guide-opacity': '雷达攻略图透明度 攻略图片透明度 不透明度 小地图',
  'set-nearby-guide-opacity': '大地图攻略图透明度 附近刷点图',
  'set-route-hud-enabled': '游戏内 顺路 导航 下一站 路线提示 居中 画布',
  'set-ocr-enabled': 'OCR 查价 识别',
};

const norm = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export function findSettings(entries, query) {
  const tokens = query.trim().split(/\s+/).map(norm).filter(Boolean);
  if (!tokens.length) return [];
  return entries.map(entry => {
    const name = norm(entry.name);
    const words = norm([entry.name, entry.pageName, entry.section, aliases[entry.id], entry.hint].join(' '));
    if (!tokens.every(t => words.includes(t))) return null;
    const rank = tokens.every(t => name.includes(t)) ? 0 : tokens.every(t => norm(aliases[entry.id] || '').includes(t)) ? 1 : 2;
    return { entry, rank };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank).map(r => r.entry);
}

function caption(el) {
  if (!el) return '';
  // 不索引口令、目录值、房间状态、昵称和动态列表。
  const copy = el.cloneNode(true);
  copy.querySelectorAll('input, select, textarea, button, [role=status], .sec-caret, #room-state, .range-val').forEach(n => n.remove());
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

function collect(dialog) {
  const entries = [];
  for (const panel of dialog.querySelectorAll('[data-settings-panel]')) {
    const page = panel.dataset.settingsPanel;
    const pageName = dialog.querySelector('[data-settings-page="' + page + '"]').textContent;
    for (const el of panel.querySelectorAll('label, summary, button[id], h3')) {
      const control = el.matches('label') ? el.control : el;
      if (!control || el.closest('[data-search-skip]')) continue;
      const name = caption(el) || control.getAttribute('aria-label');
      if (!name) continue;
      const card = el.closest('.settings-card, .settings-mode');
      const fold = el.closest('details');
      const section = [caption(card?.querySelector('h3')), !el.matches('summary') && caption(fold?.querySelector('summary'))]
        .filter(Boolean).join(' · ');
      entries.push({ name, page, pageName, section, id: control.id, control, el, hint: el.title || control.title });
    }
  }
  return entries;
}

// 搜索、状态栏和功能入口都要先打开目标的上级分组，再测量位置或移交焦点。
export function revealSetting(el) {
  for (let parent = el?.parentElement; parent && !parent.matches('[data-settings-panel]'); parent = parent.parentElement) {
    if (parent.matches('details')) parent.open = true;
    if (parent.matches('.settings-card.collapsed')) parent.querySelector(':scope > h3.sec-toggle')?.click();
  }
}

export function bindSettingsDiscovery(dialog, { ledger, review }) {
  const input = dialog.querySelector('#settings-search');
  const hits = dialog.querySelector('#settings-hits');
  const entries = collect(dialog);
  let active = -1;
  let highlighted;
  function clear() {
    input.value = '';
    hits.hidden = true;
    hits.replaceChildren();
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
    highlighted?.classList.remove('settings-match');
    highlighted = null;
  }
  function jump(entry) {
    clear();
    showSettingsPage(dialog, entry.page);
    const { el, control } = entry;
    const card = el.closest('.settings-card, .settings-mode');
    revealSetting(el);
    // 房间加入和创建等有自己的显示条件。跳到该组，不改模式，不触发任何业务按钮。
    highlighted = el.getClientRects().length ? el : card?.querySelector('h3') || el;
    highlighted.classList.add('settings-match');
    highlighted.scrollIntoView({ block: 'center' });
    const focus = control.disabled || !control.getClientRects().length ? highlighted : control;
    if (focus.tabIndex < 0) focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
  }
  function select(index) {
    const buttons = hits.querySelectorAll('button');
    if (!buttons.length) return;
    active = (index + buttons.length) % buttons.length;
    buttons.forEach((b, i) => b.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', buttons[active].id);
    buttons[active].scrollIntoView({ block: 'nearest' });
  }
  input.addEventListener('input', () => {
    if (!input.value.trim()) return clear();
    const matches = findSettings(entries, input.value).filter(e => !e.el.hidden);
    hits.replaceChildren();
    hits.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    for (const [i, entry] of matches.entries()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'settings-result-' + i;
      b.tabIndex = -1;
      b.setAttribute('role', 'option');
      const group = document.createElement('small');
      group.textContent = [entry.pageName, entry.section !== entry.name && entry.section].filter(Boolean).join(' · ');
      b.append(entry.name, group);
      b.onclick = () => jump(entry);
      hits.append(b);
    }
    if (!matches.length) hits.textContent = '没有找到设置，试试更短的关键词';
    select(0);
  });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Enter' || (!hits.hidden && ['Escape', 'ArrowDown', 'ArrowUp'].includes(e.key))) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Enter') hits.querySelector('[aria-selected=true]')?.click();
      else if (e.key === 'Escape') clear();
      else select(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Tab') clear();
  });
  dialog.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
  dialog.addEventListener('pointerdown', e => {
    if (!hits.hidden && !e.target.closest('.settings-find')) clear();
  });
  dialog.addEventListener('close', clear);
  for (const b of dialog.querySelectorAll('[data-settings-link]')) {
    b.onclick = () => showSettingsPage(dialog, b.dataset.settingsLink);
  }
  const focusSetting = id => jump(entries.find(entry => entry.id === id));
  for (const b of dialog.querySelectorAll('[data-settings-target]')) b.onclick = () => focusSetting(b.dataset.settingsTarget);
  for (const [id, open, key] of [['review', review, 'raid-review'], ['ledger', ledger, 'flea-ledger']]) {
    const button = dialog.querySelector('#settings-open-' + id);
    if (!open) { button.hidden = true; continue; }
    const entry = entries.find(e => e.id === 'set-' + key);
    button.onclick = () => {
      if (!entry.control.checked && !(id === 'review' && dialog.querySelector('#set-raid-network').checked)) return jump(entry);
      dialog.close();
      open();
    };
  }
  return focusSetting;
}
