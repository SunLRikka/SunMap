import { fleaSearchTerm, fleaCopyHint } from './flea-search.js';
import { carryArt } from './item-art.js';
import { carryMembers } from './carry-members.js';
import { renderCarryOffers } from './carry-offers.js';
import { fillDiscardHint } from './discard-limits.mjs';

// 浮层挂在 body，提示与操作都不参与任务栏的排版。一次只保留一个，重建清单时释放。
let dismiss;
export function closeCarryPopup() { dismiss?.(); }
// 只缩短格子右侧的显示名。原名仍用于悬浮、右键、搜索和复制，游戏图上的语言单独处理。
const captions = new Map();
const keyLabels = new Map([
  ['“白鲸”餐厅经理办公室钥匙', '白鲸餐厅经理钥匙'],
  ['车行封闭区域钥匙', 'LexOs车行 · 封闭区'],
  ['车行负责人办公室钥匙', 'LexOs车行 · 负责人'],
  ['Chekannaya 15号公寓钥匙', 'Chek. 15 公寓钥匙'],
  ['Primorsky 46-48号天桥钥匙', 'Primorsky 46-48 天桥'],
  ['海关 Tarcone 主管办公室钥匙', '海关 Tarcone 主管钥匙'],
  ['TerraGroup 实验室武器测试区域钥匙', '实验室武器测试区钥匙'],
  ['粘有胶带的疗养院办公室钥匙', '疗养院胶带钥匙'],
]);

