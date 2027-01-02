import { changeKind, changeSymbol, groupScanRows } from './scan-changes.js';
import './player-state.js';
import * as progressData from './progress-data.js';
import { profileIcon } from './profile-icons.js';
import { traderPortraitUrl } from './mascot-portraits.js';
import { standingProgressHtml } from './flea-standing.js';
import { restockPanel, restockTimer } from './trader-restock.js';
import { skillInfo, skillProgress } from './skill-catalog.js';
import { levelProgress } from './level-progress.js';
export { levelProgress };
const { skills, startingSkills } = globalThis.SunMapProgress || progressData.default;
import './trader-level.js';

const { formatTraderLevel } = globalThis.AquaTraderLevel;

const { TRADER_IDS, normalizePlayerStatus, mergePlayerStatusReview, skillXpTarget } = globalThis.AquaPlayerState;
const traderIds = Object.values(TRADER_IDS);
const labels = { regular: 'PVP', pve: 'PVE', pvps: 'PVPS' };
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export { mergePlayerStatusReview };

const traderSlugs = new Map(Object.entries(TRADER_IDS).map(([key, id]) => [id, key]));

// 重叠截图按角色、技能 ID 和商人 ID 合并。相互矛盾的值留作独立候选，不能后图覆盖前图。
export function collectProfileRows(screenshots) {
  const groups = new Map();
  function add(key, identity, fields, source) {
    const filled = Object.entries(fields).filter(([, value]) => value != null);
    if (!filled.length) return;
    if (!groups.has(key)) groups.set(key, []);
    const candidates = groups.get(key);
    const matches = candidates.filter(row => filled.every(([k, v]) => row[k] == null || row[k] === v));
    // 一张仅识别出部分字段的截图可能与多项冲突候选吻合，不能随意配对。
    if (matches.some(row => filled.every(([k, v]) => row[k] === v))) return;
    const row = matches.length === 1 ? matches[0] : { ...identity, sources: [] };
    if (row !== matches[0]) candidates.push(row);
    Object.assign(row, Object.fromEntries(filled));
    row.sources.push(source);
  }
  screenshots.forEach(({ pmcLevel, pmcXp, skills: found, traders, fleaStanding }, index) => {
    const source = index + 1;
    add('pmc', {}, { pmcLevel, pmcXp }, source);
    add('flea', {}, { fleaStanding }, source);
    for (const [skillId, row] of Object.entries(found || {})) {
      if (Object.hasOwn(skills, skillId)) add(skillId, { skillId }, { level:row.level, xp:row.xp }, source);
    }
    for (const [i, row] of (traders || []).entries()) {
      const traderId = traderSlugs.has(row.traderId) ? row.traderId : null;
      add(traderId || 'unknown-' + source + '-' + i, { traderId }, { level:row.level, standing:row.standing }, source);
    }
  });
  const result = { pmcs: [], flea: [], skillRows: [], traders: [], count: 0, conflicts: 0 };
  for (const [key, rows] of groups) {
    if (rows.length > 1) {
      for (const row of rows) row.conflict = true;
      result.conflicts++;
    }
    result.count += rows.length;
    (key === 'pmc' ? result.pmcs : key === 'flea' ? result.flea : rows[0].skillId ? result.skillRows : result.traders).push(...rows);
  }
  return result;
}

const orderedSkills = [...new Set([...startingSkills, ...Object.keys(skills)])];
const conflictLabel = row => row.conflict ? '<span class="skill-conflict">图 ' + row.sources.join('、') + ' · 冲突</span>' : '';
function progressTracks(name, review) {
  const current = '<div class="skill-progress" hidden><progress aria-label="' + name + '经验"></progress><span></span></div>';
  if (!review) return current;
  return '<div class="profile-progress">' + current +
    '<div class="skill-progress previous-progress" hidden><progress aria-label="' + name + '原有经验"></progress><span></span></div>' +
    '<output class="progress-delta"></output></div>';
}

