import { bindNeedOwner, localPreparations, mergePeerRequests } from './squad-needs.js';
import { carryHelp, carriedCount, setCarriedCount } from './quest-carry-view.js';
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
  let tree, previousCatalog, owner = '', generation = 0;
  const picker = $('owner');
  function assistance(row) {
    if (!owner || !row || row.fir) return null;
    const now = context();
    if (row.request) {
      const help = now.help;
      if (!help?.people.find(p => p.id === owner)?.records.has(row.request.record)) return null;
      const item = { id:row.itemId, request:row.request, taskCounts:new Map([[row.request.taskKey,row.missing]]) };
      return carryHelp(item,'peer:'+owner,help).edits[0];
    }
    // 没有明确请求时只记自己的备货，不替队友提出需求或向房间广播离线记录。
    const key = ['i:prep',now.scope,owner,row.source,row.itemId].join('|');
    return {key,mine:carriedCount(now.records,key),left:row.missing,local:true};
  }
  function setHelp(edit,n) {
    if (!edit || !current()) return;
    const records = context().records;
    if (n && !edit.mine && records.size >= 96) { status.textContent = '携带记录已满，请先撤回其他需求。'; return; }
    const next = new Set(records);
    setCarriedCount(next,edit.key,n);
    const prior = [...records].find(v => v.startsWith(edit.key+'|'));
    const record = [...next].find(v => v.startsWith(edit.key+'|'));
    save(prior,record);
    drawOwn();
    draw();
  }
  function current() {
    const now = context();
    return dialog.open && now.scope === opened.scope && now.epoch === opened.epoch && now.mode === opened.mode && now.room === opened.room &&
      now.map === opened.map && now.self === opened.self;
  }
  function drawOwn() {
    const pending = $('pending');
    pending.replaceChildren();
    if (owner) {
      const now = context();
      for (const {record,peerId,source:from,itemId:id,count:n} of localPreparations(now.records,now.scope)) {
        if (peerId !== owner) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = (from === 'task' ? '任务' : '藏身处') + ' · 已备 ' + itemName(id) + ' ×' + n + '　撤销';
        button.onclick = () => { if (current()) { save(record); drawOwn(); draw(); } };
        pending.append(button);
      }
      for (const row of rows || []) if (row.request) {
        const edit = assistance(row);
        if (!edit?.mine) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '已代带 ' + row.name + ' ×' + edit.mine + '　撤销';
        button.onclick = () => setHelp(assistance(row),0);
        pending.append(button);
      }
      return;
    }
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
    const edit = assistance(row);
    const old = !owner && row && matchingRequest(carryRequests(context().records), row);
    qty.max = String(Math.min(edit && !edit.local ? edit.left + edit.mine : row?.missing || 1, 9999));
    qty.value = String(Math.min(edit?.mine || old?.count || 1, +qty.max));
    qty.disabled = !row || !!row.fir || !+qty.max;
    send.textContent = row?.fir ? '无法代带' : owner ? (row?.request ? edit?.mine ? '更新代带' : '我代带' : edit?.mine ? '更新备货' : '本局备货')
      : old ? '更新需求' : '提出需求';
    update();
  }
  function update() {
    const edit = assistance(selected);
    const reason = selected?.fir ? '需在战局中找到，队友带入无法提供金勾。'
      : owner && selected && !edit ? '无法认领，请核对任务共享与当前地图。'
      : owner && edit && !edit.mine && !edit.left ? '队友已代带齐。'
      : !owner || selected?.request ? context().blocked : '';
    const ok = selected && qty.validity.valid && (!edit || edit.local || qty.valueAsNumber <= edit.left + edit.mine);
    send.disabled = !!reason || !ok;
    const note = edit?.local ? '仅自己可见 · ' : '';
    status.textContent = reason || (!selected ? '选择一件物品，核对游戏内转交限制。' : !ok ? '可填 1 至 ' + qty.max + ' 件'
      : note + selected.name + ' · ' + discardHint(limits, selected.itemId, selected.fir, qty.valueAsNumber).detail);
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
    if (!list.childElementCount) list.textContent = q ? '没有匹配的需求'
      : owner && !all.length ? (source === 'hideout' ? '没有共享的设施缺口' : '没有共享的任务物品') : '当前没有待补物品';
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
      button.dataset.itemId = row.itemId;
      button.dataset.fir = String(!!row.fir);
      button.disabled = !!row.fir;
      missing.textContent = (row.fir ? '√ 无法代带 · ' : '') + (row.known === false ? '总需 ' : '缺 ') + row.missing;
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
    if (send.disabled || selected?.fir) return;
    if (owner) return setHelp(assistance(selected),qty.valueAsNumber);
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
  async function load(id, itemId, refresh = false) {
    const token = ++generation;
    owner = id;
    const snapshot = opened;
    if (!refresh) {
      rows = null;
      $('search').value = '';
      browser.reset();
      drawOwn();
      draw();
    }
    try {
      const [result, rules, data] = await Promise.all([read(id),readDiscardLimits(),catalog?.().catch(()=>null)]);
      if (snapshot !== opened || !dialog.open || token !== generation) return;
      if (!current() || result.mode !== snapshot.mode) return dialog.close();
      const peers = result.peers || [];
      const peer = peers.find(p => p.id === owner);
      if (owner && (!peer || result.unavailable)) return load('');
      if (picker) bindNeedOwner(picker,peers,owner,id => load(id));
      $('title').textContent = (owner ? '帮队友带物品' : '提出需求') + ' · ' + snapshot.mapName;
      if (refresh && !owner) return;
      const needs = owner ? mergePeerRequests(result.rows,result.carried,itemName) : result.rows;
      rows = needs.map(r=>({...r,id:r.itemId}));
      if (previousCatalog !== data) {
        previousCatalog = data;
        tree = data && itemCategories(data);
      }
      if (filters) filters.hidden = !tree;
      limits = rules;
      const target = itemId && rows.find(r => r.itemId === itemId && !r.fir && r.source === 'hideout');
      if (target) $('search').value = target.name;
      drawOwn();
      draw();
      if (target) {
        const button = $('items').querySelector('button[data-item-id="'+itemId+'"][data-fir=false]');
        if (button) {
          const section = button.closest('details');
          if (section) section.open = true;
          button.click();
          button.scrollIntoView({block:'nearest'});
        }
      }
    } catch {
      if (snapshot !== opened || token !== generation || !dialog.open) return;
      choose(null);
      $('items').textContent = '读取当前需求失败，请稍后重新打开。';
    }
  }
  async function open({peerId = '',itemId} = {}) {
    const snapshot = opened = context();
    if (itemId) source = 'hideout';
    $('title').textContent = '提出需求 · ' + snapshot.mapName;
    if (!dialog.open) {
      dialog.showModal();
      place?.();
    }
    return load(peerId,itemId);
  }
  open.refresh = () => {
    if (!dialog.open) return;
    if (!current()) return dialog.close();
    return load(owner,null,!!rows);
  };
  return open;
}