function gearCaption(name, short) {
  // 火线速递常说的“小灰甲”保留型号，6B47 的其他盔罩也不能和任务指定款混在一起。
  if (/Gzhel-K.*防弹衣/i.test(name)) return 'Gzhel-K 小灰甲';
  if (/^6B47\b.*头盔/i.test(name)) return '6B47 头盔' + (/极地/.test(name) ? '（极地）' : /迷彩/.test(name) ? '（迷彩）' : '');
  const headset = name.match(/^Peltor ComTac\s*(\d+)\s*耳机/i);
  if (headset) return 'ComTac' + headset[1] + ' 耳机';
  if (/^WI-?FI\s*摄像头$/i.test(name)) return 'WiFi 摄像头';
  if (/^MS2000\s*指示器$/i.test(name)) return 'MS2000 标记器';
  if (name === '本地网络黑客入侵装置') return 'LAN 黑客装置';
  if (/^军用COFDM/.test(name)) return '军用 COFDM';
  if (/^TerraGroup\s*实验室访问钥匙卡/i.test(name)) return '实验室白卡';
  if (/^Object\s*#\w+\s*钥匙卡/i.test(name)) return name.replace(/^Object\s*/i, '');
  if (/^(?:OLI|IDEA|Goshan)物流部钥匙/i.test(name)) return name.replace('物流部', ' 物流');
  const kiba = name.match(/^KIBA\s*商店(内|外).*钥匙$/i);
  if (kiba) return 'KIBA ' + kiba[1] + '门钥匙';
  if (/钥匙|钥卡/.test(name)) return name.replace(/^TerraGroup\s*/i, 'TG ').replace(/(\d+)\s*房间钥匙$/, '$1钥匙');

  // 同一个简称可能同时指枪和弹匣，弹药包还要保留每包发数。不要截取字符串前几个字。
  if (!short || short === name) return name;
  if (name.startsWith('Leatherman')) return 'Leatherman 工具钳';
  if (name.startsWith('MF-UNTAR')) return name;
  const pack = name.match(/（(\d+发)装）$/);
  if (pack && name.includes(short)) return short + ' 弹药包 ' + pack[1];
  const kind = name.match(/(\d+发弹匣|头盔|防弹衣|耳机|冲锋枪|步枪|霰弹枪|手枪|手榴弹|消音器|瞄准镜|注射器|背包|帽|口粮|处理器|TNT)(?:（[^）]+）)?$/)?.[1];
  if (kind && /[a-z0-9]/i.test(short) && !short.includes(kind)) {
    return short + ' ' + (name.includes('热成像') ? '热成像' : kind);
  }
  return name.length > 10 && short.length >= 3 && name.includes(short) ? short : name;
}

export function carryCaption(name, building = '', short = '') {
  if (keyLabels.has(name)) return keyLabels.get(name);
  const dorm = name.match(/^(?:宿舍|疗养院[东西]楼)\s*(\d+)\s*房间钥匙$/);
  if (dorm && building) return building + ' · ' + dorm[1] + '钥匙';
  const label = gearCaption(name, short).replace(/(\d+)\s*办公室钥匙$/, '$1办公室');
  if (!building || label.toLowerCase().includes(building.toLowerCase())) return label;
  const place = building.replace('军用车辆与装备检修中心', '装备检修中心').replace('69号儿童综合诊所', '69号诊所');
  const door = label.replace(/钥匙$/, '').replace('公司主管办公室', '主管办').replace('公寓管理员', '管理员');
  return place + ' · ' + door;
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
    if (e.carryNote) line.push(e.carryNote);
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

// 右下角优先显示可拿数量。任选物品中有一项可买或可换，就不再提示去解锁另一项。
export function carryAccessLabel(entries, mode = 'auto') {
  if (!entries.length || mode === 'never' || entries.some(e => e.total > 0)) return '';
  const gated = e => e.blocked || e.protected || e.levelUnknown;
  if (mode !== 'always' && entries.some(e => !gated(e) || e.obtainable)) return '';
  const levels = entries.map(e => e.buy).filter(n => n > 0);
  if (levels.length) return '跳蚤 ' + Math.min(...levels) + ' 级';
  return entries.every(e => e.blocked) ? '禁售' : '';
}

// 靠近边缘时换到指针另一侧，避免提示挡住正在看的格子。
export function carryPopupPosition(x, y, width, height, vw, vh) {
  const axis = (v, size, limit) => Math.max(6, Math.min(limit - size - 6,
    v + size + 18 <= limit ? v + 12 : v - size - 12));
  return { left: axis(x, width, vw), top: axis(y, height, vh) };
}

export function carryGestures(toggleLabel) {
  const gestures = document.createElement('div');
  gestures.className = 'carry-gestures';
  for (const [button, key, action] of [['left', '左键', '名称复制 · 图片查资料'], ['middle', '中键', toggleLabel], ['right', '右键', '详情']]) {
    if (!action) continue;
    const press = document.createElement('span');
    const fill = part => part === button ? 'currentColor' : '#435862';
    press.innerHTML = `<svg viewBox="0 0 20 28" width="16" height="22" role="img" aria-label="鼠标${key}" data-button="${button}">
      <rect x="1" y="1" width="18" height="26" rx="9" fill="#14242c" stroke="#adc4ca" stroke-width="1.4"/>
      <path fill="${fill('left')}" d="M2 13V10a8 8 0 0 1 7-8v11Z"/>
      <path fill="${fill('right')}" d="M18 13V10a8 8 0 0 0-7-8v11Z"/>
      <rect x="7.5" y="4.5" width="5" height="9" rx="2.5" fill="${fill('middle')}" stroke="#14242c" stroke-width="1.2"/>
    </svg>`;
    press.append(action);
    gestures.append(press);
  }
  return gestures;
}

export function carryTile(row, data, actions) {
  const { names, ids, required, taskIds } = data;
  const text = carryGridText(data);
  const terms = names.map(name => fleaSearchTerm({ name }));
  const alternatives = [], libraryButtons = [];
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
  const choices = document.createElement('div');
  choices.className = 'carry-choices';
  choices.append(...row.childNodes);
  const report = document.createElement('div');
  report.className = 'carry-report';
  controls.append(choices);
  let offers;
  // 报价先供格子判断获取状态。真正打开时才创建商人、材料图标及跳转按钮。
  const showOffers = () => {
    if (!offers) return;
    renderCarryOffers(report, offers, required, {
      portrait: actions.portrait,
      item(id) { closeCarryPopup(); actions.item(id); },
      task(id) { closeCarryPopup(); actions.task(id); },
    }, button);
  };
  const heading = text => {
    const title = document.createElement('strong');
    title.textContent = text;
    controls.append(title);
  };
  if (taskIds?.length) heading('来源任务');
  const refreshBadges = [];
  for (const id of taskIds || []) {
    const task = actions.taskName(id);
    const group = document.createElement('div');
    group.className = 'carry-source';
    controls.append(group);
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
    group.append(jump);
    if (actions.lock) for (const [index, keyId] of ids.entries()) {
      const label = ids.length > 1 ? '定位门锁 · ' + names[index] : '定位门锁并展开任务';
      const locate = button(label, '定位门锁 · ' + task, () => { closeCarryPopup(); actions.lock(id, keyId); });
      locate.className = 'carry-lock';
      group.append(locate);
    }
    if (actions.manage) {
      const edit = button('管理队友任务', task + ' · 调整队友任务', () => {
        closeCarryPopup();
        actions.manage(id)?.();
      });
      const sync = () => { edit.hidden = !actions.manage(id); };
      refreshBadges.push(sync);
      sync();
      group.append(edit);
    }
    const change = actions.participation?.(id);
    if (change) for (const [action, text] of [['skip', '本局不参与'], ['pause', '暂停多局']]) {
      const control = button(text, task + ' · ' + text + '，仅影响本人需要此物品的目标', () => {
        closeCarryPopup();
        change(action);
      });
      control.className = 'carry-' + action;
      group.append(control);
    }
  }
  controls.append(report);
  for (let i = 0; i < ids.length; i++) {
    const library = button('资料库 · ' + names[i], names[i] + '资料库', () => { closeCarryPopup(); actions.item(ids[i]); });
    libraryButtons.push(library);
    library.className = 'carry-library';
    controls.append(library);
    if (i) {
      alternatives[i] = button('复制 · ' + names[i], fleaCopyHint(terms[i]), e => copy(i, e));
      controls.append(alternatives[i]);
    }
  }
  const take = entry => { closeCarryPopup(); actions.stash(entry.id); };
  popup.append(info, controls);
  let pinned = false, anchor;
  const hint = () => {
    info.textContent = text.title;
    if (data.request) info.append(' · ' + text.tasks);
    if (data.request || data.assisting) {
      const note = document.createElement('span');
      note.className = 'carry-discard';
      info.append(note);
      fillDiscardHint(note, ids[0], { fir:data.request?.fir, count:required }).then(() => {
        if (note.isConnected) position();
      });
    }
    if (pinned) {
      if (data.neededMembers?.length) info.append(carryMembers(data.neededMembers, false, true));
      else if (data.who?.length) {
        const people = document.createElement('span');
        people.textContent = data.who.join('、');
        info.append(people);
      }
      if (data.alt > 1) info.append('（任选一种）');
      showOffers();
      for (const update of refreshBadges) update();
      return;
    }
    info.append(carryGestures(actions.toggle && (actions.toggleLabel || '已带')));
  };
  function position(event) {
    if (event?.clientX || event?.clientY) anchor = { x: event.clientX, y: event.clientY };
    if (!anchor) {
      const rect = (buttons.find(b => b.tile === document.activeElement)?.tile || tile).getBoundingClientRect();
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
      // 右下角的详情向上展开时，需要按新高度重新锚定。details 的 toggle 不冒泡。
      report.addEventListener('toggle', () => position(), opts);
      document.body.append(popup);
    }
    pinned = menu;
    if (menu) popup.scrollTop = 0;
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
  const grouped = data.isKey && ids.length > 1;
  const meta = document.createElement('span');
  meta.className = 'carry-meta';
  const count = document.createElement('b');
  count.textContent = grouped ? '任选 1 把' : '×' + required;
  meta.append(count);
  if (data.request?.fir) {
    const fir = document.createElement('span');
    fir.className = 'carry-fir';
    fir.textContent = '金勾';
    meta.prepend(fir);
  }
  let owners;
  if ((data.isKey && data.neededMembers?.length) || data.heldMembers?.length) {
    owners = document.createElement('span');
    owners.className = 'carry-needed';
    if (data.isKey && data.neededMembers?.length) owners.append(carryMembers(data.neededMembers));
    if (data.heldMembers?.length) {
      const held = carryMembers(data.heldMembers);
      held.className += ' carry-held';
      held.prepend(data.isKey ? '已带' : '代带');
      owners.append(held);
    }
  }
  // 任选组只计一个需求。每把钥匙保留独立的图、复制词、跳蚤等级和真实携带记录。
  const options = grouped ? document.createElement('div') : row;
  if (grouped) {
    row.dataset.options = String(ids.length);
    options.className = 'carry-options';
    if (owners) meta.append(owners);
    row.append(meta,options);
  }
  const buttons = (grouped ? ids : ids.slice(0,1)).map((id,i) => {
    if (i) {
      const or = document.createElement('span');
      or.className = 'carry-or';
      or.textContent = '或';
      options.append(or);
    }
    const choice = data.options?.[i];
    const art = carryArt(id,names[i]);
    const tile = button('', '复制 ' + names[i] + ' ×' + required, e => {
      if (e.target?.closest?.('.carry-art') !== art) return copy(i,e);
      closeCarryPopup();
      actions.item(id);
    });
    tile.className = 'qcarry-chip';
    tile.dataset.itemLabel = id;
    tile.dataset.tasks = text.tasks;
    const caption = document.createElement('span');
    caption.className = 'carry-caption';
    caption.textContent = captions.get(id) || carryCaption(names[i]);
    tile.append(art, caption);
    if (grouped) {
      if (choice?.held) {
        const held = document.createElement('span');
        held.className = 'carry-selected';
        held.textContent = choice.mine ? '我已带' : '队友已带';
        tile.append(held);
      }
    } else {
      if (owners) tile.append(owners);
      tile.append(meta);
    }
    if (data.who?.length) tile.setAttribute('aria-label', '复制 ' + names[i] + ' ×' + required + '，需要 ' + data.who.join('、'));
    if (data.heldMembers?.length && (!grouped || choice?.held)) tile.setAttribute('aria-label', tile.getAttribute('aria-label') +
      (data.isKey ? '，已带 ' : '，代带 ') + (grouped ? (choice.mine ? '我' : '队友') : data.heldMembers.map(m => m.name).join('、')));
    options.append(tile);
    tile.setAttribute('aria-description', '点图片查资料，点名称复制，Shift + 点击名称复制全名，右键查看来源' +
      (actions.toggle ? '，中键' + (actions.toggleLabel || '切换已带') : ''));
    tile.setAttribute('aria-haspopup', 'true');
    // 按下就阻止 Chromium 自动滚动，松开只处理一次。
    tile.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
    tile.onauxclick = e => {
      if (e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      closeCarryPopup();
      if (actions.toggle) actions.toggle(i);
      else actions.toast(actions.disabledReason || '当前无法为队友代带，请检查房间和任务共享设置');
    };
    tile.onfocus = () => show();
    tile.onblur = () => { if (popup.isConnected && !pinned) closeCarryPopup(); };
    const tier = document.createElement('span');
    tier.className = 'carry-tier';
    return {tile,caption,tier};
  });
  const tile = buttons[0].tile;
  row.onpointerenter = event => { if (!document.querySelector('.carry-pop.interactive')) show(false, event); };
  row.onpointermove = event => { if (!pinned && popup.isConnected) position(event); };
  row.onpointerleave = () => { if (!pinned && popup.isConnected) closeCarryPopup(); };
  row.oncontextmenu = event => { event.preventDefault(); show(true, event); };
  const supplyControls = [];
  row.refreshAccess = mode => {
    buttons.forEach(({tier,tile},i) => {
      const choices = grouped ? (offers || []).slice(i,i+1) : (offers || []);
      const label = carryAccessLabel(choices, mode);
      if (!label) return tier.remove();
      tier.textContent = label;
      tier.classList.toggle('available', choices.some(e => e.obtainable || e.buy && !e.protected && !e.levelUnknown));
      if (!tier.parentNode) (grouped ? tile : row).append(tier);
    });
  };
  actions.hint(tile, ids, (_text, _locked, shorts, entries) => {
    for (const node of supplyControls.splice(0)) node.remove();
    shorts.forEach((short, i) => {
      if (names[i].startsWith('未收录物品(') && (entries[i]?.name || short)) {
        names[i] = entries[i].name || short;
        text.title = carryGridText(data).title;
        libraryButtons[i].textContent = '资料库 · ' + names[i];
        libraryButtons[i].title = names[i] + '资料库';
        libraryButtons[i].setAttribute('aria-label', libraryButtons[i].title);
        buttons[i]?.tile.setAttribute('aria-label','复制 ' + names[i] + ' ×' + required);
      }
      if (!short && !entries[i]?.name) return;
      terms[i] = fleaSearchTerm({ name: names[i], short });
      if (i) {
        alternatives[i].title = fleaCopyHint(terms[i]);
        alternatives[i].setAttribute('aria-label', alternatives[i].title);
      }
    });
    const options = entries.map((entry,i) => ({ ...entry, id:ids[i], name:names[i] }));
    const { stock } = carrySupplyReport(options, required);
    offers = options;
    if (pinned) showOffers();
    buttons.forEach(({caption},i) => {
      if (!entries[i]?.building && !shorts[i] && !entries[i]?.name) return;
      const next = carryCaption(names[i], entries[i]?.building, shorts[i]);
      captions.set(ids[i], next);
      if (caption.textContent !== next) caption.textContent = next;
    });
    row.refreshAccess(actions.accessMode?.());
    if (stock.length) {
      const first = stock[0];
      const locate = button((grouped ? first.name + ' · ' : '') + (first.reserved ? '可拿 ' : '仓 ×') + first.available,
        first.name + ' · 仓库 ' + first.total + ' · 预留 ' + first.reserved + ' · 可拿 ' + first.available +
        (first.carryNote ? '\n' + first.carryNote : ''), () => take(first));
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
