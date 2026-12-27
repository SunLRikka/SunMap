import { traderDisplayName } from './trader-order.js';
import * as playerStateModule from './player-state.js';

const { TRADER_IDS } = globalThis.AquaPlayerState || playerStateModule.default;
const crownIds = Object.entries(TRADER_IDS).filter(([name]) => !['ref', 'fence'].includes(name)).map(([, id]) => id);

const LL_LABELS = [null, 'I', 'II', 'III', '👑'];
const stateLabels = { done: '已完成', active: '进行中', locked: '未解锁', met: '已满足', missing: '未满足', unknown: '游戏内核对', reference: '解锁要求参考' };
const hasTask = (ids, id) => ids instanceof Set ? ids.has(id) : ids?.includes(id) === true;

export function questRequirementModel(task, { tasksById, tradersById, checkedTaskIds, doneTaskIds, playerStatus,
  mode, faction: playerFaction, communityNames } = {}) {
  const wiki = task.wikiRequirements;
  const prerequisites = [];
  const requiredTasks = new Map((task.requires || []).map(id => [id, false]));
  for (const { id, accepted } of wiki?.prerequisites || []) requiredTasks.set(id, accepted);
  for (const [id, accepted] of requiredTasks) {
    const prerequisite = tasksById?.get(id);
    if (!prerequisite) continue;
    const state = hasTask(doneTaskIds, id) ? 'done' : hasTask(checkedTaskIds, id) ? 'active' : 'locked';
    const label = prerequisite.name || prerequisite.nameEn || id;
    prerequisites.push({ id, label: accepted ? '接取 ' + label : label, state,
      ...(accepted && state === 'active' ? { accepted: true } : {}) });
  }
  const requirements = [];
  const level = task.level > 0 ? task.level : wiki?.level;
  if (Number.isInteger(level) && level > 0) {
    const current = playerStatus?.pmcLevel;
    requirements.push({ label: `等级 ${current ?? '—'}/${level}`, state: current >= level ? 'met' : 'missing' });
  }
  const nameOf = id => traderDisplayName(tradersById?.get(id), communityNames)
    || globalThis.AquaDisplayNames.traderName(id, '未知商人', communityNames);
  const traderStatus = playerStatus?.traders;
  // 黑商单独按好感核对，裁判不在皇冠要求里。合并普通门槛，避免同一商人出现两次。
  const levels = new Map(wiki?.crown ? crownIds.map(id => [id, 4]) : []);
  const modeLevels = task.traderLevelsByMode?.[mode === 'pve' ? 'pve' : 'regular'] || [];
  for (const { traderId, level } of [...modeLevels, ...wiki?.traderLevels || []]) {
    if (LL_LABELS[level]) levels.set(traderId, Math.max(level, levels.get(traderId) || 0));
  }
  for (const [traderId, level] of levels) {
    const name = nameOf(traderId);
    const current = traderStatus?.[traderId]?.level;
    requirements.push({ traderId, label: `${name} ${LL_LABELS[current] ?? '—'}/${LL_LABELS[level]}`,
      title: `${name}，当前 ${LL_LABELS[current] ? `${current} 级` : '未录入'}，要求 ${level} 级`,
      state: current >= level ? 'met' : 'missing' });
  }
  if (wiki?.standing) {
    const { traderId, min, max } = wiki.standing;
    const current = traderStatus?.[traderId]?.standing;
    const target = min ?? max;
    const label = `${nameOf(traderId)}好感 ${min == null ? '≤' : '≥'} ${target.toFixed(1)}`;
    const met = Number.isFinite(current) && (min == null ? current <= max : current >= min);
    requirements.push({ traderId, label, title: `${label} · 当前 ${current ?? '—'}`, state: met ? 'met' : 'missing' });
  }
  if (wiki?.any) {
    const { traderId, options } = wiki.any;
    const done = [...doneTaskIds || []].map(id => tasksById?.get(id))
      .filter(candidate => candidate && candidate.id !== task.id && candidate.trader === traderId);
    for (const option of options) {
      const { tier, count, faction } = option;
      if (playerFaction && faction && faction !== playerFaction) continue;
      const completed = done.filter(candidate => candidate.wikiRequirements?.tier === tier).length;
      const state = completed >= count ? 'met' : 'missing';
      requirements.push({ traderId, tier, state, alternative: true, label:
        `${faction ? faction + '：' : ''}完成任意 ${count} 个${nameOf(traderId)} LL${tier} 任务（${completed}/${count}）` });
    }
  }
  for (const label of wiki?.notes || []) requirements.push({ label, state: 'unknown' });
  return { prerequisites, requirements };
}

