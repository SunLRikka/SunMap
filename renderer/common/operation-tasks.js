// 个人行动任务仅保存在本机当前模式。普通任务的前置推断、房间与导出都不消费这些记录。
const kinds = { daily: '日常', weekly: '周常' };
const key = mode => 'sunmap.operations.v1.' + mode;
const clean = value => String(value || '').trim();
// 只有行尾独立的计数才忽略已完成数量。型号、口径、距离和要求总数都属于任务条件。
const cleanGoal = goal => clean(goal).replace(/(\d+\s*\/\s*\d+)\s*\n\s*Q\s*$/, '$1');
const objectiveKey = s => s.replace(/(^|[ \t])\d+[ \t]*\/[ \t]*(\d+)[ \t]*$/gm, '$1/$2').replace(/\s+/g, '');

export function sameOperation(a, b) {
  return a.trader === b.trader && a.title === b.title && a.location === b.location &&
    objectiveKey(a.originalGoal ?? a.goal) === objectiveKey(b.originalGoal ?? b.goal) && Math.abs(a.expiresAt - b.expiresAt) < 120000;
}

export function mergeOperations(previous, incoming, now) {
  const rows = previous.filter(row => row.expiresAt > now);
  for (const raw of incoming) {
    const { takenAt, expiresAt, kind } = raw;
    if (raw.skip || !Object.hasOwn(kinds, kind) || !clean(raw.goal) ||
        !Number.isFinite(takenAt) || !Number.isFinite(expiresAt) || expiresAt <= now ||
        takenAt > now + 60000 || expiresAt <= takenAt || expiresAt - takenAt > 7 * 86400000) continue;
    const item = { kind, takenAt, expiresAt, title: clean(raw.title).slice(0, 180), location: clean(raw.location).slice(0, 25),
      trader: clean(raw.trader).slice(0, 25), goal: cleanGoal(raw.goal), done: false };
    const i = rows.findIndex(r => sameOperation(r, item));
    if (i < 0) rows.push(item);
    else if (rows[i].takenAt <= takenAt) {
      // 周常最后一天的倒计时也不带“天”。重拍时沿用已确认的周期。
      if (!raw.corrected) item.kind = rows[i].kind;
      rows[i] = { ...item, done: rows[i].done, checked: rows[i].checked, paused: rows[i].paused };
    }
  }
  return rows;
}

