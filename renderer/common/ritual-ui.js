import './ritual-exclusions.js';
import './ritual-plan.js';
import { fleaSearchTerm, fleaCopyHint } from './flea-search.js';
export { fleaSearchTerm };
import { jsonTransfer } from './json-transfer.mjs';
import { categoryBrowser } from './item-categories.js';
import { carryArt } from './item-art.js';
const { ordinary, sixHourRewards, MAX_ITEMS, normalizeThreshold, normalizeRitualPresets, planRitual, priceRitualPreset } = globalThis.AquaRitualPlan;

// 同名排除规则可能对应多种信号弹或多个任务模板。逐个按模板打开，未收录的节日礼物保留原名。
export function ritualRuleItems(rules, itemById) {
  const available = [], missing = [];
  for (const [label, , ...ids] of rules) {
    if (!ids.length) missing.push(label);
    for (const id of ids) {
      const item = itemById.get(id);
      if (item) available.push({id,name:item.name,label});
      else missing.push(label);
    }
  }
  return {available,missing:[...new Set(missing)]};
}

export function createRitualUI(api, host, render) {
  const money = value => Number.isFinite(value) ? `${Math.round(value).toLocaleString('zh-CN')} ₽` : '—';
  const excluded = new Set();
  const rulesBrowser = categoryBrowser('ritual');
  let rulesOpen = false;
  let threshold = 400000, limit = MAX_ITEMS, activePresetId = null, draftName = '', notice = '', saving = false;
  let presets = [], presetsKey = '[]', levels = {}, shownMode, lastPlan;
  function observe(config) {
    if (!config) return false;
    const nextPresets = normalizeRitualPresets(config.ritualPresets);
    const nextKey = JSON.stringify(nextPresets);
    const nextLevels = Object.fromEntries(['regular', 'pve', 'pvps'].map(mode => [mode, config.playerStatusByMode?.[mode]?.pmcLevel ?? null]));
    const changed = nextKey !== presetsKey || nextLevels[shownMode] !== levels[shownMode];
    levels = nextLevels;
    presets = nextPresets;
    presetsKey = nextKey;
    if (!presets.some(preset => preset.id === activePresetId)) activePresetId = null;
    return changed;
  }
  function make(tag, text = '', className = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function button(text, click, className = '') {
    const element = make('button', text, className);
    element.type = 'button';
    element.addEventListener('click', click);
    return element;
  }
  function input(type, value, min, max) {
    const element = make('input');
    // range 会立刻把 value 限制在当前范围内，先赋值会在每次重绘时被默认上限 100 截断。
    Object.assign(element, { type, min, max, step: 1, value });
    return element;
  }
  async function save(next, message) {
    if (saving) return;
    saving = true;
    notice = '';
    render();
    try {
      await api.setConfig({ ritualPresets: next });
      presets = next;
      presetsKey = JSON.stringify(next);
      if (!presets.some(preset => preset.id === activePresetId)) activePresetId = null;
      notice = message;
    } catch (error) { notice = `保存失败：${error.message || error}`; }
    finally { saving = false; render(); }
  }
  function draw({ items, mode, modeLabel, matches, iconUrl, openItem, tree, filters = {}, saveFilters }) {
    if (shownMode !== mode) {
      shownMode = mode;
      threshold = filters.ritualThreshold ?? 400000;
      limit = filters.ritualLimit ?? MAX_ITEMS;
      activePresetId = null;
      excluded.clear();
    }
    // 载入保存方案只供本次查看，手动改动条件时才写入当前模式。
    function updateThreshold(value) {
      threshold = normalizeThreshold(value);
      saveFilters?.({ ritualThreshold: threshold });
      activePresetId = null;
      render();
    }
    const pmcLevel = levels[mode] ?? null;
    const itemById = new Map(items.map(item => [item.id, item]));
    const active = presets.find(preset => preset.id === activePresetId);
    const key = JSON.stringify([mode, pmcLevel, threshold, limit, [...excluded]]);
    if (lastPlan?.items !== items || lastPlan.key !== key) {
      lastPlan = { items, key, result: planRitual({ items, mode, pmcLevel, threshold, limit, excluded }) };
    }
    const plan = active ? priceRitualPreset(active, itemById, mode, pmcLevel) : lastPlan.result;
    const UI = make('section', '', 'ritual-ui');
    const settings = make('div', '', 'ritual-head');
    const thresholdInput = input('number', threshold, 0, 2000000);
    const range = input('range', threshold, 0, 2000000);
    range.setAttribute('aria-label', '调整献祭阈值');
    range.addEventListener('input', () => { thresholdInput.value = range.value; });
    range.addEventListener('change', () => updateThreshold(range.value));
    thresholdInput.addEventListener('change', () => updateThreshold(thresholdInput.value));
    const thresholdLabel = make('label', '献祭阈值 ');
    thresholdLabel.append(thresholdInput, ' ₽');
    const choices = make('fieldset', '', 'ritual-limit');
    choices.append(make('legend', '总件数上限'));
    for (let count = 1; count <= MAX_ITEMS; count++) {
      const label = make('label', '', 'ritual-limit-choice');
      const radio = make('input');
      Object.assign(radio, { type: 'radio', name: 'ritual-item-limit', value: count, checked: count === limit });
      radio.addEventListener('change', () => {
        limit = count;
        saveFilters?.({ ritualLimit: limit });
        activePresetId = null;
        render();
      });
      label.append(radio, make('span', count + ' 件'));
      choices.append(label);
    }
    function reset() { excluded.clear(); activePresetId = null; render(); }
    const resetButton = button(`重置临时排除 (${excluded.size})`, reset);
    resetButton.disabled = !excluded.size;
    const tiers = make('div', '', 'ritual-tiers');
    for (const amount of [350001, 400000]) {
      const tier = button(money(amount), () => updateThreshold(amount));
      tier.setAttribute('aria-pressed', String(threshold === amount));
      tiers.append(tier);
    }
    settings.append(thresholdLabel, range, tiers, choices, resetButton);
    if (active) settings.append(button('返回自动方案', () => { activePresetId = null; render(); }));
    UI.append(settings);
    const affordability = pmcLevel === null ? 'PMC 等级未设置，已排除有等级要求的物品' : `PMC Lv ${pmcLevel}`;
    const hasIncompatible = plan?.items.some(row => row.incompatible);
    const base = plan ? `基准价 ${money(plan.baseSum)}${plan.over < 0 ? `（还差 ${money(-plan.over)}）` : ''}` : '';
    const cost = plan?.costSum == null ? '跳蚤成本不可用' : `跳蚤成本 ${money(plan.costSum)}`;
    UI.append(make('p', `${modeLabel} · ${affordability} · ${plan ? `${base} · ${cost} · ${plan.qty} 件 / ${MAX_ITEMS} 件` : '当前条件下没有达标方案'}`, 'ritual-summary'));
    UI.lastElementChild.title = '跳蚤成本优先使用 24 小时均价，缺失时使用当前最低价';
    if (hasIncompatible) UI.append(make('p', '此方案含普通献祭排除项，可返回自动方案重新计算。', 'ritual-notice'));
    const status = make('p', notice, 'ritual-notice');
    status.setAttribute('role', 'status');
    UI.append(status);
    if (plan) {
      const slots = make('div', '', 'ritual-slots');
      for (const row of plan.items) {
        if (!matches(row.name)) continue;
        const item = itemById.get(row.id) || row;
        const term = fleaSearchTerm(item);
        // 与游戏里的献祭格一一对应，同种物品占多格时也按单件显示价格。
        for (let n = 0; n < row.count; n++) {
          const card = make('article', '', 'ritual-card');
          const copy = button(row.name, async event => {
            const text = event?.shiftKey ? row.name : term;
            try { await navigator.clipboard.writeText(text); status.textContent = '已复制 · ' + text; }
            catch { status.textContent = '复制失败，请再试一次。'; }
          }, 'ritual-copy');
          copy.disabled = row.incompatible === true;
          copy.title = row.incompatible ? row.reason : fleaCopyHint(term);
          const img = make('img');
          img.alt = '';
          const sources = [item.grid && iconUrl({ icon: item.grid }), iconUrl(item),
            'app://renderer/common/item-placeholder.svg'].filter(Boolean);
          img.addEventListener('error', () => { if (sources.length) img.src = sources.shift(); });
          img.src = sources.shift();
          copy.prepend(img);
          card.append(copy, make('strong', row.reason || '成本 ' + money(row.cost), 'ritual-cost'),
            make('span', '基准价 ' + money(row.base), 'ritual-base'));
          const actions = make('div', '', 'ritual-actions');
          actions.append(button('详情', () => openItem(row.id)));
          if (!active) actions.append(button('临时排除', () => { excluded.add(row.id); render(); }));
          card.append(actions);
          if (row.noSixHourReward) card.append(make('small', '可献祭，不出现在 6 小时奖励中', 'ritual-base'));
          slots.append(card);
        }
      }
      UI.append(slots.childElementCount ? slots : make('p', '没有符合搜索的物品。'));
    }
    const outcomes = make('table', '', 'ritual-table ritual-outcomes');
    outcomes.append(make('caption', '阈值对应结果'));
    const outcomeHead = outcomes.createTHead().insertRow();
    for (const title of ['献祭基准价', '仪式时间与奖励']) outcomeHead.append(make('th', title));
    const outcomeBody = outcomes.createTBody();
    for (const [minimum, result] of [
      ['0–350,000 ₽', '仪式时间依献祭组合而定'],
      ['350,001–399,999 ₽', '14 小时'],
      ['≥ 400,000 ₽', '6 小时或 14 小时，25% 概率获得任务或藏身处物品'],
    ]) {
      const row = outcomeBody.insertRow();
      row.insertCell().textContent = minimum;
      row.insertCell().textContent = result;
    }
    UI.append(outcomes);
    const rules = make('details', '', 'ritual-rules');
    const count = Object.values(ordinary).flat().length;
    rules.append(make('summary', '普通献祭排除项（' + count + ' 项）与 6 小时奖励限制'));
    rules.append(make('p', '以下物品可以献祭，但只可能在 14 小时奖励中出现。', 'ritual-summary'));
    function cards(parent,rows,className='ritual-rule-cards') {
      const grid = make('div','',className);
      for (const row of rows) {
        const link = button('',()=>openItem(row.id),'ritual-rule-item');
        link.dataset.ritualItem = row.id;
        link.append(carryArt(row.id,row.name),make('span',row.name));
        grid.append(link);
      }
      parent.append(grid);
    }
    const rewards = ritualRuleItems(sixHourRewards,itemById);
    cards(rules,rewards.available,'ritual-rule-cards ritual-rewards');
    rules.append(make('p', '普通方案参考 Cultist Circle Calculator 社区清单，并额外排除任务物品、钥匙和门禁卡等。Labrys 研发记录可用于特殊配方，出售前请核对。', 'ritual-summary'));
    const exclusion = ritualRuleItems(Object.values(ordinary).flat(),itemById);
    const browser = make('section','','ritual-browser'), catalog = make('aside','','category-filters');
    const list = make('div','','ritual-rule-list');
    browser.append(catalog,list);
    rules.append(browser);
    const missing = [...exclusion.missing,...rewards.missing];
    if (missing.length) rules.append(make('p','资料库暂未收录　'+missing.join('、'),'ritual-summary'));
    function drawExclusions() {
      const rows = exclusion.available;
      const filtered = rows.filter(row=>matches(row.name) || matches(row.label));
      if (tree) rulesBrowser.draw(catalog,list,tree,rows,filtered,cards,drawExclusions);
      else cards(list,filtered);
      if (!filtered.length) list.textContent = '没有匹配的排除项';
    }
    rules.open = rulesOpen;
    rules.ontoggle = () => {
      if (!rules.isConnected) return;
      rulesOpen = rules.open;
      if (rulesOpen && !list.childElementCount) drawExclusions();
    };
    if (rulesOpen) drawExclusions();
    UI.append(rules);
    const saved = make('section', '', 'ritual-saved');
    const form = make('form');
    const name = make('input');
    Object.assign(name, { value: draftName, placeholder: '方案名称', maxLength: 60, required: true, disabled: saving });
    name.setAttribute('aria-label', '方案名称');
    name.addEventListener('input', () => { draftName = name.value; });
    const saveButton = make('button', '保存当前方案');
    saveButton.type = 'submit';
    saveButton.disabled = !plan || Boolean(active) || saving || presets.length >= 50;
    form.append(name, saveButton);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (saveButton.disabled || !draftName.trim()) return;
      const preset = { id: crypto.randomUUID(), name: draftName.trim(), threshold, limit,
        items: plan.items.map(row => ({ itemId: row.id, count: row.count })) };
      draftName = '';
      void save([...presets, preset], `已保存「${preset.name}」`);
    });
    saved.append(make('h3', '我的保存方案'), form);
    jsonTransfer(saved, 'ritual', () => presets, next => save(next, '已导入仪式圈方案'));
    for (const preset of presets) {
      const priced = priceRitualPreset(preset, itemById, mode, pmcLevel);
      const row = make('div', '', 'ritual-preset-row');
      const load = button(preset.name, () => { activePresetId = preset.id; threshold = preset.threshold; limit = preset.limit; render(); });
      load.setAttribute('aria-pressed', String(preset.id === activePresetId));
      const remove = button('删除', () => { void save(presets.filter(other => other.id !== preset.id), `已删除「${preset.name}」`); });
      remove.disabled = saving;
      remove.setAttribute('aria-label', `删除方案 ${preset.name}`);
      const presetCost = priced.items.some(item => item.incompatible) ? '含普通献祭排除项'
        : priced.costSum == null ? '当前不可购买' : money(priced.costSum);
      row.append(load, make('span', `阈值 ${money(preset.threshold)} · ${priced.qty} 件 · ${presetCost}`), remove);
      saved.append(row);
    }
    UI.append(saved);
    host.replaceChildren(UI);
  }
  return { draw, observe, clearExcluded() { excluded.clear(); activePresetId = null; } };
}