export function isQuestAvailable(task, context) {
  if (hasTask(context.checkedTaskIds, task.id) || hasTask(context.peerTaskIds, task.id)) return true;
  const { prerequisites, requirements } = questRequirementModel(task, context);
  const alternatives = requirements.filter(row => row.alternative);
  return prerequisites.every(row => row.state === 'done' || row.accepted)
    && requirements.every(row => row.alternative || row.state === 'met' || row.state === 'unknown')
    && (!alternatives.length || alternatives.some(row => row.state === 'met'));
}

export function prerequisiteChain(task, context) {
  const seen = new Set([task.id]), rows = [];
  function visit(node) {
    for (const row of questRequirementModel(node, context).prerequisites) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      visit(context.tasksById.get(row.id));
      rows.push(row);
    }
  }
  visit(task);
  return rows;
}

export function createQuestRequirementPanel(doc, task, { onTask, onTrader, onHideDone } = {}) {
  const panel = doc.createElement('div');
  panel.className = 'quest-requirements';
  let expanded = false;
  let previous = '';
  let fold;
  function section(title, rows, actionFor, parent = panel) {
    if (!rows.length) return;
    const group = doc.createElement('section');
    const heading = doc.createElement('h5');
    heading.textContent = title;
    const list = doc.createElement('ul');
    for (const row of rows) {
      const item = doc.createElement('li');
      const action = actionFor(row);
      const label = doc.createElement(action ? 'button' : 'span');
      label.textContent = row.label;
      label.className = `qr-status qr-${row.state}`;
      label.title = `${row.title || row.label} · ${stateLabels[row.state]}`;
      label.setAttribute('aria-label', label.title);
      if (action) {
        label.type = 'button';
        label.addEventListener('click', event => {
          event.stopPropagation();
          action();
        });
      }
      item.append(label);
      list.append(item);
    }
    group.append(heading, list);
    parent.append(group);
  }
  panel.refreshRequirements = context => {
    const model = questRequirementModel(task, context);
    const direct = [...model.prerequisites, ...model.requirements];
    if (expanded) model.prerequisites = prerequisiteChain(task, context);
    // 已接取是解锁证据，但不代表资料库中列出的每一条前置都实际完成了。
    const confirmed = hasTask(context.peerTaskIds, task.id) ? '队友已接取'
      : hasTask(context.doneTaskIds, task.id) ? '已完成' : hasTask(context.checkedTaskIds, task.id) ? '已接取' : '';
    const signature = JSON.stringify([expanded, context.hideDone, confirmed, model]);
    if (signature === previous) return;
    previous = signature;
    panel.replaceChildren();
    panel.hidden = !model.prerequisites.length && !model.requirements.length;
    if (panel.hidden) return;
    const met = row => row.state === 'done' || row.state === 'met' || row.accepted;
    const alternatives = direct.filter(row => row.alternative);
    const gates = direct.filter(row => !row.alternative && row.state !== 'unknown');
    if (alternatives.length) gates.push({ state: alternatives.some(met) ? 'met' : 'missing' });
    const wasOpen = fold ? fold.open : !confirmed && gates.some(row => !met(row));
    fold = doc.createElement('details');
    fold.className = 'qr-fold';
    fold.open = wasOpen;
    const title = doc.createElement('summary');
    title.textContent = confirmed ? `前置条件 · ${confirmed}，查看解锁要求`
      : gates.length ? `前置条件：已满足 ${gates.filter(met).length}/${gates.length}` : '前置条件 · 游戏内核对';
    fold.append(title);
    panel.append(fold);
    if (model.prerequisites.length) {
      const tools = doc.createElement('div');
      const toggle = doc.createElement('button');
      toggle.type = 'button';
      toggle.textContent = expanded ? '仅看直接前置' : '展开全部前置';
      toggle.addEventListener('click', () => { expanded = !expanded; panel.refreshRequirements(context); });
      const label = doc.createElement('label');
      const hide = doc.createElement('input');
      hide.type = 'checkbox';
      hide.checked = !!context.hideDone;
      hide.addEventListener('change', () => onHideDone?.(hide.checked));
      label.append(hide, '隐藏已完成');
      tools.append(toggle, label);
      tools.className = 'qr-tools';
      fold.append(tools);
    }
    const jump = row => onTask && (() => onTask(row.id));
    const trader = row => row.traderId && onTrader && (!row.tier || row.state === 'missing') && (() => onTrader(row.traderId, row.tier));
    const visible = rows => rows.filter(row => !context.hideDone || !met(row)).map(row => {
      if (!confirmed || met(row)) return row;
      // 保留可跳转的条件原文，隐藏与已接取事实冲突的本地计数。
      const label = row.label.replace(/（\d+\/\d+）$/, '').replace(/ (?:—|[IV]+|👑|\d+)\//, ' ');
      return { ...row, label, title: label, state: 'reference' };
    });
    section(expanded ? '全部前置（依次解锁）' : '直接前置', visible(model.prerequisites), jump, fold);
    section('PMC 与商人要求', visible(model.requirements), trader, fold);
  };
  return panel;
}