function element(type, text, cls) {
  const el = document.createElement(type);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function action(label, fn) {
  const el = element('button', label, 'chip');
  el.type = 'button';
  el.addEventListener('click', fn);
  return el;
}
function cycle(row, update) {
  const select = element('select');
  select.ariaLabel = '任务周期';
  for (const [value, text] of Object.entries(kinds)) select.add(new Option(text, value));
  select.value = row.kind;
  select.onchange = () => update(select.value);
  return select;
}
export function timeLeft(expiresAt, now) {
  const minutes = Math.ceil((expiresAt - now) / 60000);
  if (minutes <= 0) return '已到期';
  const days = Math.floor(minutes / 1440);
  return (days ? days + '天 ' : '') + Math.floor(minutes % 1440 / 60) + '时' + minutes % 60 + '分';
}

const norm = value => clean(value).normalize('NFKC').replace(/[\s“”"「」]/g, '');
const catalogs = new WeakMap();
function catalog(dump) {
  if (!dump) return new Map();
  if (!catalogs.has(dump)) {
    const byName = new Map();
    for (const [id, name] of Object.entries(dump.items || {})) {
      const key = norm(name);
      byName.set(key, byName.has(key) ? null : { id, name });
    }
    catalogs.set(dump, byName);
  }
  return catalogs.get(dump);
}

// 用截图上的进度作为已交数。仓库里有同名物品不代表已经交给商人。
export function operationDetails(row, dump) {
  const location = norm(row.location).replace(/^(?:Scav|PMC)/i, '');
  const map = Object.entries(dump?.maps || {}).find(([, m]) => location && norm(m.name) === location)?.[0];
  const scav = /^(?:黑商|Fence)$/i.test(row.trader) || /^Scav/i.test(norm(row.location));
  const trader = dump?.traders?.find(t => scav ? t.slug === 'fence' : t.name === row.trader);
  const goals = row.goal.split(/\r?\n/).filter(Boolean).map(raw => {
    const match = raw.match(/(?:^|\s)(\d+)\s*\/\s*(\d+)\s*$/);
    const progress = match && +match[2] > 0 && +match[1] <= +match[2] && +match[2] <= 99999
      ? { current:+match[1], count:+match[2], remaining:+match[2] - +match[1] } : null;
    const text = norm(progress ? raw.slice(0, match.index) : raw);
    const handover = text.match(/^(?:上交|移交|提交)(在战局中找到(?:或合成)?的)?(?:物品)?[:：]?(.+)$/);
    const item = handover && catalog(dump).get(handover[2].replace(/马保路香烟/g, '马宝路香烟'));
    const kill = text.match(/^(?:消灭|击杀|淘汰)(?:任意|目标:?)?([^:]+)(?::(.*))?$/);
    const fir = !!handover?.[1];
    const label = item ? item.name + (fir ? ' · 战局中找到或合成' : '') :
      kill ? '击杀 ' + kill[1] + (kill[2] ? ' · ' + kill[2].replace(/^从高于(\d+)米的距离$/, '$1 米外') : '') :
      (progress ? raw.slice(0, match.index) : raw);
    return { label, item, fir, progress };
  });
  return { map, location: location || '地点待核对', role: scav ? 'Scav' : 'PMC', trader, goals };
}

// 保留截图原始要求作为重拍时的匹配依据，避免手补缺失数量后生成第二份任务。
export function operationProgressPatch(row, index, current, count) {
  const goals = row.goal.split(/\r?\n/).filter(Boolean);
  if (!Number.isInteger(index) || !goals[index] || !Number.isInteger(current) || !Number.isInteger(count) ||
      current < 0 || current > count || count < 1 || count > 99999) return null;
  const label = goals[index].replace(/\s+\d+\s*\/\s*\d+\s*$/, '').trim();
  goals[index] = label + ' ' + current + '/' + count;
  return { goal: goals.join('\n'), originalGoal: row.originalGoal ?? row.goal };
}

export function operationNeeds(rows, dump, now) {
  return rows.flatMap(row => {
    if (row.done || row.checked === false || row.expiresAt <= now) return [];
    const { goals } = operationDetails(row, dump);
    return goals.filter(g => g.item && g.progress?.remaining).map(g => ({
      itemId:g.item.id, name:row.trader + ' · ' + row.title, remaining:g.progress.remaining,
      fir:g.fir, expiresAt:row.expiresAt,
    }));
  });
}

export function operationHints(rows, dump, now, mapId, role) {
  return rows.filter(r => !r.done && r.expiresAt > now).flatMap(row => {
    const d = operationDetails(row, dump);
    if (d.role.toLowerCase() !== role || (d.map ? d.map !== mapId : !/^任意地(?:点|图)$/.test(d.location))) return [];
    return d.goals.filter(g => g.progress?.remaining !== 0).map(g =>
      row.trader + ' · ' + g.label + (g.progress ? ' · 还差 ' + g.progress.remaining : ''));
  });
}

export function operationReview(host, result, changes, changed, hooks = {}) {
  const rows = result.operations || [];
  if (result.operationDisabled) host.append(element('div',
    '已跳过 ' + result.operationDisabled + ' 张行动任务截图。请在设置 → 任务与剧情开启「显示并识别日常、周常任务」后重新导入。', 'warn'));
  if (!rows.length && !result.operationSkipped && !result.operationIncomplete) return;
  if (changes) {
    host.append(element('div', '行动任务已核对，可在任务栏的「日常 / 周常」中查看。', 'ok'));
    return;
  }
  result.operations = mergeOperations([], rows, Date.now());
  const skipped = result.operationSkipped || 0;
  const incomplete = result.operationIncomplete || 0;
  if (skipped) host.append(element('div', '未确认接取 · ' + skipped + ' 张', 'warn'));
  if (incomplete) host.append(element('div', incomplete + ' 张信息不全，请截全倒计时、目标和奖励标题', 'warn'));
  if (result.operations.length < rows.length) host.append(element('div', '重复或已过期的截图已略过。', 'warn'));
  if (!result.operations.length) return;
  const list = element('details', '', 'scan-operations');
  list.open = true;
  const title = element('summary');
  list.append(title);
  host.append(list);
  function selection() {
    title.textContent = '行动任务 · 已选 ' + result.operations.filter(r => !r.skip && clean(r.goal)).length + '/' + result.operations.length;
  }
  for (const row of result.operations) {
    const box = element('div', '', 'op-review scan-task');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = true;
    check.ariaLabel = '保存' + row.title;
    const head = element('div', '', 'scan-task-heading');
    const preview = element('div', '', 'scan-op-goals');
    const editor = element('details', '', 'scan-op-edit');
    const edit = element('summary', '校正');
    editor.append(edit);
    function paint() {
      const d = operationDetails(row, hooks.dump);
      head.replaceChildren(check);
      if (d.trader?.slug && hooks.portrait) head.append(hooks.portrait(d.trader));
      head.append(element('strong', row.title), element('span', kinds[row.kind], 'qbadge'),
        element('span', row.trader, 'qbadge trader'), element('span', d.role, 'qbadge'),
        element('span', d.location, 'qbadge'));
      const time = element('span', '剩 ' + timeLeft(row.expiresAt, Date.now()), 'op-time');
      time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
      head.append(time);
      preview.replaceChildren();
      for (const goal of d.goals) {
        const line = element('div', '', 'scan-op-goal');
        if (goal.item) {
          const image = element('img');
          image.alt = '';
          image.src = 'app://data/item-icons/' + goal.item.id + '-icon.webp';
          image.onerror = () => { image.hidden = true; };
          line.append(image);
        }
        line.append(element('span', goal.label));
        if (goal.progress) {
          const { current, count } = goal.progress;
          const bar = element('progress');
          bar.max = count;
          bar.value = current;
          bar.ariaLabel = goal.label;
          line.append(bar, element('b', current + '/' + count));
        }
        preview.append(line);
      }
      if (!d.goals.length) preview.append(element('span', '请补充任务目标', 'warn'));
      selection();
    }
    check.onchange = () => { row.skip = !check.checked; selection(); changed(); };
    const fields = element('div', '', 'scan-op-fields');
    fields.append(cycle(row, kind => { row.kind = kind; row.corrected = true; paint(); changed(); }));
    for (const [field, label] of [['trader', '商人'], ['location', '地点'], ['goal', '目标和进度']]) {
      const input = element(field === 'goal' ? 'textarea' : 'input');
      if (field !== 'goal') { input.type = 'text'; input.maxLength = 25; }
      input.placeholder = label;
      input.ariaLabel = label;
      input.value = row[field];
      input.oninput = () => { row[field] = input.value; paint(); changed(); };
      fields.append(input);
    }
    editor.append(fields);
    paint();
    box.append(head, preview, editor);
    list.append(box);
  }
}

export function canApplyTasks(result) {
  return !!(result?.matched?.length || result?.operations?.some(row => !row.skip && clean(row.goal)));
}

// 截图没有游戏任务 ID。筛选隐藏、手动完成的同商人任务也会造成歧义，不能因此自动勾中另一行。
export function operationLogMatches(rows, dump, events, claimed, now) {
  const matches = new Map();
  for (const event of events) {
    if (!event.id || claimed.has(event.id) || !(event.at <= now && event.at > now - 7 * 86400000)) continue;
    // 旧版凭据按模板保存，只排除已核对过的那一次，不屏蔽后来复用相同模板的任务。
    if (claimed.get(event.id.split('.')[0]) === event.at) continue;
    const trader = dump?.traders?.find(t => t.id === event.traderId)?.name;
    if (!trader) continue;
    const choices = rows.filter(r => r.trader === trader && r.takenAt < event.at && r.expiresAt > now &&
      (!Number.isFinite(event.startedAt) || event.startedAt <= r.takenAt));
    for (const row of choices) {
      if (row.done) continue;
      if (!matches.has(row)) matches.set(row, []);
      matches.get(row).push({ ...event, count: choices.length });
    }
  }
  return matches;
}

export function mountOperations(host, mode, openShots, hooks = {}) {
  const body = host;
  const collapsed = new Set();
  let current, data, expiryTimer, logSignature;
  const skipped = new Set();
  let clocks = [];
  const expanded = new Set();
  let rows;
  const logs = () => hooks.logCompletions?.(current) || [];
  const claimKey = () => key(current) + '.claimed';
  // 单独保留去重凭据，恢复、移除、重拍或先到期的任务都不能让同一通知再完成另一行。
  function claims(now) {
    try {
      const saved = JSON.parse(localStorage.getItem(claimKey()) || '[]');
      return new Map(saved.filter(([, at]) => at > now - 7 * 86400000));
    } catch { return new Map(); }
  }
  function applyNotices(live, now) {
    const events = logs();
    if (!data || !live.length || !events.some(e => Number.isFinite(e.startedAt))) return live;
    const used = claims(now);
    const matches = operationLogMatches(live, data, events, used, now);
    const next = live.slice();
    let changed = false;
    for (const [i, row] of live.entries()) {
      const choices = matches.get(row);
      const event = choices?.length === 1 && choices[0];
      // 接取、截图、完成必须同属本周期，且通知与任务双向唯一。周常末日被识成日常时留给人工核对。
      if (event?.count !== 1 || !Number.isFinite(event.startedAt) ||
          event.startedAt < row.expiresAt - (row.kind === 'weekly' ? 7 : 1) * 86400000 || used.has(event.id)) continue;
      used.set(event.id, event.at);
      next[i] = { ...row, done:true };
      changed = true;
    }
    if (!changed) return live;
    localStorage.setItem(claimKey(), JSON.stringify([...used]));
    return next;
  }
  function draw() {
    clearTimeout(expiryTimer);
    if (rows.length) {
      const next = Math.min(...rows.map(row => row.expiresAt));
      expiryTimer = setTimeout(expire, Math.max(1, Math.min(2147483647, next - Date.now())));
    }
    render();
    hooks.changed?.();
  }
  function store(value) {
    const now = Date.now();
    const live = value.filter(r => r.expiresAt > now);
    localStorage.setItem(key(current), JSON.stringify(live));
    adopt(live);
  }
  function adopt(live) {
    const previous = rows;
    rows = live;
    for (const old of previous) {
      if (live.includes(old)) continue;
      const next = live.find(r => sameOperation(old, r));
      for (const set of [skipped, expanded]) if (set.delete(old) && next) set.add(next);
      hooks.updated?.(old, next || null);
    }
    draw();
  }
  function expire() {
    if (!rows.some(row => row.expiresAt <= Date.now())) return draw();
    // 另一个地图窗口可能刚保存了进度，过期清理要从最新记录中剔除。
    sync(true);
  }
  function sync(reload = false) {
    if (!reload && current === mode() && data === hooks.dump?.()) return;
    if (current !== mode()) {
      expanded.clear();
      skipped.clear();
      for (const old of rows || []) hooks.updated?.(old, null);
      rows = [];
    }
    current = mode();
    data = hooks.dump?.();
    let loaded = [];
    try {
      const saved = JSON.parse(localStorage.getItem(key(current)) || '[]');
      loaded = saved.filter(row => row && Object.hasOwn(kinds, row.kind) && typeof row.goal === 'string' &&
        Number.isFinite(row.takenAt) && Number.isFinite(row.expiresAt));
    } catch {}
    const normalized = loaded.map(r => ({ ...r, goal: cleanGoal(r.goal) }));
    const now = Date.now(), next = applyNotices(normalized, now);
    if (next !== normalized || normalized.some((r,i) => r.goal !== loaded[i].goal || r.expiresAt <= now)) store(next);
    else adopt(normalized);
  }
  function update(index, patch) {
    const copy = rows.slice();
    const open = expanded.delete(copy[index]);
    if (patch) copy[index] = { ...copy[index], ...patch };
    else copy.splice(index, 1);
    if (open && patch) expanded.add(copy[index]);
    store(copy);
  }
  const inactive = row => row.paused || skipped.has(row);
  const eligible = row => !row.done && row.checked !== false && row.expiresAt > Date.now();
  function raidControls(row, idx) {
    if (!eligible(row)) return null;
    const wrap = element('div', '', 'quest-row-participation');
    const label = element('label', '', 'quest-participation');
    const check = element('input', '', 'quest-task-skip');
    check.type = 'checkbox';
    check.checked = !inactive(row);
    check.onchange = () => {
      if (check.checked) skipped.delete(row);
      else skipped.add(row);
      if (row.paused) update(idx, {paused:false});
      else draw();
    };
    label.append(check, '本局参与');
    const restore = !row.paused && skipped.has(row) && hooks.filters?.().inactiveOnly;
    const pause = action(row.paused ? '恢复参与' : restore ? '恢复本局' : '暂停多局', () => {
      if (restore) { skipped.delete(row); draw(); }
      else { skipped.delete(row); update(idx, { paused: !row.paused }); }
    });
    pause.className = 'quest-pause' + (row.paused ? ' paused' : '');
    wrap.append(label, pause);
    return wrap;
  }
  function matches(row, d, ui) {
    const q = norm(ui.query).toLowerCase();
    if (q) {
      const text = [kinds[row.kind] + '任务', row.title, row.trader, d.trader?.nickname, d.role,
        d.location, row.goal, ...d.goals.map(g => g.label)].join(' ');
      if (!norm(text).toLowerCase().includes(q)) return false;
      if (ui.searchAll) return true;
    }
    // 行动任务只在本机保存，不能作为队友已接或共同已接的证据。
    if (ui.peerCheckedOnly) return false;
    if (ui.inactiveOnly) return !row.done && row.checked !== false && inactive(row);
    if (ui.squadOnly || ui.requirementTier) return false;
    if (ui.showDone || ui.showFailed || ui.showIgnored) {
      if (!ui.showDone || !row.done) return false;
    } else if (row.done || ((ui.checkedOnly || ui.eitherCheckedOnly) && row.checked === false)) return false;
    if (ui.trader && ui.trader !== d.trader?.id) return false;
    if (ui.locationOnly && !d.map) return false;
    if (ui.mapOnly && ui.mapId && d.map !== ui.mapId && !/^任意地(?:点|图)$/.test(d.location)) return false;
    return true;
  }

  function progressControls(row, idx, goal, index) {
    const group = element('div', '', 'quest-obj-actions');
    const controls = element('div', '', 'quest-obj-count');
    const p = goal.progress;
    const status = element('span', p ? '还差 ' + p.remaining : '请补目标数量', 'op-remaining');
    function field(cls, name, value, min, max) {
      const input = element('input', '', cls);
      input.type = 'number';
      input.min = String(min);
      input.max = String(max);
      input.step = '1';
      input.value = String(value);
      input.setAttribute('aria-label', goal.label + ' ' + name);
      input.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
        if (e.key === 'Escape') { input.value = String(value); input.blur(); }
      });
      input.addEventListener('change', () => save(0));
      return input;
    }
    function save(delta) {
      // 详情卡和行内编辑共用一条记录。切换模式或重拍后不能再用旧下标写入。
      if (rows[idx] !== row || row.expiresAt <= Date.now()) return;
      const n = currentInput.valueAsNumber + delta, total = target.valueAsNumber;
      const patch = operationProgressPatch(row, index, n, total);
      if (!patch) {
        currentInput.value = String(p?.current ?? 0);
        target.value = String(p?.count ?? '');
        status.textContent = '请输入整数，进度须在 0 和目标数量之间，目标为 1 至 99999';
        return;
      }
      if (n !== p?.current || total !== p?.count) update(idx, patch);
    }
    function step(delta) {
      const button = action(delta > 0 ? '+' : '−', () => save(delta));
      button.className = 'qi-adjust';
      button.setAttribute('aria-label', goal.label + (delta > 0 ? ' 增加进度' : ' 减少进度'));
      button.disabled = row.done || !p || (delta > 0 ? !p.remaining : !p.current);
      // 在输入框改完后直接点加减时，先失焦保存会重画并吃掉本次点击。
      button.addEventListener('mousedown', e => e.preventDefault());
      return button;
    }
    const currentInput = field('op-current', '已完成数量', p?.current ?? 0, 0, p?.count ?? 99999);
    const target = field('op-target', '目标数量', p?.count ?? '', 1, 99999);
    target.placeholder = '目标';
    currentInput.disabled = row.done || !p;
    target.disabled = !!row.done;
    controls.append(step(-1), currentInput, step(1), ' / ', target);
    group.append(controls, status);
    return group;
  }

  function detailFor(row, d = operationDetails(row, data), now = Date.now()) {
    const idx = rows.indexOf(row);
    if (idx < 0 || row.expiresAt <= now) return null;
    const detail = element('div', '', 'quest-detail op-detail');
    const list = element('div', '', 'quest-obj-list');
    for (const [index, goal] of d.goals.entries()) {
      const line = element('div', '', 'quest-obj');
      const content = element('div', '', 'quest-obj-content');
      const label = element('div', '', 'quest-obj-text');
      if (goal.item) {
        const item = action(goal.item.name, () => hooks.item?.(goal.item.id));
        item.className = 'quest-item-link';
        label.append('上交 ', item, goal.fir ? ' · 战局中找到或合成' : '');
      } else label.textContent = goal.label;
      content.append(label, progressControls(row, idx, goal, index));
      line.append(content);
      list.append(line);
    }
    const source = element('details', '', 'op-source');
    source.append(element('summary', '截图原文'), element('div', row.originalGoal ?? row.goal, 'op-goal'));
    const tools = element('div', '', 'op-tools');
    const edit = patch => { if (rows[idx] === row) update(idx, patch); };
    tools.append(cycle(row, kind => edit({ kind })), action('移除', () => edit()));
    detail.append(list, source, tools);
    return detail;
  }

  function logControls(badges, row, idx, choices, now) {
    const time = at => new Date(at).toLocaleTimeString('zh-CN', { hour12:false, hour:'2-digit', minute:'2-digit', second:'2-digit',
      ...(new Date(at).toDateString() !== new Date(now).toDateString() && {month:'numeric',day:'numeric'}) });
    let chosen = choices.length === 1 ? choices[0] : null;
    const confirm = action('确认完成', () => {
      if (!chosen || current !== mode() || rows[idx] !== row) return;
      // 另一个地图窗口可能已确认或更新过截图。操作前重查开关、时间和凭据。
      if (localStorage.getItem(key(current)) !== JSON.stringify(rows)) return sync(true);
      const at = Date.now(), used = claims(at);
      const valid = operationLogMatches(rows, data, logs(), used, at).get(row);
      if (!valid?.some(event => event.id === chosen.id && event.at === chosen.at)) return render();
      used.set(chosen.id, chosen.at);
      localStorage.setItem(claimKey(), JSON.stringify([...used]));
      update(idx, { done:true });
    });
    confirm.className = 'chip op-log-confirm';
    confirm.title = '日志只确认商人有任务完成，无法核对目标。请确认通知属于本行，完成后可在已完成列表恢复。';
    if (chosen) {
      const extra = chosen.count > 1 ? ' · 核对 ' + chosen.count + ' 项' : '';
      badges.append(element('span', '日志 ' + time(chosen.at) + extra, 'qbadge op-log-time'));
    } else {
      const select = element('select', '', 'op-log-pick');
      select.ariaLabel = '核对同商人完成通知';
      select.add(new Option('核对 ' + choices.length + ' 条日志', ''));
      for (const event of choices) select.add(new Option(time(event.at) + (event.count > 1 ? ' · ' + event.count + ' 项' : ''), event.id));
      confirm.disabled = true;
      select.onchange = () => {
        chosen = choices.find(event => event.id === select.value);
        confirm.disabled = !chosen;
      };
      badges.append(select);
    }
    badges.append(confirm);
  }

  function renderRow({ row, d, idx }, now, choices) {
    const card = element('div', '', 'op-card quest-row');
    const checked = !row.done && row.checked !== false;
    card.classList.toggle('checked', checked);
    const main = element('div', '', 'quest-row-main');
    const box = element('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.disabled = !!row.done;
    box.ariaLabel = '勾选' + row.title;
    box.onchange = () => update(idx, { checked: box.checked });
    const text = element('div', '', 'quest-row-text');
    const title = action(row.title, toggle);
    title.className = 'quest-row-name op-inline op-toggle';
    if (d.trader?.slug && hooks.portrait) title.prepend(hooks.portrait(d.trader));
    const badges = element('div', '', 'quest-row-badges');
    badges.append(element('span', row.trader, 'qbadge trader'), element('span', d.role, 'qbadge'));
    if (d.map) {
      const go = action(d.location, () => hooks.goto?.(d.map));
      go.className = 'quest-obj-go';
      badges.append(go);
    } else badges.append(element('span', d.location, 'qbadge'));
    const time = element('span', row.done ? '已完成' : timeLeft(row.expiresAt, now), 'op-time');
    time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
    clocks.push({ time, row, active: !row.done });
    badges.append(time);
    if (choices) logControls(badges, row, idx, choices, now);
    const detail = detailFor(row, d, now);
    const sub = d.goals.map(g => g.label + (g.progress ? ' ' + g.progress.current + '/' + g.progress.count : '')).join(' · ');
    text.append(title, element('div', sub, 'quest-row-sub'), badges);
    const actions = element('div', '', 'quest-row-actions');
    function toggle() {
      if (!expanded.delete(row)) expanded.add(row);
      detail.hidden = !expanded.has(row);
      title.setAttribute('aria-expanded', String(!detail.hidden));
    }
    const show = action('详情', hooks.detail ? () => hooks.detail(row) : toggle);
    show.className = 'quest-detail-btn op-details';
    detail.hidden = !expanded.has(row);
    title.setAttribute('aria-expanded', String(!detail.hidden));
    const finish = action(row.done ? '恢复' : '完成', () => update(idx, { done: !row.done }));
    finish.className = 'quest-row-done' + (row.done ? ' on' : '');
    actions.append(show, finish);
    text.onclick = e => { if (!e.target.closest('button, select')) toggle(); };
    main.append(box, text);
    const participation = raidControls(row, idx);
    if (participation) main.append(participation);
    main.append(actions);
    card.append(main, detail);
    return card;
  }

  function render() {
    const now = Date.now();
    const events = logs();
    logSignature = JSON.stringify(events);
    const candidates = events.length ? operationLogMatches(rows, data, events, claims(now), now) : new Map();
    if (data) hooks.needs?.(current, operationNeeds(rows, data, now));
    clocks = [];
    const ui = hooks.filters?.() || {};
    const visible = [];
    for (const [idx, row] of rows.entries()) {
      if (row.expiresAt <= now) continue;
      const d = operationDetails(row, data);
      if (matches(row, d, ui)) visible.push({ row, d, idx });
    }
    const header = element('div', '', 'op-head');
    const add = action('截图添加', openShots);
    add.className = 'chip op-add';
    header.append(element('span', '日常 / 周常'), add);
    body.replaceChildren(header);
    if (!rows.some(row => row.expiresAt > now)) body.append(element('div', '接取后，在角色或商人页逐个展开任务，截全倒计时、目标和奖励标题。', 'op-hint'));
    for (const kind of Object.keys(kinds)) {
      const group = visible.filter(entry => entry.row.kind === kind).sort((a, b) => a.row.expiresAt - b.row.expiresAt);
      if (!group.length) continue;
      const section = element('section', '', 'op-group quest-trader-group');
      section.dataset.kind = kind;
      const list = element('div', '', 'quest-rows');
      const caret = element('span', '', 'legend-caret');
      const head = action('', () => {
        if (!collapsed.delete(kind)) collapsed.add(kind);
        display();
      });
      head.className = 'quest-trader-head';
      head.append(caret, element('span', kinds[kind] + '任务', 'quest-trader-name'), element('span', String(group.length), 'quest-trader-count'));
      function display() {
        const open = !collapsed.has(kind);
        section.classList.toggle('collapsed', !open);
        head.setAttribute('aria-expanded', String(open));
        caret.textContent = open ? '▼' : '▶';
      }
      display();
      for (const entry of group) list.append(renderRow(entry, now, candidates.get(entry.row)));
      section.append(head, list);
      body.append(section);
    }
  }
  sync();
  setInterval(() => {
    // 只在跨过到期边界时更新分组，留住用户正在操作的控件和滚动位置。
    const now = Date.now();
    for (const { row, active, time } of clocks) {
      if (row.expiresAt <= now) return expire();
      if (active) time.textContent = timeLeft(row.expiresAt, now);
    }
  }, 60000);
  window.addEventListener('storage', e => {
    if (e.key === key(current)) sync(true);
    else if (e.key === claimKey()) render();
  });
  return {
    sync,
    syncLog() { if (logSignature !== JSON.stringify(logs())) sync(true); },
    host, detailFor,
    refresh: render,
    activeForCounts() {
      if (current !== mode()) return [];
      return rows.filter(row => eligible(row) && !inactive(row)).flatMap(row => {
        const { map, location, role, goals } = operationDetails(row, data);
        if (!goals.some(g => g.progress?.remaining !== 0)) return [];
        return [{ map, anyMap:/^任意地(?:点|图)$/.test(location), role:role.toLowerCase() }];
      });
    },
    canSkip: () => rows.some(r => eligible(r) && !inactive(r)),
    canRestore: () => rows.some(r => eligible(r) && skipped.has(r)),
    skipAll() {
      for (const row of rows) if (eligible(row) && !inactive(row)) skipped.add(row);
      draw();
    },
    restore() {
      if (skipped.size) { skipped.clear(); draw(); }
    },
    collapse() {
      expanded.clear();
      for (const button of host.querySelectorAll('.op-toggle')) button.setAttribute('aria-expanded', 'false');
      for (const panel of host.querySelectorAll('.quest-detail')) panel.hidden = true;
    },
    apply(incoming) {
      sync();
      const before = rows;
      const now = Date.now();
      const after = applyNotices(mergeOperations(before, incoming, now), now);
      collapsed.clear();
      store(after);
      return { before, after, mode: current };
    },
    undo(change) {
      sync();
      if (current !== change.mode) throw Error('请切回同步时的游戏模式');
      // 用户手动处理过的记录保留，只回滚本次识别仍未改动的行。
      const restored = rows.flatMap(row => {
        const applied = change.after.find(r => sameOperation(r, row));
        if (!applied || JSON.stringify(applied) !== JSON.stringify(row)) return [row];
        return change.before.filter(r => sameOperation(r, row));
      });
      store(restored);
    },
  };
}
