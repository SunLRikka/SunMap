import { carryArt } from './item-art.js';
import { carryRequests, carryRequestRecord, newCarryRequestToken } from './carry-request.js';
import { readDiscardLimits, discardHint } from './discard-limits.mjs';
import { itemCategories, categoryBrowser } from './item-categories.js';
import { bindDialogGeometry } from './dialog-geometry.js';

function matchingRequest(requests, row) {
  return requests.find(r => r.itemId === row.itemId && r.source === row.source && r.fir === (row.fir === true));
}

export function bindCarryRequest(dialog, { read, context, save, itemName, catalog }) {
  const $ = id => dialog.querySelector('#cr-' + id);
  let source = 'hideout', selected, rows, opened, limits;
  const send = $('send'), qty = $('count'), status = $('status');
  const filters = $('filters');
  const browser = categoryBrowser('cr');
  const place = $('handle') && bindDialogGeometry(dialog,$('handle'),'carry-request.bounds');
  let tree, previousCatalog;
  function current() {
    const now = context();
    return dialog.open && now.epoch === opened.epoch && now.mode === opened.mode && now.room === opened.room &&
      now.map === opened.map && now.self === opened.self;
  }
  function drawOwn() {
    const pending = $('pending');
    pending.replaceChildren();
    for (const request of carryRequests(context().records)) {
      const button = document.createElement('button');
      const name = rows?.find(r => r.itemId === request.itemId)?.name || itemName(request.itemId);
      const from = request.source === 'task' ? '任务' : '藏身处';
      button.textContent = from + (request.fir ? ' · 金勾' : '') + ' · ' + name + ' ×' + request.count + '　撤回';
      button.title = discardHint(limits, request.itemId, request.fir, request.count).detail;
      button.type = 'button';
      button.onclick = () => {
        if (!current()) return dialog.close();
        save(request.record);
        drawOwn();
        draw();
      };
      pending.append(button);
    }
  }
  function choose(row) {
    selected = row;
    const old = row && matchingRequest(carryRequests(context().records), row);
    qty.max = String(Math.min(row?.missing || 1, 9999));
    qty.value = String(Math.min(old?.count || 1, +qty.max));
    qty.disabled = !row;
    send.textContent = (old ? '更新' : '提出') + (row?.fir ? '金勾需求' : '需求');
    update();
  }
  function update() {
    const reason = context().blocked;
    const ok = selected && qty.validity.valid;
    send.disabled = !!reason || !ok;
    status.textContent = reason || (!selected ? '选择一件物品，核对游戏内转交限制。' : !ok ? '可填 1 至 ' + qty.max + ' 件'
      : selected.name + ' · ' + discardHint(limits, selected.itemId, selected.fir, qty.valueAsNumber).detail);
  }
  function draw() {
    choose(null);
    const list = $('items');
    list.replaceChildren();
    const q = $('search').value.toLowerCase().trim();
    for (const tab of dialog.querySelectorAll('[data-source]')) tab.setAttribute('aria-pressed', String(source === tab.dataset.source));
    if (!rows) { list.textContent = '正在核对当前缺口…'; return; }
    const all = rows.filter(row=>row.source === source);
    const filtered = all.filter(row=>[row.name,row.label,row.fir?'金勾':''].join(' ').toLowerCase().includes(q));
    if (tree) browser.draw(filters,list,tree,all,filtered,append,draw);
    else append(list,filtered);
    if (!list.childElementCount) list.textContent = q ? '没有匹配的需求' : '当前没有待补物品';
    function append(parent, group) {
      for (const row of group) parent.append(itemButton(row));
    }
    function itemButton(row) {
      const button = document.createElement('button');
      button.type = 'button';
      const text = document.createElement('span'), detail = document.createElement('small'), missing = document.createElement('b');
      const limit = discardHint(limits, row.itemId, row.fir, row.missing);
      detail.textContent = (row.fir ? '' : limit.short + ' · ') + row.label;
      text.append(row.name, detail);
      missing.textContent = (row.fir ? '金勾 · ' : '') + '缺 ' + row.missing;
      button.title = row.name + ' · ' + row.label + ' · ' + limit.detail;
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        choose(row);
      };
      button.append(carryArt(row.itemId, row.name), text, missing);
      return button;
    }
  }
  for (const tab of dialog.querySelectorAll('[data-source]')) tab.onclick = () => {
    source = tab.dataset.source;
    browser.reset();
    $('search').value = '';
    draw();
  };
  $('search').oninput = draw;
  $('close').onclick = () => dialog.close();
  qty.oninput = update;
  send.onclick = () => {
    if (!current()) return dialog.close();
    update();
    if (send.disabled) return;
    const records = context().records;
    const requests = carryRequests(records);
    const old = matchingRequest(requests, selected);
    if (!old && records.size >= 96) { status.textContent = '携带记录已满，请先撤回其他需求。'; return; }
    const token = old?.token || newCarryRequestToken(requests);
    if (!token) { status.textContent = '无法生成需求编号，请稍后重试。'; return; }
    const record = carryRequestRecord({ ...selected, count: qty.valueAsNumber, token });
    if (!record) { status.textContent = '需求信息无效，请重新打开。'; return; }
    save(old?.record, record);
    dialog.close();
  };
  return async () => {
    const snapshot = opened = context();
    $('title').textContent = '提出需求 · ' + snapshot.mapName;
    $('search').value = '';
    rows = null;
    browser.reset();
    dialog.showModal();
    place?.();
    drawOwn();
    draw();
    try {
      const [result, rules, data] = await Promise.all([read(),readDiscardLimits(),catalog?.().catch(()=>null)]);
      if (snapshot !== opened || !dialog.open) return;
      if (!current() || result.mode !== snapshot.mode) return dialog.close();
      rows = result.rows.map(r=>({...r,id:r.itemId}));
      if (previousCatalog !== data) {
        previousCatalog = data;
        tree = data && itemCategories(data);
      }
      if (filters) filters.hidden = !tree;
      limits = rules;
      drawOwn();
      draw();
    } catch {
      if (snapshot === opened && dialog.open) $('items').textContent = '读取当前需求失败，请稍后重新打开。';
    }
  };
}
