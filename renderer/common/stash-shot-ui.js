(function (root) {
  'use strict';
  function wire({ api, getMode, panel, jobs, groupScanRows, onState = () => {}, onSubmitted = () => {}, onRoiChange, onConfirmed = (_result) => {}, onStatus = (_message) => {} }) {
    const doc = panel.ownerDocument;
    const $ = id => panel.querySelector('#' + id);
    const rows = $('stash-shot-rows'), status = $('stash-shot-status'), unresolved = $('stash-shot-unresolved');
    const make = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };
    const button = (label, handler) => {
      const btn = make('button', '', label);
      btn.type = 'button'; btn.addEventListener('click', handler); return btn;
    };
    const controls = make('div', 'stash-shot-controls');
    const roiLabel = make('label', 'stash-shot-mode', '识别范围');
    const roi = make('select');
    for (const [value, text] of [['auto', '自动（优先容器）'], ['container', '打开的容器'], ['stash', '右侧仓库']]) {
      const option = make('option', '', text); option.value = value; roi.append(option);
    }
    roiLabel.append(roi); controls.append(roiLabel);
    roi.addEventListener('change', async () => {
      if (busy || !capturing || !onRoiChange) return;
      busy = true; updateButtons();
      try { await onRoiChange(roi.value); }
      finally { busy = false; updateButtons(); }
    });
    const countLabel = make('label', 'stash-shot-mode', '默认勾选');
    const countMode = make('select', 'stash-shot-count-mode');
    for (const [value, text] of [['smart', '智能（按需求）'], ['fir', '带√'], ['all', '全部']]) {
      const option = make('option', '', text); option.value = value; countMode.append(option);
    }
    countMode.value = 'smart';
    countLabel.append(countMode); controls.append(countLabel);
    const fileHeader = make('div', 'stash-shot-file-header');
    const fileCount = make('span');
    const fileList = make('div', 'stash-shot-files');
    const capture = make('div', 'stash-shot-capture');
    fileHeader.append(fileCount); capture.append(fileHeader, fileList);
    rows.before(controls);
    rows.before(capture);
    const compare = make('div', 'stash-shot-comparison');
    const summary = make('span');
    const all = button('全选', () => setAll(true));
    const none = button('全不选', () => setAll(false));
    compare.append(summary, all, none); rows.before(compare); compare.hidden = true;
    const search = make('input', 'stash-item-search');
    search.placeholder = '输入物品名或简称';
    const matches = make('select', 'stash-item-matches');
    matches.setAttribute('aria-label', '待添加物品');
    const insert = button('添加物品', () => {
      const item = result?.catalog?.find(row => row.itemId === matches.value);
      if (!item || busy) return;
      const existing = cards.find(card => card.itemId === item.itemId);
      if (existing) {
        existing.checked.checked = true;
        existing.node.closest?.('details')?.setAttribute('open', '');
        existing.input.focus?.();
      } else {
        const row = { ...item, count: 1, foundInRaidCount: 0, manual: true };
        appendCard(row);
        rows.prepend(cards.at(-1).node);
      }
      updateButtons();
    });
    function replaceItem(card) {
      const item = result?.catalog?.find(row => row.itemId === matches.value);
      if (!item) { report('请先在上方搜索并选择正确物品。'); search.focus(); return; }
      if (cards.some(other => other.itemId === item.itemId)) {
        report('该物品已在清单中，请直接修改数量。');
        return;
      }
      const count = Number(card.input.value), foundInRaidCount = Number(card.firInput.value);
      if (!card.input.value || !card.firInput.value || ![count, foundInRaidCount].every(n => Number.isSafeInteger(n) && n >= 0)
          || foundInRaidCount > count) { report('请先修正该行数量。'); return; }
      card.remove.click();
      appendCard({ ...item, count, foundInRaidCount, manual: true });
      rows.prepend(cards.at(-1).node);
      updateButtons();
      report('已替换为' + item.name + '，请核对数量。');
    }
    function findItems() {
      matches.replaceChildren();
      const q = search.value.trim().toLowerCase();
      if (q) for (const item of result?.catalog || []) {
        if (![item.name, item.short, item.nameEn].some(s => s?.toLowerCase().includes(q))) continue;
        const option = make('option', '', item.name);
        option.value = item.itemId;
        matches.append(option);
        if (matches.children.length === 60) break;
      }
      insert.disabled = busy || !matches.children.length;
    }
    search.addEventListener('input', findItems);
    const editor = make('div', 'stash-shot-controls');
    editor.append(search, matches, insert);
    rows.before(editor);
    editor.hidden = true;
    const selectedFiles = new Set();
    let canApply = false;
    let files = [], cards = [], result = null, active = false, capturing = false, busy = false, unsubscribe = null, captureId = null;
    let captureMode;
    const report = message => { status.textContent = message || ''; onStatus(message || ''); };
    const validCount = input => input.value !== '' && Number.isSafeInteger(Number(input.value)) && Number(input.value) >= 0;
    function reviewIssue(selected = cards.filter(card => card.checked.checked)) {
      if (cashCheck?.checked) {
        const bad = cashInputs.find(i => !/^\d+$/.test(amount(i)) || !Number.isSafeInteger(Number(amount(i))));
        if (bad) return { target: bad, message: '请核对三种货币的非负整数余额，或取消同步货币。' };
      }
      for (const { input, firInput, source } of selected) {
        if (!validCount(input)) return { target: input, message: source.name + '的总数应为非负整数' };
        if (!validCount(firInput)) return { target: firInput, message: source.name + '的带√数量应为非负整数' };
        if (Number(firInput.value) > Number(input.value)) return { target: firInput, message: source.name + '的带√数量不能超过总数' };
      }
      if (!selected.length && !result?.catalog?.some(item => item.expected)) {
        return { target: cards[0]?.checked || search, message: '请勾选或添加物品，或取消同步此分类' };
      }
    }
    function updateButtons() {
      roi.disabled = busy || !!result;
      countMode.disabled = busy;
      all.disabled = none.disabled = search.disabled = matches.disabled = busy;
      insert.disabled = busy || !matches.children.length;
      const selected = cards.filter(card => card.checked.checked);
      canApply = !busy && active && !!result && result.mode === getMode() && !reviewIssue(selected);
      onState({ capturing, busy, canApply, files: files.length, selected: selectedFiles.size });
      const sell = cards.filter(card => card.source.canSell && !card.source.quantityUncertain && validCount(card.input)
        && validCount(card.firInput) && Number(card.firInput.value) <= Number(card.input.value) && Number(card.input.value) > 0).length;
      const advice = result?.saleStatus === 'unavailable' ? ' · 需求数据不全，暂停建议'
        : sell || result?.saleStatus === 'ready' ? ` · 可卖 ${sell} 种` : '';
      summary.textContent = `识别 ${cards.length} 种 · 已选 ${selected.length} 种` + advice;
      for (const card of cards) {
        if (card.hint) card.hint.hidden = !validCount(card.input) || !validCount(card.firInput)
          || Number(card.firInput.value) > Number(card.input.value) || Number(card.input.value) === 0;
        card.replace.disabled = card.remove.disabled = card.checked.disabled = busy;
        card.input.disabled = card.firInput.disabled = busy;
        card.node.classList.toggle('selected', card.checked.checked);
        for (const [input, prior, output] of [[card.input, card.previous, card.delta], [card.firInput, card.previousFir, card.firDelta]]) {
          const delta = Number(input.value) - prior;
          output.textContent = !validCount(input) || !Number.isSafeInteger(delta) ? '—' : delta > 0 ? `+${delta}` : `${delta}`;
          output.classList.toggle('increase', delta > 0);
          output.classList.toggle('decrease', delta < 0);
        }
      }
      for (const input of fileList.querySelectorAll('button,input')) input.disabled = busy;
    }
    function setAll(value) { for (const card of cards) card.checked.checked = value; updateButtons(); }
    function clearPreview() {
      cash.replaceChildren();
      cashCheck = null; cashInputs = [];
      editor.hidden = true;
      result = null; cards = []; rows.replaceChildren(); compare.hidden = true; unresolved.hidden = true;
      unresolved.querySelector('pre').textContent = ''; updateButtons();
    }
    function refreshCapture() {
      const phase = jobs?.get('stash')?.phase;
      capture.hidden = !!result || !active;
      fileList.hidden = !capturing;
      if (capturing) {
        fileCount.textContent = files.length ? `已收 ${files.length} 张 · 已选 ${selectedFiles.size} 张` : '正在收集，等待游戏截图或手动导入';
      } else {
        fileCount.textContent = phase === 'ready' ? '上一批仓库物品待核对，已暂停收图。请核对结果或重新收集。'
          : phase === 'running' ? '上一批仓库物品正在识别，暂不收图。' : '尚未收图，请点击「开始收集」。';
      }
    }
    function renderFiles() {
      fileList.replaceChildren();
      refreshCapture();
      if (!files.length) root.SunMapShotPanel.empty(fileList);
      for (const file of files) {
        const tile = make('div', 'stash-shot-file');
        const checked = make('input'); checked.type = 'checkbox'; checked.checked = selectedFiles.has(file.name);
        checked.setAttribute('aria-label', '选择截图 ' + file.name);
        checked.addEventListener('change', () => {
          if (checked.checked) selectedFiles.add(file.name); else selectedFiles.delete(file.name);
          fileCount.textContent = `已收 ${files.length} 张 · 已选 ${selectedFiles.size} 张`; updateButtons();
        });
        const thumbnail = make('img'); thumbnail.alt = ''; thumbnail.loading = 'lazy';
        if (typeof file.thumb === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/.test(file.thumb)) thumbnail.src = file.thumb;
        const remove = button('×', async () => {
          if (busy) return;
          try {
            const state = await api.stashShotRemove(file.name, file.token);
            if (capturing && state?.id === captureId) syncFiles(state);
          }
          catch (error) { report(error.message || String(error)); }
        });
        remove.setAttribute('aria-label', '移除截图 ' + file.name);
        tile.title = file.name; tile.append(checked, thumbnail, remove); fileList.append(tile);
      }
      updateButtons();
    }
    function syncFiles(state) {
      const old = new Set(files.map(file => file.name));
      files = (state?.files || []).filter(file => typeof file.name === 'string');
      for (const file of files) if (!old.has(file.name)) selectedFiles.add(file.name);
      const names = new Set(files.map(file => file.name));
      for (const name of selectedFiles) if (!names.has(name)) selectedFiles.delete(name);
      renderFiles();
    }
    function onFile(file) {
      if (!active || !capturing || !file || (captureId && !file.token?.startsWith(captureId + ':')) ||
          typeof file.name !== 'string' || files.some(existing => existing.name === file.name)) return;
      files.push(file); selectedFiles.add(file.name); renderFiles();
    }
    const cash = make('div', 'stash-cash-preview');
    let cashCheck, cashInputs = [];
    const amount = input => String(input.value).replace(/[\s,，]/gu, '');
    const formatCash = n => n == null ? '' : Number(n).toLocaleString('en-US').replace(/,/g, ' ');
    status.after(cash);
    function renderCash(data) {
      cash.replaceChildren();
      const source = data.balances || data.previousBalances;
      const toggle = make('label');
      cashCheck = make('input');
      cashCheck.type = 'checkbox'; cashCheck.checked = !!data.balances;
      cashCheck.addEventListener('change', updateButtons);
      toggle.append(cashCheck, make('strong', '', data.balances ? '同步货币' : '同步货币（未识别，默认保留原余额）'));
      cash.append(toggle);
      cashInputs = [['rub', '₽'], ['eur', '€'], ['usd', '$']].map(([key, symbol]) => {
        const label = make('label', '', symbol + ' ');
        const input = make('input');
        input.type = 'text'; input.inputMode = 'numeric';
        input.name = key; input.value = formatCash(source?.[key]);
        input.addEventListener('input', () => { cashCheck.checked = true; updateButtons(); });
        input.addEventListener('blur', () => {
          if (/^\d+$/.test(amount(input)) && Number.isSafeInteger(Number(amount(input)))) input.value = formatCash(amount(input));
        });
        label.append(input); cash.append(label);
        return input;
      });
    }
    function showPreview(data) {
      clearPreview(); result = data;
      refreshCapture();
      renderCash(data);
      search.value = ''; findItems(); editor.hidden = !data.catalog;
      for (const row of data.rows || []) appendCard(row);
      groupScanRows?.(rows, cards.map(card => card.node));
      compare.hidden = false;
      const review = data.unresolved || [];
      unresolved.hidden = !review.length;
      unresolved.querySelector('summary').textContent = '待核对（' + review.length + '）';
      unresolved.querySelector('pre').textContent = review.map(r => r.text + ' · ' + r.reason).join('\n');
      updateButtons();
    }
    function appendCard(row) {
      const node = make('div', 'stash-shot-card');
      const checked = make('input'); checked.type = 'checkbox';
      const previous = Number(row.previousTotal ?? row.expected?.total ?? row.previousHeld ?? 0);
      const previousFir = Number(row.previousFir ?? row.expected?.fir ?? previous);
      const firCount = Math.min(row.count, Math.max(0, Number(row.foundInRaidCount) || 0));
      const useFir = countMode.value === 'fir' || (countMode.value === 'smart' && row.requiresFirOnly === true);
      checked.checked = row.manual || (!row.quantityUncertain && (!useFir || firCount > 0));
      checked.setAttribute('aria-label', '同步 ' + row.name);
      const image = make('button', 'stash-shot-icon', '□');
      image.type = 'button';
      image.setAttribute('data-item-detail', row.itemId);
      image.setAttribute('aria-label', '查看' + row.name + '详情');
      if (typeof row.iconUrl === 'string' && /^app:\/\/data\/item-icons\/[a-zA-Z0-9_-]+\.webp$/.test(row.iconUrl)) {
        const img = make('img'); img.alt = ''; img.loading = 'lazy';
        img.addEventListener('error', () => img.remove()); img.src = row.iconUrl; image.append(img);
      }
      const description = make('div', 'stash-shot-description');
      const name = make('button', 'stash-shot-name', row.name);
      name.type = 'button';
      name.setAttribute('data-item-copy', row.name);
      description.append(name);
      let hint;
      if (result.saleStatus === 'ready' && row.quantityUncertain) {
        description.append(make('small', 'stash-review', '待核对 · 堆叠数量不确定'));
      } else if (!row.quantityUncertain && (row.canSell || row.keepReason)) {
        hint = row.canSell ? make('small', 'stash-sale', '可卖 · ' + (row.source || '任务和藏身处暂无需求'))
          : make('small', 'stash-keep', '保留 · ' + row.keepReason);
        hint.title = [...(row.keepDetails || []), row.saleNote].filter(Boolean).join('\n');
        description.append(hint);
      }
      if (row.labels?.length) description.append(make('small', '', [...new Set(row.labels)].join(' / ')));
      description.append(make('small', 'stash-shot-count-basis', useFir ? (firCount ? '优先带√' : '无√，未选') : '按总数'));
      const numbers = make('div', 'stash-shot-numbers');
      const recognized = make('span', 'stash-shot-recognized', `总数 ${row.count} · √ ${firCount}`), held = make('span', '', `现有 ${previous} · √ ${previousFir}`);
      const input = make('input'); input.type = 'number'; input.min = '0'; input.step = '1'; input.value = String(row.count);
      input.setAttribute('aria-label', '同步总数 ' + row.name);
      const firInput = make('input'); firInput.type = 'number'; firInput.min = '0'; firInput.step = '1'; firInput.value = String(firCount);
      firInput.setAttribute('aria-label', '同步带√数量 ' + row.name);
      const edit = make('label', 'stash-shot-edit', '总数'); edit.append(input);
      const firEdit = make('label', 'stash-shot-edit', '带√'); firEdit.append(firInput);
      const delta = make('span', 'stash-shot-delta');
      const firDelta = make('span', 'stash-shot-delta');
      const edits = make('div', 'stash-shot-edits'); edits.append(edit, delta, firEdit, firDelta);
      if (row.stackCount != null) description.append(make('small', '', '识别堆叠总数 ' + row.stackCount));
      if (row.quantityUncertain) description.append(make('small', 'stash-shot-quantity-note', '有堆叠按 1 计入，请核对并修改同步总数'));
      const estimate = make('small');
      const showEstimate = () => { estimate.textContent = '物资小计 ₽ ' + (row.subtotal != null && Number(input.value) === row.count ? row.subtotal : (Number(row.fullUnitPrice ?? row.unitPrice) || 0) * (Number(input.value) || 0)).toLocaleString() + (row.conditionText && Number(input.value) === row.count ? ' · ' + row.conditionText : ''); };
      input.addEventListener('input', showEstimate);
      showEstimate();
      if (row.unitPrice != null) description.append(estimate);
      numbers.append(recognized, held, edits); node.append(checked, image, description, numbers); rows.append(node);
      checked.addEventListener('change', updateButtons);
      input.addEventListener('input', updateButtons);
      firInput.addEventListener('input', updateButtons);
      if (groupScanRows) {
        const changes = [row.count - previous, firCount - previousFir];
        node.dataset.change = row.quantityUncertain ? 'skip' : changes.every(n => n === 0) ? 'same'
          : row.canSell && result.sellFirst ? 'sell' : Math.min(...changes) < 0
          ? (Math.max(...changes) > 0 ? 'mixed' : 'down') : Math.max(...changes) > 0 ? 'up' : 'same';
      }
      const remove = button('删除', () => {
        if (busy) return;
        const group = node.closest?.('details');
        node.remove();
        cards = cards.filter(card => card.node !== node);
        if (group) {
          const size = group.querySelectorAll('.stash-shot-card').length;
          if (!size) group.remove();
          else group.querySelector('summary').textContent = group.querySelector('summary').textContent.replace(/\d+$/, size);
        }
        updateButtons();
      });
      const replace = button('替换为所选', () => replaceItem(card));
      const card = { node, hint, checked, input, firInput, delta, firDelta, previous, previousFir, itemId: row.itemId, remove, replace, source: row };
      description.append(remove, replace);
      cards.push(card);
    }
    function preview(screenshotIds, background) {
      if (busy || !capturing || (screenshotIds && !screenshotIds.length)) return;
      const mode = getMode(), roiMode = roi.value;
      if (mode !== captureMode) return report('采集期间已切换游戏模式，请切回原模式或取消后重新采集。');
      const submitted = jobs.start('stash', mode, async ({ requestId }) => {
        return await api.questInventoryStashPreview({ mode, roiMode, requestId, ...(captureId ? { captureId } : {}), ...(screenshotIds ? { screenshotIds } : {}) });
      });
      if (!submitted) return;
      capturing = false;
      clearPreview();
      void onSubmitted(background);
    }
    function openReview(job) {
      if (!active || job.phase !== 'ready' || result) return false;
      if (job.mode !== getMode()) { report('游戏模式已切换，请重新识别。'); return false; }
      showPreview(job.result);
      report(cards.length ? '请核对总数和带√数量，误识可在上方搜索正确物品，再点原行的「替换为所选」。' : '未识别到物品，可手动添加。确认空清单将清空库存。');
      return true;
    }
    countMode.addEventListener('change', () => {
      if (result) {
        for (const card of cards) {
          const source = card.source;
          if (source.manual) continue;
          const useFir = countMode.value === 'fir' || (countMode.value === 'smart' && source.requiresFirOnly === true);
          const total = Number(card.input.value), fir = Number(card.firInput.value);
          card.checked.checked = card.input.value !== '' && card.firInput.value !== ''
            && Number.isSafeInteger(total) && Number.isSafeInteger(fir) && fir <= total
            && !source.quantityUncertain && (!useFir || fir > 0);
          card.node.querySelector('.stash-shot-count-basis').textContent = useFir ? (fir ? '优先带√' : '无√，未选') : '按总数';
        }
        updateButtons();
        report('已更新默认勾选。');
      }
    });
    roi.addEventListener('change', () => { clearPreview(); report('范围已更改，请重新识别。'); });
    async function apply(mixed = false) {
      if (!canApply || busy || result.mode !== getMode()) return;
      if (!cards.some(card => card.checked.checked && Number(card.input.value))) {
        const preview = result;
        if (!await root.appDialog.confirm('清单为空，确认清空当前模式的全部记录库存？') ||
            busy || !canApply || result !== preview || result.mode !== getMode()) return false;
      }
      busy = true; updateButtons();
      const { mode } = result;
      const selected = cards.filter(card => card.checked.checked)
        .map(card => ({ itemId: card.itemId, total: Number(card.input.value), fir: Number(card.firInput.value) }));
      let changes;
      try {
        const balances = cashCheck?.checked ? Object.fromEntries(cashInputs.map(i => [i.name, Number(amount(i))])) : undefined;
        changes = await api.questInventoryStashConfirm({ mode, rows: selected, ...(balances && { balances }), ...(mixed && { mixed: true }) });
      } catch (error) {
        if (mixed) throw error;
        report(error?.message || error || '同步失败，请重试。');
        return;
      } finally { busy = false; updateButtons(); }
      clearPreview();
      const count = changes?.length ?? selected.length;
      report(`已同步 ${count} 种。`);
      if (mixed) return true;
      // Closing via the map calls deactivate(), which requires busy to be clear.
      try { await onConfirmed({ mode, changes, count }); }
      catch (error) { report(`已同步 ${count} 种，关闭失败：${error?.message || error || '请手动关闭'}`); }
    }
    async function activate() {
      if (active) return;
      active = true; busy = true; clearPreview(); report('');
      try {
        if (['running', 'ready'].includes(jobs.get('stash')?.phase)) return;
        unsubscribe = api.onStashShotFile(onFile);
        const state = await api.stashShotState();
        const captureState = state?.active ? state : await api.stashShotStart();
        capturing = !!captureState?.active;
        captureId = captureState?.id;
        captureMode = captureState?.gameMode ?? getMode();
        syncFiles(captureState);
        return { id: captureId, roiMode: roi.value };
      } catch (error) {
        active = false; if (typeof unsubscribe === 'function') unsubscribe(); unsubscribe = null; throw error;
      } finally { busy = false; refreshCapture(); updateButtons(); }
    }
    async function deactivate() {
      if (busy) { report('仓库识别正在运行，请稍候。'); return false; }
      if (!active) return true;
      busy = true; updateButtons();
      try {
        const state = capturing ? await api.stashShotStop() : null;
        if (state?.active) { report('仓库截图仍在处理中，请稍候。'); return false; }
        active = capturing = false;
        captureId = null;
        captureMode = null;
        if (typeof unsubscribe === 'function') unsubscribe(); unsubscribe = null;
        syncFiles({ files: [] }); clearPreview(); report(''); return true;
      } finally { busy = false; updateButtons(); }
    }
    updateButtons();
    return { activate, deactivate, refreshCapture, refreshMode: updateButtons, openReview, reviewIssue, setAll,
      openMixed(data) { active = true; showPreview(data); }, apply, scan: background => preview([...selectedFiles], background) };
  }
  root.AquaStashShotUI = { wire };
  if (typeof module !== 'undefined' && module.exports) module.exports = { wire };
})(typeof window !== 'undefined' ? window : globalThis);
