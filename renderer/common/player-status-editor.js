import { changeKind, changeSymbol } from './scan-changes.js';
import './player-state.js';
import './trader-level.js';

const { formatTraderLevel } = globalThis.AquaTraderLevel;

const { TRADER_IDS, normalizePlayerStatus, mergePlayerStatusReview } = globalThis.AquaPlayerState;
const traderIds = Object.values(TRADER_IDS);
const labels = { regular: 'PVP', pve: 'PVE', pvps: 'PVPS' };
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export { mergePlayerStatusReview };

const portrait = new Map(Object.entries(TRADER_IDS).map(([key, id]) => [id, 'app://data/trader-portraits/' + key + '.webp']));

export function playerBar(status, traderName, review = false) {
  const check = review ? '<input type="checkbox" name="apply" aria-label="采用结果">' : '';
  const pmc = review && status.pmcLevel == null ? '' :
    `<label class="player-pmc" ${review ? 'data-proposal="pmc"' : ''}>${check} PMC 等级 ${numberInput('pmc', 'PMC 等级', status.pmcLevel)}</label>`;
  const rows = review ? status.traders || [] : traderIds.map(traderId => ({ traderId, ...status.traders[traderId] }));
  return pmc + '<div class="trader-strip">' + rows.map(({ traderId, level, standing }) => {
    const id = portrait.has(traderId) ? traderId : '';
    const name = id ? escapeHtml(traderName(id)) : '选择商人';
    const prefix = review ? '' : id + '-';
    const identity = review && !id
      ? '<select name="trader" aria-label="识别的商人"><option value="">选择商人</option>' +
        traderIds.map(key => `<option value="${key}">${escapeHtml(traderName(key))}</option>`).join('') + '</select>'
      : `<strong>${name}</strong><input type="hidden" name="trader" value="${id}">`;
    return `<div class="trader-tile" data-trader="${id}" ${review ? 'data-proposal="trader"' : ''}>
      <img ${id ? 'src="' + portrait.get(id) + '"' : ''} alt="">${check}
      <div class="loyalty-corner" role="group" aria-label="${name} 信任度">
        ${[1, 2, 3, 4].map(n => `<button type="button" data-level="${n}" aria-pressed="${level === n}">${formatTraderLevel(n)}</button>`).join('')}
      </div>
      ${identity}<input type="hidden" name="${prefix}level" value="${escapeHtml(level)}">
      <small>未解锁 / 未知</small>
      <label>声望 ${numberInput(prefix + 'standing', name + ' 声望', standing, true)}</label>
    </div>`;
  }).join('') + '</div>';
}

function bindPlayerBar(root) {
  for (const tile of root.querySelectorAll('.trader-tile')) {
    const level = tile.querySelector('input[name$="level"]');
    const buttons = tile.querySelectorAll('[data-level]');
    for (const button of buttons) button.onclick = () => {
      level.value = level.value === button.dataset.level ? '' : button.dataset.level;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.level === level.value));
      level.dispatchEvent(new Event('change', { bubbles: true }));
    };
    tile.querySelector('select')?.addEventListener('change', event => {
      const src = portrait.get(event.target.value);
      if (src) tile.querySelector('img').src = src;
      else tile.querySelector('img').removeAttribute('src');
    });
  }
}

