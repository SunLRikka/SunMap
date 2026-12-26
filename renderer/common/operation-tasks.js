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
function timeLeft(expiresAt, now) {
  const minutes = Math.ceil((expiresAt - now) / 60000);
  if (minutes <= 0) return '已到期';
  const days = Math.floor(minutes / 1440);
  return (days ? days + '天 ' : '') + Math.floor(minutes % 1440 / 60) + '时' + minutes % 60 + '分';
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

export function mountOperations(host, mode, openShots) {
  const summary = element('summary');
  const body = element('div', '', 'op-body');
  host.replaceChildren(summary, body);
  let current;
  let rows;
  function store(value) {
    localStorage.setItem(key(current), JSON.stringify(value));
    rows = value;
    render();
  }
  function sync() {
    if (current === mode()) return;
    current = mode();
    try {
      const saved = JSON.parse(localStorage.getItem(key(current)) || '[]');
      rows = saved.filter(row => row && Object.hasOwn(kinds, row.kind) && typeof row.goal === 'string' &&
        Number.isFinite(row.takenAt) && Number.isFinite(row.expiresAt));
    } catch { rows = []; }
    render();
  }
  function update(index, patch) {
    const copy = rows.slice();
    if (patch) copy[index] = { ...copy[index], ...patch };
    else copy.splice(index, 1);
    store(copy);
  }
  function render() {
    const now = Date.now();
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
        const card = element('div', '', 'op-card');
        const done = element('input');
        done.type = 'checkbox';
        done.checked = row.done;
        done.onchange = () => update(idx, { done: done.checked });
        const label = element('label');
        label.append(done, [row.trader, row.title, row.location].filter(Boolean).join(' · '));
        const goal = element('div', row.goal, 'op-goal');
        card.classList.toggle('op-muted', row.done || row.expiresAt <= now);
        const tools = element('div', '', 'op-tools');
        const time = element('span', row.done ? '已完成' : timeLeft(row.expiresAt, now));
        time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
        tools.append(time, cycle(row, kind => update(idx, { kind })), action('移除', () => update(idx)));
        card.append(label, goal, tools);
        body.append(card);
      }
    }
  }
  sync();
  setInterval(() => {
    // 刷新倒计时时保留滚动位置，避免打断正在选择周期的玩家。
    if (!rows.length || host.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    const top = body.scrollTop;
    render();
    body.scrollTop = top;
  }, 60000);
  return {
    sync,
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