export function playerBar(status, traderName, review = false, gameEdition) {
  const check = review ? '<input type="checkbox" name="apply" aria-label="采用结果">' : '';
  const proposals = review && (status.pmcs ? status : collectProfileRows([status]));
  const rows = review ? proposals.traders : traderIds.map(traderId => ({ traderId, ...status.traders[traderId] }));
  const head = (review ? proposals.pmcs : [status]).map(row => {
    const initial = !review && row.pmcLevel == null && row.pmcXp == null;
    const pmc = '<label>' + profileIcon('pmc') + 'PMC 等级' + numberInput('pmc', 'PMC 等级', row.pmcLevel, false, initial ? 1 : null) + '</label>';
    const experience = '<label>' + profileIcon('experience') +
      '累计经验<input name="pmcXp" type="number" min="0" max="1000000000" ' +
      displayValue(row.pmcXp, initial ? 0 : null) + '></label>';
    return '<div class="player-pmc pmc-progress"' + (review ? ' data-proposal="pmc"' : '') + '>' +
      check + pmc + experience + conflictLabel(row) + (review ? progressTracks('PMC', true) : '<output data-experience></output>') + '</div>';
  }).join('');
  const renderSkill = row => {
    const { skillId:id, level, xp } = row;
    const start = !review && level == null && xp == null ? 0 : null;
    const info = skillInfo(id);
    if (!info) return '';
    const name = escapeHtml(info.name);
    const hint = info.description || info.training || '标准档案未列出该技能，暂无可核实的解锁条件。';
    const showTraining = !review && !(level > 0 || xp > 0);
    return '<div class="skill-row" data-skill="' + id + '"' + (review ? ' data-proposal="skill"' : '') + '>' +
      check + '<button type="button" class="skill-link" aria-label="在资料库查看' + name + '" title="' +
      escapeHtml(hint) + '&#10;点击查看资料库详情">' + profileIcon(id) + '<strong>' + name + '</strong></button>' +
      '<label>等级<input type="number" aria-label="' + name + '等级" name="skillLevel" min="0" max="51" ' +
      displayValue(level, start) + '></label><label>经验<input type="number" aria-label="' + name + '经验" name="skillXp" min="0" max="100" step="any" ' +
      displayValue(xp, start) + '></label>' +
      progressTracks(name, review) +
      conflictLabel(row) + (showTraining && info.training ? '<small>' + escapeHtml(info.training) + '</small>' : '') + '</div>';
  };
  const grid = list => list.length ? '<div class="skill-rows">' + list.map(renderSkill).join('') + '</div>' : '';
  let skillRows;
  if (review) {
    skillRows = grid([...proposals.skillRows].sort((a,b) => orderedSkills.indexOf(a.skillId) - orderedSkills.indexOf(b.skillId)));
  } else {
    const learned = [], untrained = [], other = [];
    for (const skillId of orderedSkills) {
      const row = { ...status.skills?.[skillId], skillId };
      if (row.level > 0 || row.xp > 0) learned.push(row);
      else if (startingSkills.includes(skillId)) untrained.push(row);
      else other.push(row);
    }
    const folded = (title, list, note) => list.length ? '<details class="skill-pool"><summary>' +
      title + ' · ' + list.length + '</summary><p>' + note + '</p>' + grid(list) + '</details>' : '';
    skillRows = '<details class="skill-editor"><summary>技能等级与经验 · ' + learned.length + '</summary><div class="skill-panel">' +
      grid(learned) + folded('未学习或未录入', untrained, '标准角色从 0 级开始。下方列出各项技能的提升方式。') +
      folded('其他技能条目', other, '标准档案未列出这些技能，暂无可核实的解锁条件。可按游戏实际显示补录。') +
      '</div></details>';
  }
  const traders = rows.length ? '<div class="trader-strip">' + rows.map(row => {
    const { traderId, level, standing } = row;
    const id = traderSlugs.has(traderId) ? traderId : '';
    const name = id ? escapeHtml(traderName(id)) : '选择商人';
    const prefix = review ? '' : id + '-';
    const identity = review && !id
      ? '<select name="trader" aria-label="识别的商人"><option value="">选择商人</option>' +
        traderIds.map(key => `<option value="${key}">${escapeHtml(traderName(key))}</option>`).join('') + '</select>'
      : `<strong>${name}</strong><input type="hidden" name="trader" value="${id}">`;
    return `<div class="trader-tile" data-trader="${id}" ${review ? 'data-proposal="trader"' : ''}>
      <img class="player-portrait" ${id ? 'src="' + traderPortraitUrl(traderSlugs.get(id)) + '"' : ''} alt="">${check}
      <div class="loyalty-corner" role="group" aria-label="${name} 信任度">
        ${[1, 2, 3, 4].map(n => `<button type="button" data-level="${n}" aria-pressed="${level === n}">${formatTraderLevel(n)}</button>`).join('')}
      </div>
      ${identity}${conflictLabel(row)}<input type="hidden" name="${prefix}level" value="${escapeHtml(level)}">
      <small>${profileIcon('locked')}未解锁 / 未知</small>
      <label>${profileIcon('standing')}声望 ${numberInput(prefix + 'standing', name + ' 声望', standing, true)}</label>
      ${review ? '' : restockTimer}
    </div>`;
  }).join('') + '</div>' : '';
  const standing = (review ? proposals.flea : [status]).map(row =>
    '<div class="flea-standing"' + (review ? ' data-proposal="flea"' : '') + '>' + check +
    '<label>' + profileIcon('flea') + '跳蚤声誉<input type="number" name="fleaStanding" min="-10000" max="10000" step="any" ' +
    displayValue(row.fleaStanding) + '></label>' + conflictLabel(row) +
    '<span data-slots>' + standingProgressHtml(row.fleaStanding,gameEdition) + '</span></div>').join('');
  if (!review) return head + standing + skillRows + restockPanel(traders);
  const group = (title, count, body) => count ? '<details class="profile-review-group"><summary>' +
    '<input type="checkbox" data-profile-all aria-label="全选' + title + '"> ' +
    title + ' · ' + count + '</summary>' + body + '</details>' : '';
  return group('PMC 等级与经验', proposals.pmcs.length, head) + group('技能', proposals.skillRows.length, skillRows) +
    group('跳蚤市场', proposals.flea.length, standing) + group('商人', rows.length, traders);
}