function mountCompactEditor(container, { mode, context, api, traderName, onSaved, onScan }) {
  let draft = normalizePlayerStatus(context.playerStatus);
  let saveQueue = Promise.resolve();
  const section = container.ownerDocument.createElement('div');
  section.className = 'compact-player';
  section.innerHTML = `<div class="player-toolbar">
    <strong>${labels[mode] || ''}</strong>
    <button class="recognition-entry" type="button" data-scan>识别 PMC 等级</button><button class="recognition-entry" type="button" data-scan>识别商人等级与声望</button></div>
    ${playerBar(draft, traderName)}
    <div role="status" class="player-status-message"></div>`;
  const message = section.querySelector('[role=status]');
  function save() {
    const status = normalizePlayerStatus(draft);
    saveQueue = saveQueue.then(async () => {
      try {
        const saved = await api.setPlayerStatus(mode, status);
        if (!saved?.playerStatus) throw Error('角色状态保存失败');
        message.textContent = '已保存';
        onSaved?.(saved);
      } catch (error) {
        message.textContent = error.message;
      }
    });
  }
  bindPlayerBar(section);
  const pmc = section.querySelector('[name=pmc]');
  pmc.onchange = () => {
    if (!pmc.reportValidity()) return;
    draft.pmcLevel = valueOf(pmc);
    save();
  };
  for (const row of section.querySelectorAll('[data-trader]')) {
    const id = row.dataset.trader;
    const standing = row.querySelector('input[type=number]');
    const level = row.querySelector('input[name$="level"]');
    level.onchange = () => {
      draft.traders[id] = { ...draft.traders[id], level: valueOf(level) };
      save();
    };
    standing.onchange = () => {
      if (!standing.reportValidity()) return;
      draft.traders[id] = { ...draft.traders[id], standing: valueOf(standing) };
      save();
    };
  }
  for (const button of section.querySelectorAll('[data-scan]')) button.onclick = onScan;
  container.replaceChildren(section);
  return section;
}

function numberInput(name, label, value, standing = false) {
  const constraints = standing ? 'min="-100" max="100" step="any"' : 'min="1" max="100" step="1"';
  return '<input type="number" name="' + name + '" aria-label="' + escapeHtml(label) + '" ' + constraints +
    ' value="' + escapeHtml(value) + '" placeholder="未知">';
}

const valueOf = input => input.value === '' ? null : Number(input.value);

// The host supplies mode and context so the same editor can be mounted from
// another renderer without reading library state or switching the game mode.
export function mountPlayerStatusEditor(container, { mode, context, api, traderName = id => id, onSaved, onScan, compact = false }) {
  if (compact) return mountCompactEditor(container, { mode, context, api, traderName, onSaved, onScan });
  const status = normalizePlayerStatus(context.playerStatus);
  const section = container.ownerDocument.createElement('section');
  section.className = 'player-status';
  section.innerHTML = '<h2>角色状态 · ' + escapeHtml(labels[mode] || mode) + '</h2>' +
    '<p class="muted">各模式分别保存。未知的等级不会计入已解锁；此页不改变游戏内进度。</p>' +
    '<form class="player-status-form"><fieldset><legend>手动编辑</legend>' +
    playerBar(status, traderName) +
    '<div class="player-status-actions"><button type="submit">保存角色状态</button>' +
    '<button class="recognition-entry" type="button" data-scan>打开商人总览识别</button></div></fieldset></form>' +
    '<p class="player-status-message" role="status" aria-live="polite"></p>';
  // 设置对话框外层已有表单，内层提交必须留在角色编辑器中。
  if (onScan) {
    const quick = section.ownerDocument.createElement('button');
    quick.type = 'button';
    quick.className = 'recognition-entry';
    quick.textContent = '识别 PMC 等级';
    quick.onclick = onScan;
    section.querySelector('.player-pmc').after(quick);
    section.querySelector('[data-scan]').textContent = '识别商人等级与声望';
  }
  container.replaceChildren(section);
  bindPlayerBar(section);
  const form = section.querySelector('.player-status-form');
  const fieldset = form.querySelector('fieldset');
  const scan = section.querySelector('[data-scan]');
  const message = section.querySelector('.player-status-message');
  let busy = false;
  function readDraft() {
    return {
      pmcLevel: valueOf(form.elements.namedItem('pmc')),
      traders: Object.fromEntries(traderIds.map(id => [id, {
        level: valueOf(form.elements.namedItem(id + '-level')),
        standing: valueOf(form.elements.namedItem(id + '-standing')),
      }])),
    };
  }
  function writeDraft(draft) {
    form.elements.namedItem('pmc').value = draft.pmcLevel ?? '';
    for (const id of traderIds) {
      form.elements.namedItem(id + '-level').value = draft.traders[id]?.level ?? '';
      form.elements.namedItem(id + '-standing').value = draft.traders[id]?.standing ?? '';
    }
  }
  function setBusy(value) {
    busy = value;
    fieldset.disabled = value;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const draft = readDraft();
    setBusy(true);
    message.textContent = '正在保存…';
    try {
      const saved = await api.setPlayerStatus(mode, normalizePlayerStatus(draft));
      if (!saved?.playerStatus) throw new Error('没有返回角色状态');
      writeDraft(saved.playerStatus);
      message.textContent = '已保存 ' + (labels[mode] || mode) + ' 角色状态。';
      onSaved?.(saved);
    } catch (error) {
      message.textContent = '保存失败。' + (error?.message || '');
    } finally {
      setBusy(false);
    }
  });
  scan.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    message.textContent = '';
    try {
      if (onScan) return await onScan();
      if (!await api.openCollectionShot('traders', mode)) throw new Error('主界面暂时无法打开');
    } catch (error) {
      message.textContent = '打开商人总览失败。' + (error?.message || '');
    } finally {
      setBusy(false);
    }
  });
  return section;
}

