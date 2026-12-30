import { fleaSearchTerm, fleaCopyHint } from './flea-search.js';
import { carryArt } from './item-art.js';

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

// 靠近边缘时换到指针另一侧，避免提示挡住正在看的格子。
export function carryPopupPosition(x, y, width, height, vw, vh) {
  const axis = (v, size, limit) => Math.max(6, Math.min(limit - size - 6,
    v + size + 18 <= limit ? v + 12 : v - size - 12));
  return { left: axis(x, width, vw), top: axis(y, height, vh) };
}

export function carryTile(row, data, actions) {
  const { names, ids, required, taskIds } = data;
  const text = carryGridText(data);
  const terms = names.map(name => fleaSearchTerm({ name }));
  const alternatives = [];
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
  controls.append(...row.childNodes);
  const report = document.createElement('div');
  report.className = 'carry-report';
  controls.prepend(report);
  if (actions.skip) {
    const skip = button('本局不参与', '本局跳过我需要此物品的目标，保留已接和任务进度', () => {
      closeCarryPopup();
      actions.skip();
    });
    skip.className = 'carry-skip';
    controls.append(skip);
  }
  const heading = text => {
    const title = document.createElement('strong');
    title.textContent = text;
    controls.append(title);
  };
  if (taskIds?.length) heading('来源任务');
  const refreshBadges = [];
  for (const id of taskIds || []) {
    const task = actions.taskName(id);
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
    controls.append(jump);
    if (actions.lock) for (const [index, keyId] of ids.entries()) {
      const label = ids.length > 1 ? '定位门锁 · ' + names[index] : '定位门锁并展开任务';
      const locate = button(label, '定位门锁 · ' + task, () => { closeCarryPopup(); actions.lock(id, keyId); });
      locate.className = 'carry-lock';
      controls.append(locate);
    }
  }
  heading('物品资料');
  for (let i = 0; i < ids.length; i++) {
    controls.append(button('资料库 · ' + names[i], names[i] + '资料库', () => { closeCarryPopup(); actions.item(ids[i]); }));
    if (i) {
      alternatives[i] = button('复制 · ' + names[i], fleaCopyHint(terms[i]), e => copy(i, e));
      controls.append(alternatives[i]);
    }
  }
  const take = entry => { closeCarryPopup(); actions.stash(entry.id); };
  popup.append(info, controls);
  let pinned = false, anchor;
  const hint = () => {
    info.textContent = pinned ? text.details : text.title;
    if (pinned) {
      for (const update of refreshBadges) update();
      return;
    }
    const gestures = document.createElement('div');
    gestures.className = 'carry-gestures';
    for (const [key, action] of [['左', '复制'], ['中', actions.toggle && '已带'], ['右', '详情']]) {
      if (!action) continue;
      const press = document.createElement('kbd');
      press.textContent = key;
      gestures.append(press, action);
    }
    info.append(gestures);
  };
  function position(event) {
    if (event?.clientX || event?.clientY) anchor = { x: event.clientX, y: event.clientY };
    if (!anchor) {
      const rect = tile.getBoundingClientRect();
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
      document.body.append(popup);
    }
    pinned = menu;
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
  const tile = button('', '复制 ' + names[0] + ' ×' + required, e => copy(0, e));
  tile.className = 'qcarry-chip';
  tile.dataset.itemLabel = ids[0];
  tile.dataset.tasks = text.tasks;
  const icon = carryArt(ids[0], names[0]);
  const count = document.createElement('b');
  count.textContent = '×' + required;
  const meta = document.createElement('span');
  meta.className = 'carry-meta';
  meta.append(count);
  const caption = document.createElement('span');
  caption.className = 'carry-caption';
  caption.textContent = captions.get(ids[0]) || carryCaption(names[0]);
  tile.append(icon, caption);
  if (data.neededBy || data.heldBy) {
    const owners = document.createElement('span');
    owners.className = 'carry-needed';
    owners.textContent = [data.neededBy && '需' + data.neededBy, data.heldBy && (data.isKey ? '带' : '代') + data.heldBy].filter(Boolean).join(' ');
    if (data.who?.length) tile.setAttribute('aria-label', '复制 ' + names[0] + ' ×' + required + '，需要 ' + data.who.join('、'));
    tile.append(owners);
  }
  tile.append(meta);
  row.append(tile);
  tile.setAttribute('aria-description', '左键复制，Shift + 左键复制全名，右键详情' + (actions.toggle ? '，中键切换已带' : ''));
  tile.setAttribute('aria-haspopup', 'true');
  // 按下就阻止 Chromium 自动滚动，松开只处理一次。
  tile.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
  tile.onauxclick = e => {
    if (e.button !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    closeCarryPopup();
    if (actions.toggle) actions.toggle();
    else actions.toast('队友的清单 · 右键可查看代带选项');
  };
  row.onpointerenter = event => { if (!document.querySelector('.carry-pop.interactive')) show(false, event); };
  row.onpointermove = event => { if (!pinned && popup.isConnected) position(event); };
  row.onpointerleave = () => { if (!pinned && popup.isConnected) closeCarryPopup(); };
  row.oncontextmenu = event => { event.preventDefault(); show(true, event); };
  tile.onfocus = () => show();
  tile.onblur = () => { if (popup.isConnected && !pinned) closeCarryPopup(); };
  const supplyControls = [];
  actions.hint(tile, ids, (text, locked, shorts, entries) => {
    for (const node of supplyControls.splice(0)) node.remove();
    shorts.forEach((short, i) => {
      if (!short) return;
      terms[i] = fleaSearchTerm({ name: names[i], short });
      if (i) {
        alternatives[i].title = fleaCopyHint(terms[i]);
        alternatives[i].setAttribute('aria-label', alternatives[i].title);
      }
    });
    const options = entries.map((entry,i) => ({ ...entry, id:ids[i], name:names[i] }));
    const { stock, obtainable, summary } = carrySupplyReport(options, required);
    report.textContent = summary || text;
    if (entries[0].building || shorts[0]) {
      const next = carryCaption(names[0], entries[0].building, shorts[0]);
      captions.set(ids[0], next);
      if (caption.textContent !== next) caption.textContent = next;
    }
    if ((locked || entries[0].levelUnknown) && !obtainable && !stock.length) {
      const tier = document.createElement('span');
      tier.className = 'carry-tier';
      tier.textContent = entries[0].buy ? '跳蚤 ' + entries[0].buy + ' 级' : '禁售';
      row.append(tier);
      supplyControls.push(tier);
    }
    if (stock.length) {
      const first = stock[0];
      const locate = button((first.reserved ? '可拿 ' : '仓 ×') + first.available,
        first.name + ' · 仓库 ' + first.total + ' · 预留 ' + first.reserved + ' · 可拿 ' + first.available, () => take(first));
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