// 技能经验每次升级都会重新起算。两条进度各用自己的升级门槛，差值计入跨过的整级。
function progressTrack(pmc, level, xp) {
  const p = pmc ? levelProgress(level, xp) : skillProgress(level, xp);
  if (!p) return null;
  const full = pmc ? !p.required : p.elite;
  let total = pmc ? xp : full ? 0 : p.current;
  if (!pmc) for (let i = 0; i < level; i++) total += skillXpTarget(i);
  return { level, total, full, current:full ? 1 : p.current, max:full ? 1 : (p.required || p.target), left:p.left };
}

const formatXp = value => value.toLocaleString('zh-CN', { maximumFractionDigits:4 });
function paintReviewProgress(row, previous, pmc) {
  const level = row.querySelector(pmc ? '[name=pmc]' : '[name=skillLevel]').valueAsNumber;
  const xp = row.querySelector(pmc ? '[name=pmcXp]' : '[name=skillXp]')?.valueAsNumber;
  const before = pmc ? progressTrack(true, previous.pmcLevel, previous.pmcXp) :
    progressTrack(false, previous?.level, previous?.xp);
  const after = progressTrack(pmc, level, xp);
  function paint(track, p, label) {
    track.hidden = !p;
    if (!p) return;
    const bar = track.querySelector('progress');
    bar.max = p.max;
    bar.value = p.current;
    const value = p.full ? (pmc ? '资料库最高等级' : '精英') : formatXp(p.current) + ' / ' + formatXp(p.max);
    bar.nextElementSibling.textContent = label + ' ' + p.level + ' 级 · ' + value;
  }
  paint(row.querySelector('.previous-progress'), before, '原');
  paint(row.querySelector('.skill-progress'), after, '现');
  const output = row.querySelector('.progress-delta');
  output.textContent = '';
  if (!after) {
    if (Number.isFinite(level) && Number.isFinite(xp)) output.textContent = pmc ? '请核对等级与累计经验' : '请核对技能等级与经验';
    return;
  }
  const parts = [];
  if (before) {
    const diff = Number((after.total - before.total).toFixed(4));
    row.dataset.change = changeKind(0, diff);
    parts.push(diff ? '经验 ' + (diff > 0 ? '+' : '') + formatXp(diff) : '经验无变化');
  }
  if (!after.full) parts.push('升级还差 ' + formatXp(after.left));
  output.textContent = parts.join(' · ');
}
function skillValue(row) {
  return { level:valueOf(row.querySelector('[name=skillLevel]')), xp:valueOf(row.querySelector('[name=skillXp]')) };
}
function readSkills(root) {
  return Object.fromEntries(Array.from(root.querySelectorAll('[data-skill]'), r => [r.dataset.skill,skillValue(r)]));
}
function bindPlayerBar(root, { mode, api, message, review = false, gameEdition }) {
  if (!review) root.querySelector('trader-restocks').bind(api, mode, labels[mode]);
  for (const row of root.querySelectorAll('.flea-standing')) {
    const input = row.querySelector('[name=fleaStanding]');
    input.addEventListener('input', () => {
      row.querySelector('[data-slots]').innerHTML = standingProgressHtml(input.valueAsNumber,gameEdition);
    });
  }
  for (const row of root.querySelectorAll('[data-skill]')) {
    row.querySelector('.skill-link').onclick = async () => {
      try {
        await api.openLibrary({ tab:'skills', skillId:row.dataset.skill, mode });
      } catch (error) {
        message.textContent = '打开技能资料失败。' + (error?.message || '');
      }
    };
    if (review) continue;
    const level = row.querySelector('[name=skillLevel]'), xp = row.querySelector('[name=skillXp]');
    const progress = row.querySelector('.skill-progress');
    const bar = row.querySelector('progress');
    const paint = () => {
      const value = skillProgress(level.valueAsNumber, xp.valueAsNumber);
      progress.hidden = !value;
      if (!value) return;
      bar.max = value.target;
      bar.value = value.current;
      bar.nextElementSibling.textContent = value.elite ? '精英 · 已满级' :
        value.current + ' / ' + value.target + ' · 还差 ' + value.left;
    };
    row.addEventListener('input', paint);
    paint();
  }
  for (const input of root.querySelectorAll('[data-initial]')) {
    const activate = () => input.removeAttribute('data-initial');
    input.addEventListener('input', activate, { once:true });
    input.addEventListener('change', activate, { once:true });
  }
  const output = !review && root.querySelector('[data-experience]');
  if (output) {
    const level = root.querySelector('[name=pmc]'), xp = root.querySelector('[name=pmcXp]');
    const paint = () => {
      const progress = levelProgress(level.valueAsNumber, xp.valueAsNumber);
      output.replaceChildren();
      if (!progress) { output.textContent = xp.value && level.value ? '请核对等级与累计经验' : ''; return; }
      const bar = document.createElement('progress');
      bar.setAttribute('aria-label','PMC 本级经验');
      bar.max = progress.required || 1;
      bar.value = progress.required ? progress.current : 1;
      const next = document.createElement('span');
      next.textContent = progress.required ? formatXp(progress.current) + ' / ' + formatXp(progress.required) +
        ' · 还差 ' + formatXp(progress.left) + ' 经验升至 ' + (level.valueAsNumber + 1) + ' 级' : '已达到资料库最高等级';
      output.append(bar, next);
    };
    level.addEventListener('input',paint);
    xp.addEventListener('input',paint);
    paint();
  }
  for (const tile of root.querySelectorAll('.trader-tile')) {
    const level = tile.querySelector('input[name$="level"]');
    const buttons = tile.querySelectorAll('[data-level]');
    for (const button of buttons) button.onclick = () => {
      level.value = level.value === button.dataset.level ? '' : button.dataset.level;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.level === level.value));
      level.dispatchEvent(new Event('change', { bubbles: true }));
    };
    tile.querySelector('select')?.addEventListener('change', event => {
      const src = traderPortraitUrl(traderSlugs.get(event.target.value));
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
    <button class="recognition-entry" type="button" data-scan>识别角色与技能</button><button class="recognition-entry" type="button" data-scan>识别商人和跳蚤声誉</button></div>
    ${playerBar(draft, traderName, false, context.gameEdition)}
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
  bindPlayerBar(section, { mode, api, message, gameEdition:context.gameEdition });
  const pmc = section.querySelector('[name=pmc]');
  pmc.onchange = () => {
    if (!pmc.reportValidity()) return;
    draft.pmcLevel = valueOf(pmc);
    save();
  };
  section.addEventListener('change', ({ target }) => {
    if (!['pmcXp','skillLevel','skillXp','fleaStanding'].includes(target.name) || !target.reportValidity()) return;
    if (target.name === 'pmcXp' || target.name === 'fleaStanding') draft[target.name] = valueOf(target);
    else draft.skills = readSkills(section);
    save();
  });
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

// 默认数值用于展示初始角色，保存其他字段时不能把它写成实测进度或覆盖未录入的值。
function displayValue(value, initial) {
  return initial != null ? 'data-initial="' + initial + '" value="' + initial + '"' :
    'value="' + escapeHtml(value) + '" placeholder="未录"';
}

function numberInput(name, label, value, standing = false, initial) {
  const constraints = standing ? 'min="-100" max="100" step="any"' : 'min="1" max="100" step="1"';
  return '<input type="number" name="' + name + '" aria-label="' + escapeHtml(label) + '" ' + constraints +
    ' ' + displayValue(value, initial) + '>';
}

const valueOf = input => input.hasAttribute('data-initial') || input.value === '' ? null : Number(input.value);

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
    playerBar(status, traderName, false, context.gameEdition) +
    '<div class="player-status-actions"><button type="submit">保存角色状态</button>' +
    '<button class="recognition-entry" type="button" data-scan>识别角色、商人和跳蚤声誉</button></div></fieldset></form>' +
    '<p class="player-status-message" role="status" aria-live="polite"></p>';
  // 设置对话框外层已有表单，内层提交必须留在角色编辑器中。
  if (onScan) {
    const quick = section.ownerDocument.createElement('button');
    quick.type = 'button';
    quick.className = 'recognition-entry';
    quick.textContent = '识别角色与技能';
    quick.onclick = onScan;
    section.querySelector('.player-pmc').after(quick);
    section.querySelector('[data-scan]').textContent = '识别商人和跳蚤声誉';
  }
  container.replaceChildren(section);
  const form = section.querySelector('.player-status-form');
  const fieldset = form.querySelector('fieldset');
  const scan = section.querySelector('[data-scan]');
  const message = section.querySelector('.player-status-message');
  bindPlayerBar(section, { mode, api, message, gameEdition:context.gameEdition });
  let busy = false;
  function readDraft() {
    return {
      pmcLevel: valueOf(form.elements.namedItem('pmc')),
      fleaStanding: valueOf(form.elements.namedItem('fleaStanding')),
      pmcXp:valueOf(form.elements.namedItem('pmcXp')), skills:readSkills(form),
      traders: Object.fromEntries(traderIds.map(id => [id, {
        level: valueOf(form.elements.namedItem(id + '-level')),
        standing: valueOf(form.elements.namedItem(id + '-standing')),
      }])),
    };
  }
  function writeDraft(draft) {
    const pmc = form.elements.namedItem('pmc');
    pmc.value = draft.pmcLevel ?? pmc.dataset.initial ?? '';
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
  group.selectAll = editor.selectAll;
  const form = panel.querySelector('form');
  form.addEventListener('input', event => { if (event.target.name !== 'apply') update(); });
  form.addEventListener('change', event => { if (event.target.name !== 'apply') update(); });
  group.issue = () => editor.readReview().issue;
  group.apply = async () => !!(await editor.applyReview());
}

export function mountTraderStatusScan(panel, { mode, api, traderName, onBusy, currentStatus, onReview, onApplied, onSelection, gameEdition }) {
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
      const result = { screenshots:[] };
      for (const id of Array.isArray(token) ? token : [token]) {
        const next = id ? await api.recognizeTraderStatus(id) : await api.recognizeTraderStatus();
        if (next?.canceled) { result.canceled = true; break; }
        if (!Array.isArray(next?.screenshots)) throw Error('没有返回识别结果');
        result.screenshots.push(...next.screenshots);
      }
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
    const merged = collectProfileRows(screenshots);
    const { count, conflicts } = merged;
    const originals = screenshots.map((shot,i) => '<div><b>图 ' + (i+1) + ' · ' +
      escapeHtml(shot.name || '截图') + '</b><pre>' + escapeHtml(shot.text || '没有识别原文') + '</pre></div>').join('');
    review.innerHTML = '<form novalidate><fieldset><legend>核对识别结果</legend>' +
      '<div class="player-status-actions"><span class="muted">' + screenshots.length + ' 张截图 · ' + count + ' 项</span>' +
      (count ? '<button type="button" data-select="all">全选</button><button type="button" data-select="none">全不选</button>' : '') +
      '</div><section class="player-review-source">' + (conflicts ?
        '<p class="skill-conflict">' + conflicts + ' 项数值冲突，请对照原图只勾选正确项。</p>' : '') +
      (count ? playerBar(merged, traderName, true, gameEdition) : '<p class="muted">没有识别到角色、技能、商人或跳蚤声誉。请确认截图保留了完整顶部。</p>') +
      '<details class="profile-originals"><summary>截图来源与识别原文</summary>' + originals + '</details></section></fieldset></form>';
    const groups = [...review.querySelectorAll('.profile-review-group')].map(group => ({
      group, parent: group.querySelector('[data-profile-all]'), checks: [...group.querySelectorAll('[name="apply"]')],
    }));
    const notifySelection = () => {
      for (const { parent, checks } of groups) {
        parent.checked = checks.every(check => check.checked);
        parent.indeterminate = !parent.checked && checks.some(check => check.checked);
      }
      onSelection?.(!!review.querySelector('[name="apply"]:checked'));
    };
    recognize.selectAll = value => {
      for (const input of review.querySelectorAll('[name="apply"]')) input.checked = value;
      notifySelection();
    };
    for (const { parent, checks } of groups) {
      for (const check of checks) check.addEventListener('change', notifySelection);
      parent.addEventListener('change', () => {
        for (const check of checks) check.checked = parent.checked;
        notifySelection();
      });
    }
    for (const button of review.querySelectorAll('[data-select]')) {
      button.addEventListener('click', () => recognize.selectAll(button.dataset.select === 'all'));
    }
    bindPlayerBar(review, { mode, api, message, review:true, gameEdition });
    const old = normalizePlayerStatus(currentStatus?.());
    for (const section of review.querySelectorAll('.player-review-source')) {
      const rows = [...section.querySelectorAll('[data-proposal]')];
      function classify(row) {
        for (const badge of row.querySelectorAll('span[data-change]')) badge.remove();
        const pmc = row.dataset.proposal === 'pmc';
        const trader = old.traders[row.querySelector('[name=trader]')?.value];
        const skill = old.skills?.[row.dataset.skill];
        const fields = row.dataset.proposal === 'flea' ? [['fleaStanding',old.fleaStanding]] :
          row.dataset.skill ? [['skillLevel',skill?.level],['skillXp',skill?.xp]] :
          pmc ? [['pmc', old.pmcLevel],['pmcXp',old.pmcXp]] : [['level', trader?.level], ['standing', trader?.standing]];
        const kinds = [];
        for (const [key, previous] of fields) {
          const input = row.querySelector(`[name="${key}"]`);
          if (!input || input.value === '') continue;
          const kind = changeKind(previous, Number(input.value));
          kinds.push(kind);
          input.title = kind === 'new' ? '首次录入' : kind === 'same' ? '与已录入值相同' : '原值 ' + previous;
          if (kind === 'same' || kind === 'new') continue;
          const badge = document.createElement('span');
          badge.dataset.change = kind;
          const traderField = key === 'level' || key === 'standing';
          const from = key === 'level' ? '信任度 ' + formatTraderLevel(previous) : '声望 ' + previous;
          badge.textContent = traderField ? from + ' ' + changeSymbol(kind) : changeSymbol(kind);
          badge.title = input.title || '';
          if (traderField) row.querySelector('label').before(badge);
          else input.before(badge);
        }
        const changes = new Set(kinds.filter(k => k !== 'same'));
        row.dataset.change = changes.size > 1 ? 'mixed' : [...changes][0] || (kinds.length ? 'same' : 'skip');
        if (pmc || row.dataset.skill) paintReviewProgress(row, pmc ? old : skill, pmc);
      }
      for (const row of rows) {
        classify(row);
        const refresh = event => { if (event.target.name !== 'apply') classify(row); };
        row.addEventListener('input', refresh);
        row.addEventListener('change', refresh);
      }
    }
    for (const { group } of groups) {
      const same = [...group.querySelectorAll('[data-proposal][data-change="same"]')];
      const grid = group.querySelector('.skill-rows, .trader-strip');
      groupScanRows(group, same, grid?.className);
      if (grid && !grid.childElementCount) grid.remove();
    }
    review.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (onApplied) void recognize.applyReview();
    });
    recognize.readReview = () => {
      const picked = [...review.querySelectorAll('[data-proposal]')].filter(row => row.querySelector('[name="apply"]').checked);
      const first = review.querySelector('[name="apply"]');
      if (!picked.length) return { issue: { target: first, message: first
        ? '请勾选要保存的结果，或取消同步此分类'
        : '没有识别到角色或市场数据，请取消同步此分类' } };
      const rows = [];
      for (const row of picked) {
        if (row.dataset.proposal === 'flea') {
          const input = row.querySelector('[name=fleaStanding]');
          if (!input.validity.valid || input.value === '') return {issue:{target:input,message:'请核对跳蚤声誉'}};
          rows.push({fleaStanding:valueOf(input)});
          continue;
        }
        if (row.dataset.skill) {
          const invalid = row.querySelector('input:invalid');
          const values = skillValue(row);
          if (invalid || (values.level == null && values.xp == null)) return {issue:{target:invalid || row,message:'请核对技能等级和经验'}};
          rows.push({skillId:row.dataset.skill,...values});
          continue;
        }
        const pmc = row.querySelector('[name=pmc]');
        const xp = row.querySelector('[name=pmcXp]');
        if (xp && !xp.validity.valid) return {issue:{target:xp,message:'请核对角色经验'}};
        const standing = row.querySelector('[name=standing]');
        const number = pmc || standing;
        if (!number.validity.valid) return { issue: { target: number,
          message: pmc ? 'PMC 等级应为 1 到 100 的整数' : '商人声望应在 -100 到 100 之间' } };
        const trader = row.querySelector('[name=trader]');
        if (trader && !trader.value) return { issue: { target: trader, message: '请为勾选的结果指定商人' } };
        const level = row.querySelector('[name=level]');
        if (!number.value && !level?.value && !xp?.value) return { issue: { target: number,
          message: pmc ? '请填写 PMC 等级或取消勾选' : '请选择信任度或填写声望，也可以取消勾选' } };
        rows.push(pmc ? { pmcLevel: valueOf(pmc), ...(xp?.value ? {pmcXp:valueOf(xp)} : {}) } : {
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
        const group = issue.target?.closest?.('.profile-review-group');
        if (group) group.open = true;
        const inner = issue.target?.closest?.('[data-scan-group]');
        if (inner) inner.open = true;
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