// 商人卡片和分类复选框分处长列表两端。勾选条目时同步更新该组与公共确认按钮。
export function mountMixedTraderReview(group, panel, screenshots, options, update) {
  const editor = mountTraderStatusScan(panel, {
    ...options, onBusy: () => {},
    onSelection: selected => {
      group.check.checked = selected;
      update();
    },
  });
  editor.review(screenshots.map((shot, i) => ({ ...shot, name: group.labels[i] || '第 ' + (i + 1) + ' 张' })));
  const form = panel.querySelector('form');
  form.addEventListener('input', event => { if (event.target.name !== 'apply') update(); });
  form.addEventListener('change', event => { if (event.target.name !== 'apply') update(); });
  group.issue = () => editor.readReview().issue;
  group.apply = async () => !!(await editor.applyReview());
}

export function mountTraderStatusScan(panel, { mode, api, traderName, onBusy, currentStatus, onReview, onApplied, onSelection }) {
  const message = panel.querySelector('[role="status"]');
  const review = panel.querySelector('.player-status-review');
  panel.querySelector('#trader-shot-mode').textContent = labels[mode] || mode;
  message.textContent = '';
  review.replaceChildren();
  let busy = false;
  function setBusy(value) {
    busy = value;
    const fields = review.querySelector('fieldset');
    if (fields) fields.disabled = value;
    onBusy(value);
  }
  recognize.review = showReview;
  return recognize;
  async function recognize(token) {
    if (busy || (token && review.querySelector('form'))) {
      message.textContent = '请先保存或关闭本次结果，再截下一张。';
      return;
    }
    setBusy(true);
    message.textContent = '正在识别截图…';
    try {
      const result = token ? await api.recognizeTraderStatus(token) : await api.recognizeTraderStatus();
      if (result?.canceled) { message.textContent = ''; return; }
      if (!Array.isArray(result?.screenshots)) throw new Error('没有返回识别结果');
      showReview(result.screenshots);
      onReview?.(!!review.querySelector('[data-proposal]'));
      message.textContent = '';
    } catch (error) {
      message.textContent = '截图识别失败。' + (error?.message || '');
    } finally {
      setBusy(false);
    }
  };

  function showReview(screenshots) {
    let count = 0;
    const groups = screenshots.map(shot => {
      const cards = playerBar(shot, traderName, true);
      const n = (shot.pmcLevel != null ? 1 : 0) + (shot.traders?.length || 0);
      count += n;
      return '<section class="player-review-source"><h3>' + escapeHtml(shot.name || '截图') + '</h3>' + (n ? cards :
        '<p class="muted">没有识别到可用的等级或声望。</p>') + (shot.text ?
        '<details><summary>识别原文</summary><pre>' + escapeHtml(shot.text) + '</pre></details>' : '') + '</section>';
    }).join('');
    review.innerHTML = '<form novalidate><fieldset><legend>核对识别结果</legend>' +
      '<p class="muted">勾选并修正要采用的结果。空白字段会保留原值。</p>' +
      (count ? '<div class="player-status-actions"><button type="button" data-select="all">全选</button>' +
        '<button type="button" data-select="none">全不选</button></div>' : '') + groups + '</fieldset></form>';
    const notifySelection = () => onSelection?.(!!review.querySelector('[name="apply"]:checked'));
    if (onSelection) for (const check of review.querySelectorAll('[name="apply"]')) check.addEventListener('change', notifySelection);
    for (const button of review.querySelectorAll('[data-select]')) {
      button.addEventListener('click', () => {
        for (const input of review.querySelectorAll('[name="apply"]')) input.checked = button.dataset.select === 'all';
        notifySelection();
      });
    }
    bindPlayerBar(review);
    const old = normalizePlayerStatus(currentStatus?.());
    for (const section of review.querySelectorAll('.player-review-source')) {
      const rows = [...section.querySelectorAll('[data-proposal]')];
      function classify(row) {
        for (const badge of row.querySelectorAll('span[data-change]')) badge.remove();
        const pmc = row.dataset.proposal === 'pmc';
        const trader = old.traders[row.querySelector('[name=trader]')?.value];
        const fields = pmc ? [['pmc', old.pmcLevel]] : [['level', trader?.level], ['standing', trader?.standing]];
        const kinds = [];
        for (const [key, previous] of fields) {
          const input = row.querySelector(`[name="${key}"]`);
          if (input.value === '') continue;
          const kind = changeKind(previous, Number(input.value));
          kinds.push(kind);
          const badge = document.createElement('span');
          badge.dataset.change = kind;
          badge.textContent = `${previous ?? '未知'} ${changeSymbol(kind)}`;
          (key === 'standing' ? input.parentElement : input).before(badge);
        }
        const changes = new Set(kinds.filter(k => k !== 'same'));
        row.dataset.change = changes.size > 1 ? 'mixed' : [...changes][0] || (kinds.length ? 'same' : 'skip');
      }
      for (const row of rows) {
        classify(row);
        row.addEventListener('change', event => {
          if (event.target.name === 'apply') return;
          classify(row);

        });
      }

    }
    review.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (onApplied) void recognize.applyReview();
    });
    recognize.readReview = () => {
      const picked = [...review.querySelectorAll('[data-proposal]')].filter(row => row.querySelector('[name="apply"]').checked);
      const first = review.querySelector('[name="apply"]');
      if (!picked.length) return { issue: { target: first, message: first
        ? '请勾选 PMC 等级或至少一位商人，或取消同步此分类'
        : '没有识别到等级或商人，请取消同步此分类' } };
      const rows = [];
      for (const row of picked) {
        const pmc = row.querySelector('[name=pmc]');
        const standing = row.querySelector('[name=standing]');
        const number = pmc || standing;
        if (!number.validity.valid) return { issue: { target: number,
          message: pmc ? 'PMC 等级应为 1 到 100 的整数' : '商人声望应在 -100 到 100 之间' } };
        const trader = row.querySelector('[name=trader]');
        if (trader && !trader.value) return { issue: { target: trader, message: '请为勾选的结果指定商人' } };
        const level = row.querySelector('[name=level]');
        if (!number.value && !level?.value) return { issue: { target: number,
          message: pmc ? '请填写 PMC 等级或取消勾选' : '请选择信任度或填写声望，也可以取消勾选' } };
        rows.push(pmc ? { pmcLevel: valueOf(pmc) } : {
          traderId: trader.value, level: valueOf(level), standing: valueOf(standing),
        });
      }
      // 复用保存时的冲突判定。仅在有冲突时回查第一个引起冲突的条目。
      const current = currentStatus?.();
      try { mergePlayerStatusReview(current, rows); }
      catch (error) {
        const index = rows.findIndex((_, i) => {
          try { mergePlayerStatusReview(current, rows.slice(0, i + 1)); return false; }
          catch { return true; }
        });
        return { issue: { target: picked[index].querySelector('[name=apply]'), message: error.message } };
      }
      return { rows };
    };
    recognize.applyReview = async () => {
      if (busy) return;
      const { rows, issue } = recognize.readReview();
      if (issue) {
        message.textContent = issue.message;
        issue.target?.focus();
        return;
      }
      setBusy(true);
      try {
        await api.applyTraderStatusScan(mode, rows);
        review.replaceChildren();
        message.textContent = '已保存 ' + (labels[mode] || mode) + ' 角色状态。';
        onApplied?.();
        return true;
      } catch (error) {
        message.textContent = error.message;
        if (onSelection) throw error;
      } finally {
        setBusy(false);
      }
    };
  }
}
