// 个人行动任务仅保存在本机当前模式。普通任务的前置推断、房间与导出都不消费这些记录。
const kinds = { daily: '日常', weekly: '周常' };
const key = mode => 'sunmap.operations.v1.' + mode;
const clean = value => String(value || '').trim();
// 只有行尾独立的计数才忽略已完成数量。型号、口径、距离和要求总数都属于任务条件。
const objectiveKey = s => s.replace(/(^|[ \t])\d+[ \t]*\/[ \t]*(\d+)[ \t]*$/gm, '$1/$2').replace(/\s+/g, '');

export function sameOperation(a, b) {
  return a.trader === b.trader && a.title === b.title && a.location === b.location &&
    objectiveKey(a.goal) === objectiveKey(b.goal) && Math.abs(a.expiresAt - b.expiresAt) < 120000;
}

export function mergeOperations(previous, incoming, now) {
  const rows = previous.slice();
  for (const raw of incoming) {
    const { takenAt, expiresAt, kind } = raw;
    if (raw.skip || !Object.hasOwn(kinds, kind) || !clean(raw.goal) ||
        !Number.isFinite(takenAt) || !Number.isFinite(expiresAt) || expiresAt <= now ||
        takenAt > now + 60000 || expiresAt <= takenAt || expiresAt - takenAt > 7 * 86400000) continue;
    const item = { kind, takenAt, expiresAt, title: clean(raw.title).slice(0, 180), location: clean(raw.location).slice(0, 25),
      trader: clean(raw.trader).slice(0, 25), goal: clean(raw.goal), done: false };
    const i = rows.findIndex(r => sameOperation(r, item));
    if (i < 0) rows.push(item);
    else if (rows[i].takenAt <= takenAt) {
      // 周常最后一天的倒计时也不带“天”。重拍时沿用已确认的周期。
      if (!raw.corrected) item.kind = rows[i].kind;
      rows[i] = { ...item, done: rows[i].done };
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

export function operationNeeds(rows, dump, now) {
  return rows.flatMap(row => {
    if (row.done || row.expiresAt <= now) return [];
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

export function operationReview(host, result, changes, changed) {
  const rows = result.operations || [];
  if (!rows.length && !result.operationSkipped && !result.operationIncomplete) return;
  if (changes) {
    host.append(element('div', '行动任务已核对，可在任务栏的「日常 / 周常」中查看。', 'ok'));
    return;
  }
  result.operations = mergeOperations([], rows, Date.now());
  const skipped = result.operationSkipped || 0;
  const incomplete = result.operationIncomplete || 0;
  host.append(element('div', '行动任务 · ' + result.operations.length + ' 条待核对' +
    (skipped ? ' · 未确认接取 ' + skipped + ' 张' : '') +
    (incomplete ? ' · 目标或时限不清 ' + incomplete + ' 张' : ''), 'op-title'));
  if (result.operations.length < rows.length) host.append(element('div', '重复或已过期的截图已略过。', 'warn'));
  if (!result.operations.length) return;
  host.append(element('div', '请核对商人、地点和目标。到期时间按截图时间估算，周常最后一天请手选「周常」。', 'op-hint'));
  for (const row of result.operations) {
    const box = element('div', '', 'op-review');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = true;
    check.ariaLabel = '保存' + row.title;
    check.onchange = () => { row.skip = !check.checked; changed(); };
    box.append(check, cycle(row, kind => { row.kind = kind; row.corrected = true; }),
      element('strong', row.title), element('span', '剩 ' + timeLeft(row.expiresAt, Date.now())));
    for (const [field, label] of [['trader', '商人'], ['location', '地点'], ['goal', '目标和进度']]) {
      const input = element(field === 'goal' ? 'textarea' : 'input');
      if (field !== 'goal') {
        input.type = 'text';
        input.maxLength = 25;
      }
      input.placeholder = label;
      input.ariaLabel = label;
      input.value = row[field];
      input.oninput = () => { row[field] = input.value; changed(); };
      box.append(input);
    }
    host.append(box);
  }
}

export function canApplyTasks(result) {
  return !!(result?.matched?.length || result?.operations?.some(row => !row.skip && clean(row.goal)));
}

export function mountOperations(host, mode, openShots, hooks = {}) {
  const summary = element('summary');
  const body = element('div', '', 'op-body');
  host.replaceChildren(summary, body);
  let current, data, lastRaid;
  let clocks = [];
  const expanded = new Set();
  let rows;
  function store(value) {
    localStorage.setItem(key(current), JSON.stringify(value));
    rows = value;
    render();
  }
  function sync() {
    if (current === mode() && data === hooks.dump?.()) return;
    current = mode();
    data = hooks.dump?.();
    expanded.clear();
    try {
      const saved = JSON.parse(localStorage.getItem(key(current)) || '[]');
      rows = saved.filter(row => row && Object.hasOwn(kinds, row.kind) && typeof row.goal === 'string' &&
        Number.isFinite(row.takenAt) && Number.isFinite(row.expiresAt));
    } catch { rows = []; }
    render();
  }
  function update(index, patch) {
    const copy = rows.slice();
    const open = expanded.delete(copy[index]);
    if (patch) copy[index] = { ...copy[index], ...patch };
    else copy.splice(index, 1);
    if (open && patch) expanded.add(copy[index]);
    store(copy);
  }
  function render() {
    const now = Date.now();
    if (data) hooks.needs?.(current, operationNeeds(rows, data, now));
    clocks = [];
    const active = rows.filter(r => !r.done && r.expiresAt > now);
    const count = k => active.filter(r => r.kind === k).length;
    summary.textContent = '日常 ' + count('daily') + '　周常 ' + count('weekly');
    body.replaceChildren(action('截图添加', openShots));
    const expired = rows.filter(r => r.expiresAt <= now);
    if (expired.length) body.append(action('清除到期 ' + expired.length, () => store(rows.filter(r => r.expiresAt > Date.now()))));
    body.append(element('div', rows.length ? '重拍可更新进度，完成后请手动勾选。' :
      '接取后，在商人页逐个选中行动任务并截图，保留目标和倒计时。', 'op-hint'));
    for (const kind of ['daily', 'weekly']) {
      const group = rows.filter(r => r.kind === kind).sort((a, b) => a.expiresAt - b.expiresAt);
      if (!group.length) continue;
      body.append(element('strong', kinds[kind] + '任务', 'op-title'));
      for (const row of group) {
        const idx = rows.indexOf(row);
        const d = operationDetails(row, data);
        const card = element('div', '', 'op-card quest-row');
        const active = !row.done && row.expiresAt > now;
        card.classList.toggle('checked', active);
        card.classList.toggle('op-muted', !active);
        const main = element('div', '', 'quest-row-main');
        const done = element('input');
        done.type = 'checkbox';
        done.checked = active;
        done.disabled = row.expiresAt <= now;
        done.title = '已接 · 取消勾选标记完成';
        done.onchange = () => update(idx, { done: !done.checked });
        const text = element('div', '', 'quest-row-text');
        const title = element('div', row.title, 'quest-row-name');
        if (d.trader?.slug && hooks.portrait) title.prepend(hooks.portrait(d.trader));
        const badges = element('div', '', 'quest-row-badges');
        badges.append(element('span', row.trader, 'qbadge trader'), element('span', d.role, 'qbadge'));
        if (d.map) badges.append(action(d.location, () => hooks.goto?.(d.map)));
        else badges.append(element('span', d.location, 'qbadge'));
        const time = element('span', row.done ? '已完成' : timeLeft(row.expiresAt, now), 'op-time');
        time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
        clocks.push({time, row, active});
        badges.append(time);
        const detail = element('div', '', 'quest-detail');
        const sub = element('div', '', 'quest-row-sub');
        for (const g of d.goals) {
          const count = g.progress ? ' ' + g.progress.current + '/' + g.progress.count : '';
          sub.append(element('div', g.label + count));
          const line = element('div', '', 'quest-obj');
          if (g.item) line.append(action(g.item.name, () => hooks.item?.(g.item.id)),
            g.fir ? ' 战局中找到或合成' : ' 上交');
          else line.append(g.label);
          if (g.progress) line.append(element('span', count + ' · 还差 ' + g.progress.remaining, 'qbadge'));
          detail.append(line);
        }
        text.append(title, sub, badges);
        const tools = element('div', '', 'op-tools');
        tools.append(cycle(row, kind => update(idx, { kind })), action('移除', () => update(idx)));
        detail.append(element('div', row.goal, 'op-goal'), tools);
        const actions = element('div', '', 'quest-row-actions');
        const toggle = () => {
          if (!expanded.delete(row)) expanded.add(row);
          detail.hidden = !expanded.has(row);
        };
        const finish = action(row.done ? '恢复' : '完成', () => update(idx, { done: !row.done }));
        finish.className = 'quest-row-done' + (row.done ? ' on' : '');
        finish.disabled = row.expiresAt <= now;
        actions.append(action('详情', toggle), finish);
        text.onclick = e => { if (!e.target.closest('button')) toggle(); };
        main.append(done, text, actions);
        card.append(main, detail);
        detail.hidden = !expanded.has(row);
        body.append(card);
      }
    }
  }
  sync();
  setInterval(() => {
    // 只在跨过到期边界时更新分组，留住用户正在操作的控件和滚动位置。
    const now = Date.now();
    for (const { row, active, time } of clocks) {
      if (active !== (!row.done && row.expiresAt > now)) return render();
      if (active) time.textContent = timeLeft(row.expiresAt, now);
    }
  }, 60000);
  window.addEventListener('storage', e => {
    if (e.key === key(current)) { current = null; sync(); }
  });
  return {
    sync,
    collapse() {
      expanded.clear();
      for (const panel of host.querySelectorAll('.quest-detail')) panel.hidden = true;
    },
    remind(raidId, mapId, role) {
      sync();
      const key = [current, raidId, mapId, role].join('/');
      if (!data || host.hidden || !raidId || !mapId || !role || lastRaid === key) return;
      lastRaid = key;
      const hints = operationHints(rows, data, Date.now(), mapId, role);
      if (!hints.length) return;
      hooks.notify?.(hints);
    },
    apply(incoming) {
      sync();
      const before = rows;
      const after = mergeOperations(before, incoming, Date.now());
      store(after);
      host.open = true;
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
