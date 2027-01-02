import * as objective from './operation-objective.js';
const { operationIcons } = globalThis.AquaOperationIcons || objective.default;

// 个人行动任务仅保存在本机当前模式。普通任务的前置推断、房间与导出都不消费这些记录。
const kinds = { daily: '日常', weekly: '周常' };
const key = mode => 'sunmap.operations.v1.' + mode;
const clean = value => String(value || '').trim();
// 只有行尾独立的计数才忽略已完成数量。型号、口径、距离和要求总数都属于任务条件。
const cleanGoal = goal => operationIcons(clean(goal)).goal.replace(/(\d+\s*\/\s*\d+)\s*\n\s*Q\s*$/, '$1')
  .replace(/^(上交在战局[^\n]+) [WM](?=\n上交在战局)/gm, '$1');
const objectiveKey = s => cleanGoal(s)
  .replace(/^(上交在战局[^\n]+) [01]\/1$/gm, '$1')
  .replace(/(^|[ \t])\d+[ \t]*\/[ \t]*(\d+)[ \t]*$/gm, '$1/$2').replace(/\s+/g, '')
  .replace(/(Scav|PMC干员)[:：]?(?=从(?:高于|低于)|命中)/gi, '$1:');

export function addOperationItems(dump, items) {
  if (!dump) return;
  // 补齐仅出现在经济快照的行动物品，避免改写支线任务自己的命名与 Wiki 路由。
  dump.operationItems = Object.fromEntries(items.map(i => [i.id, i.name]));
  catalogs.delete(dump);
}

function sameHeader(a, b) {
  return a.trader === b.trader && a.title === b.title && a.location === b.location &&
    Math.abs(a.expiresAt - b.expiresAt) < 120000;
}

export function sameOperation(a, b) {
  return sameHeader(a, b) && objectiveKey(a.originalGoal ?? a.goal) === objectiveKey(b.originalGoal ?? b.goal);
}

function counterpart(rows, item) {
  const exact = rows.find(r => sameOperation(r, item));
  if (exact) return exact;
  const candidates = rows.filter(r => sameHeader(r, item));
  return candidates.length === 1 && (candidates[0].summaryOnly || item.summaryOnly) ? candidates[0] : undefined;
}

export function operationSelected(row) {
  return !row.skip && !!(clean(row.goal) || row.summaryOnly && clean(row.trader) && clean(row.title) && clean(row.location));
}

// 重拍只用读清的计数刷新对应行。无计数的截图片段和手改前拍下的旧图不能清空进度。
function keepGoalEdits(prior, item) {
  const before = prior.goal.split(/\r?\n/).filter(Boolean);
  const after = item.goal.split(/\r?\n/).filter(Boolean);
  if (prior.summaryOnly || before.length !== after.length) return;
  const fraction = /\s+\d+\s*\/\s*\d+\s*$/;
  const times = {};
  item.goal = after.map((line, index) => {
    const edited = prior.progressAt?.[index];
    if (edited > item.takenAt || !fraction.test(line) && fraction.test(before[index])) {
      if (edited) times[index] = edited;
      return before[index];
    }
    return line;
  }).join('\n');
  if (Object.keys(times).length) {
    item.progressAt = times;
    item.originalGoal = prior.originalGoal ?? prior.goal;
  }
}

export function mergeOperations(previous, incoming, now) {
  const rows = previous.filter(row => row.expiresAt > now);
  const accepted = incoming.filter(raw => operationSelected(raw) && Object.hasOwn(kinds, raw.kind) &&
    Number.isFinite(raw.takenAt) && Number.isFinite(raw.expiresAt) && raw.expiresAt > now &&
    raw.takenAt <= now + 60000 && raw.expiresAt > raw.takenAt && raw.expiresAt - raw.takenAt <= 7 * 86400000);
  for (const raw of accepted) {
    const { takenAt, expiresAt, kind } = raw;
    const item = { kind, takenAt, expiresAt, title: clean(raw.title).slice(0, 180), location: clean(raw.location).slice(0, 25),
      trader: clean(raw.trader).slice(0, 25), goal: cleanGoal(raw.goal), done: false };
    if (raw.squadShared || operationIcons(raw.goal).squadShared) item.squadShared = true;
    if (!item.goal && raw.summaryOnly) item.summaryOnly = true;
    if (!item.goal && !item.summaryOnly) continue;
    const prior = counterpart(rows, item);
    // 同一天同商人可能发两条同名任务。整批先比对目标，避免先读到的一条抢走简卡。
    if (item.summaryOnly && rows.some(row => sameHeader(row, item) && !row.summaryOnly)) continue;
    if (!prior || (prior.summaryOnly && !item.summaryOnly &&
        accepted.some(other => clean(other.goal) && sameHeader(other, item) && !sameOperation(other, item)))) {
      rows.push(item);
    } else if (!item.summaryOnly && (prior.summaryOnly || prior.takenAt <= takenAt)) {
      // 周常最后一天也只显示时分秒。简卡补全沿用已确认的周期和本地操作。
      if (!raw.corrected) item.kind = prior.kind;
      if (prior.squadShared) item.squadShared = true;
      keepGoalEdits(prior, item);
      rows[rows.indexOf(prior)] = { ...item, done:prior.done, checked:prior.checked, paused:prior.paused };
    } else if (item.summaryOnly && prior.summaryOnly && raw.corrected) {
      rows[rows.indexOf(prior)] = { ...prior, kind };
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
function objectiveItem(goal) {
  const { id, name } = goal.item;
  const row = element('div', '', 'op-item');
  const icon = element('button', '', 'op-item-icon');
  icon.type = 'button';
  icon.dataset.itemDetail = id;
  icon.ariaLabel = '查看' + name + '详情';
  const image = element('img');
  image.alt = '';
  image.src = 'app://data/item-icons/' + id + '-icon.webp';
  image.onerror = () => { image.hidden = true; icon.prepend('□'); };
  icon.append(image);
  if (goal.fir) {
    const mark = element('b', '√', 'op-item-fir');
    mark.title = '需要在战局中找到或合成';
    icon.append(mark);
    icon.ariaLabel += '，' + mark.title;
  }
  const label = element('button', name, 'quest-item-link');
  label.type = 'button';
  label.dataset.itemCopy = name;
  row.append(icon, goal.pickup ? '搜集' : '上交', label);
  return row;
}
function progressBar(goal) {
  const bar = element('progress', '', 'op-progress');
  bar.max = goal.progress.count;
  bar.value = goal.progress.current;
  bar.ariaLabel = goal.label + ' ' + bar.value + '/' + bar.max;
  return bar;
}

function goalCompletion(goal, change, locked = false) {
  const label = element('label', '', 'quest-obj-complete-label');
  const box = element('input', '', 'quest-obj-complete');
  box.type = 'checkbox';
  box.disabled = locked || !goal.progress;
  box.checked = goal.progress?.remaining === 0;
  box.ariaLabel = goal.label + ' 已完成';
  if (!goal.progress) label.title = '先核对目标数量，再勾选完成';
  box.onchange = () => { if (!box.disabled) change(box.checked ? goal.progress.count : 0); };
  label.append(box, '已完成');
  return label;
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

// SPT 5.0.1 configs/quest.json 的 Daily、Weekly 和 Daily_Savage。
// templates/prestige.json 二转的两个 ExtraDailyQuest 分别指向 PMC 日常和周常，均限 PVE。
export function operationLimits(mode, prestige) {
  const bonus = mode === 'pve' && Number.isInteger(prestige) && prestige >= 2 ? 1 : 0;
  return { daily:3 + bonus, weekly:1 + bonus, scav:1 };
}

export function operationSlots(rows, mode, prestige, now) {
  const max = operationLimits(mode, prestige);
  const used = {daily:0, weekly:0, scav:0};
  // 已完成、暂停和被搜索隐藏的任务都占本周期名额。到期后新一轮重新计数。
  for (const row of rows) {
    if (!(row.expiresAt > now)) continue;
    if (isScavOperation(row)) {
      if (row.kind === 'daily') used.scav++;
    } else if (row.kind === 'daily' || row.kind === 'weekly') used[row.kind]++;
  }
  return { max, used };
}

const norm = value => clean(value).normalize('NFKC').replace(/[\s“”"「」]/g, '');
const isScavOperation = row => /^(?:黑商|围栏|销赃人|Fence|579dc571d53a0658a154fbec)$/i.test(norm(row.trader)) ||
  /^Scav/i.test(norm(row.location));
const catalogs = new WeakMap();
function catalog(dump) {
  if (!dump) return new Map();
  if (!catalogs.has(dump)) {
    const byName = new Map();
    for (const [id, name] of Object.entries({ ...dump.operationItems, ...dump.items })) {
      const key = norm(name);
      byName.set(key, byName.has(key) ? null : { id, name });
    }
    catalogs.set(dump, byName);
  }
  return catalogs.get(dump);
}

// 用截图上的进度作为已交数。仓库里有同名物品不代表已经交给商人。
export function operationDetails(row, dump) {
  const icons = operationIcons(row.goal);
  const squadShared = !!row.squadShared || icons.squadShared;
  const location = norm(row.location).replace(/^(?:Scav|PMC)/i, '');
  const maps = Object.entries(dump?.maps || {});
  // “工厂大门”等出口本身也含地图名。只认独立地图字段或撤离指令中的地点。
  const destination = /撤离|逃离/.test(row.goal) && !/^(上交|移交|提交|收集|搜集|拾取|消灭|击杀|淘汰)/.test(row.goal) ? norm(row.goal) : '';
  const named = !destination ? [] : maps.filter(([, m]) => {
    const name = norm(m.name);
    return name && ['的','地图','地点','撤离','逃离','从','通过','经由',':'].some(s=>destination.includes(name+s));
  });
  const map = maps.find(([, m]) => location && norm(m.name) === location)?.[0] ||
    (!location || /^任意地(?:图|点)$/.test(location) ? named.length === 1 && named[0][0] || undefined : undefined);
  const scav = isScavOperation(row);
  const trader = dump?.traders?.find(t => scav ? t.slug === 'fence' :
    [t.name,t.id,t.slug,t.nickname,dump.traderDisplay?.(t)].some(n => n && norm(n).toLowerCase() === norm(row.trader).toLowerCase()));
  const traderName = (trader && dump.traderDisplay?.(trader)) || row.trader;
  const exits = map && (destination || /撤离|逃离/.test(row.title)) ? dump.operationExits?.(map, scav ? 'scav' : 'pmc') || [] : [];
  const lines = cleanGoal(icons.goal).split(/\r?\n/).filter(Boolean);
  // 黑商的第二行是同一批战利品的撤离条件，只有第一行能改计数。保留两行原文，不合并不同类别。
  const carry = scav && row.title === '寻物并撤离' && lines.length === 2 &&
    norm(lines[1]).match(/^携带指定类别的战局内发现物品撤离:(.+)$/)?.[1];
  const singleRaid = carry && norm(lines[0].replace(/\s+\d+\s*\/\s*\d+\s*$/, '')) === '在单场战局中找到指定类别的物品:' + carry;
  const goals = (singleRaid ? lines.slice(0, 1) : lines).map(raw => {
    const match = raw.match(/(?:^|\s)(\d+)\s*\/\s*(\d+)\s*$/);
    const progress = match && +match[2] > 0 && +match[1] <= +match[2] && +match[2] <= 99999
      ? { current:+match[1], count:+match[2], remaining:+match[2] - +match[1] } : null;
    if (singleRaid) return { label:'单局收集' + carry + '类物品，带齐后幸存撤离', singleRaid:true, pickup:true, progress };
    const text = norm(progress ? raw.slice(0, match.index) : raw);
    const handover = text.match(/^(?:上交|移交|提交)(在战局中找到(?:或合成)?的)?(?:物品)?[:：]?(.+)$/);
    const pickup = text.match(/^(?:收集|搜集|拾取|在战局中找到)(?:物品)?[:：]?(.+)$/);
    const name = handover?.[2] || pickup?.[1];
    const item = name && catalog(dump).get(name.replace(/马保路香烟/g, '马宝路香烟'));
    const kill = text.replace(/(Scav|PMC干员)(?=从(?:高于|低于)|命中)/i, '$1:')
      .match(/^(?:消灭|击杀|淘汰)(?:任意|目标:?)?([^:]+)(?::(.*))?$/);
    const fir = !!handover?.[1] || text.startsWith('在战局中找到');
    const label = item ? item.name :
      kill ? '击杀 ' + kill[1] + (kill[2] ? ' · ' + kill[2].replace(/^从高于(\d+)米的距离$/, '$1 米外') : '') :
      (progress ? raw.slice(0, match.index) : raw);
    const extraction = !name && !kill && /撤离|逃离/.test(text);
    // 同一出口可分阵营，名字也会互相包含（如 3 号门和 13 号门）。只认本图、当前角色下唯一完整命中。
    const hits = extraction && !/任意撤离点/.test(text) ? exits.filter(e => [e.name, ...(e.aliases || [])].some(name => {
      const key = norm(name).toLowerCase();
      if (!key) return false;
      const at = text.toLowerCase().indexOf(key);
      return at >= 0 && (!/^\d/.test(key) || !/\d/.test(text[at - 1])) &&
        (!/\d$/.test(key) || !/\d/.test(text[at + key.length]));
    })) : [];
    const exit = hits.length === 1 ? hits[0] : null;
    const place = extraction && map && norm(dump.maps[map].name);
    const where = place ? text.replace('从地点' + place, '从地点').replace('从' + place, '从地点') : text;
    const anyExit = extraction && !exit && /任意撤离点|^(?:以幸存状态|成功|生存并)?(?:从地点)?(?:撤离点)?撤离$/.test(where);
    const specific = extraction && !anyExit && (/撤离点|通过|经由|从地点.+撤离/.test(text) || hits.length > 1);
    // 游戏省略单件上交的进度。残缺的分数不能替玩家补成一次。
    const once = (handover || anyExit || exit || specific) && !/[/／]/.test(text);
    return { label:anyExit ? '幸存撤离' : label, item, pickup:!!pickup, fir,
      progress:progress || (once ? { current:0, count:1, remaining:1 } : null),
      extraction, anyExit, exit, unresolved: specific && !exit };
  });
  return { map, exits, location: dump?.maps?.[map]?.name || location || '地点待核对', role: scav ? 'Scav' : 'PMC', trader, traderName, squadShared, goals };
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
    const { goals, traderName } = operationDetails(row, dump);
    return goals.filter(g => g.item && !g.pickup && g.progress?.remaining).map(g => ({
      itemId:g.item.id, name:traderName + ' · ' + row.title, remaining:g.progress.remaining,
      fir:g.fir, expiresAt:row.expiresAt,
    }));
  });
}

export function operationHints(rows, dump, now, mapId, role) {
  return rows.filter(r => !r.done && r.expiresAt > now).flatMap(row => {
    const d = operationDetails(row, dump);
    if (d.role.toLowerCase() !== role || (d.map ? d.map !== mapId : !/^任意地(?:点|图)$/.test(d.location))) return [];
    return d.goals.filter(g => g.progress?.remaining !== 0).map(g =>
      d.traderName + ' · ' + g.label + (g.progress ? ' · 还差 ' + g.progress.remaining : ''));
  });
}

function selectField(label, pairs, value) {
  const field = element('select');
  field.ariaLabel = label;
  for (const [key, name] of pairs) field.add(new Option(name, key));
  field.value = value;
  return field;
}

function exitTarget(exit) {
  const p = exit?.position;
  return Number.isFinite(p?.x) && Number.isFinite(p?.z) ? { ...p, label:exit.name } : null;
}

function exitGoal(name) {
  return name ? '以幸存状态从地点“' + name + '”撤离点撤离' : '以幸存状态撤离';
}

function exitPicker(row, d, goal, index, change) {
  const select = selectField('指定撤离点', [...(goal.unresolved ? [['', '核对撤离点']] : []), ['any', '任意撤离点'],
    ...d.exits.map(e => [e.id, e.name])], goal.exit?.id || (goal.unresolved ? '' : 'any'));
  select.onchange = () => {
    if (!select.value) { select.value = goal.exit?.id || ''; return; }
    const lines = row.goal.split(/\r?\n/).filter(Boolean);
    const name = d.exits.find(e => e.id === select.value)?.name;
    lines[index] = exitGoal(name) + (goal.progress ? ' ' + goal.progress.current + '/' + goal.progress.count : '');
    change(lines.join('\n'));
  };
  return select;
}

// 普通任务和剧情共用同一个核对入口。只向尚未打开的行动任务批次追加截图。
export function queueOperationReview(jobs, packet) {
  const { mode, prestigeEpoch, image, operations } = packet;
  if (!operations?.length) return false;
  let job = jobs.get('task');
  const result = job?.result || { ok:true, mode:'character', gameMode:mode, matched:[], images:0,
    operations:[], operationSources:[], operationBatch:true };
  if (job && (job.phase !== 'ready' || !result.operationBatch || job.mode !== mode ||
      job.prestigeEpoch !== prestigeEpoch || result.images >= 16)) return false;
  const number = ++result.images;
  const imageIndex = result.operationSources.length;
  for (const [i,row] of operations.entries()) {
    result.operationSources.push({ number, operationIndex:result.operations.length,
      ...(i ? { imageIndex } : { image, preview:true }) });
    result.operations.push(row);
  }
  if (!job) {
    if (!jobs.start('task', mode, () => result)) return false;
    jobs.get('task').prestigeEpoch = prestigeEpoch;
  }
  return true;
}

export function operationReview(host, result, changes, changed, hooks = {}) {
  const rows = result.operations || [];
  const sources = result.operationSources || [];
  function sourceButton(source, detail) {
    const image = sources[source.imageIndex] || source;
    const label = '#' + source.number;
    const button = action(label, () => hooks.showCapture?.(image.image,
      label + (image.preview ? ' · 缩略图' : '') + ' · ' + detail, button));
    button.className = 'chip op-source';
    button.title = '查看第 ' + source.number + ' 张截图';
    button.disabled = !image.image;
    return button;
  }
  function warning(source, reason) {
    const note = element('div', '', 'warn');
    note.append(sourceButton(source, reason), element('span', reason));
    host.append(note);
  }
  if (!changes) for (const source of sources) if (source.reason) warning(source, source.reason);
  if (!sources.length && result.operationDisabled) host.append(element('div',
    '已跳过 ' + result.operationDisabled + ' 张行动任务截图。请在设置 → 任务与剧情开启「显示并识别行动任务」后重新导入。', 'warn'));
  if (!rows.length && !result.operationSkipped && !result.operationIncomplete) return;
  if (changes) {
    host.append(element('div', '行动任务已核对，可在任务栏的「行动任务」中查看。', 'ok'));
    return;
  }
  result.operations = mergeOperations([], rows, Date.now());
  const skipped = result.operationSkipped || 0;
  const incomplete = result.operationIncomplete || 0;
  if (!sources.length && skipped) host.append(element('div', '未确认接取 · ' + skipped + ' 张', 'warn'));
  if (!sources.length && incomplete) host.append(element('div', incomplete + ' 张行动任务缺少可核对的信息', 'warn'));
  if (!sources.length && result.operations.length < rows.length) host.append(element('div', '重复或已过期的截图已略过。', 'warn'));
  const byRow = new Map();
  for (const source of sources) {
    const raw = rows[source.operationIndex];
    if (!raw) continue;
    const row = counterpart(result.operations, raw);
    if (!row) warning(source, raw.expiresAt <= Date.now() ? '任务已到期' : raw.summaryOnly ? '请展开同名任务核对目标' : '截图时间与倒计时不一致');
    else {
      if (!byRow.has(row)) byRow.set(row, []);
      byRow.get(row).push(source);
    }
  }
  if (!result.operations.length) return;
  const list = element('details', '', 'scan-operations');
  const title = element('summary');
  list.append(title);
  host.append(list);
  const unchanged = [];
  function selection() {
    title.textContent = '行动任务 · 已选 ' + result.operations.filter(operationSelected).length + '/' + result.operations.length;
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
      for (const source of byRow.get(row) || []) head.append(sourceButton(source, d.traderName + ' · ' + row.title));
      if (d.trader?.slug && hooks.portrait) head.append(hooks.portrait(d.trader));
      head.append(element('strong', row.title), element('span', kinds[row.kind], 'qbadge'),
        element('span', d.traderName, 'qbadge trader'), element('span', d.role, 'qbadge'),
        element('span', d.location, 'qbadge'));
      if (d.squadShared) head.append(element('span', '👥 小队共享', 'quest-squad-badge'));
      const time = element('span', '剩 ' + timeLeft(row.expiresAt, Date.now()), 'op-time');
      time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
      head.append(time);
      if (d.goals.some(g => g.extraction) && hooks.dump?.maps) {
        const select = selectField('撤离地图', [['','核对地图'], ...Object.entries(hooks.dump.maps).map(([id,m])=>[id,m.name])], d.map || '');
        select.onchange = () => {
          if (!select.value) { select.value = d.map || ''; return; }
          row.location = (d.role === 'Scav' ? 'Scav ' : '') + hooks.dump.maps[select.value].name;
          fields.querySelector('[aria-label="地点"]').value = row.location;
          paint(); changed();
        };
        head.append(select);
      }
      preview.replaceChildren();
      for (const [index, goal] of d.goals.entries()) {
        const line = element('div', '', 'scan-op-goal');
        line.append(goal.item ? objectiveItem(goal) : element('span', goal.label));
        if (goal.extraction && !goal.anyExit) {
          if (goal.unresolved) line.append(element('span', '请核对地图和撤离点', 'warn'));
          if (d.exits.length) line.append(exitPicker(row, d, goal, index, value => {
            row.goal = value;
            fields.querySelector('textarea').value = value;
            paint(); changed();
          }));
        }
        if (goal.progress) {
          const { current, count } = goal.progress;
          line.append(progressBar(goal), element('b', current + '/' + count));
        }
        line.append(goalCompletion(goal, value => {
          const patch = operationProgressPatch(row, index, value, goal.progress.count);
          if (!patch) return;
          row.goal = fields.querySelector('textarea').value = patch.goal;
          paint(); changed();
        }));
        preview.append(line);
      }
      if (!d.goals.length) preview.append(element('span', row.summaryOnly ?
        '先保存倒计时，展开任务再截图可补全目标' : '请补充任务目标', row.summaryOnly ? 'muted' : 'warn'));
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
    if (hooks.unchanged?.(row)) {
      box.dataset.change = 'same';
      unchanged.push(box);
    } else list.append(box);
  }
  if (unchanged.length) hooks.groupScanRows(list, unchanged);
}

export function canApplyTasks(result) {
  return !!(result?.matched?.some(m => !m.skip && (result.mode !== 'trader' || !!m.status)) || result?.operations?.some(operationSelected));
}

// 截图没有游戏任务 ID。筛选隐藏、手动完成的同商人任务也会造成歧义，不能因此自动勾中另一行。
export function operationLogMatches(rows, dump, events, claimed, now) {
  const matches = new Map();
  for (const event of events) {
    if (!event.id || claimed.has(event.id) || !(event.at <= now && event.at > now - 7 * 86400000)) continue;
    // 旧版凭据按模板保存，只排除已核对过的那一次，不屏蔽后来复用相同模板的任务。
    if (claimed.get(event.id.split('.')[0]) === event.at) continue;
    const issuer = dump?.traders?.find(t => t.id === event.traderId);
    const trader = issuer?.slug === 'fence' ? '黑商' : issuer?.name;
    if (!trader) continue;
    const choices = rows.filter(r => (r.trader === trader || r.trader === issuer?.name) && r.takenAt < event.at && r.expiresAt > now &&
      (!Number.isFinite(event.startedAt) || event.startedAt <= r.takenAt));
    for (const row of choices) {
      if (row.done) continue;
      if (!matches.has(row)) matches.set(row, []);
      matches.get(row).push({ ...event, count: choices.length });
    }
  }
  return matches;
}

const operationGroups = [['kind','按周期'],['trader','按商人'],['map','按地图'],['none','不分组']];
export function groupOperations(visible, by) {
  const groups = new Map();
  for (const entry of visible) {
    const { row, d } = entry;
    const key = by === 'trader' ? d.traderName : by === 'map' ? d.location : by === 'none' ? '' : row.kind;
    if (!groups.has(key)) groups.set(key, {key, label:by === 'kind' ? kinds[key] + '任务' : key, entries:[]});
    groups.get(key).entries.push(entry);
  }
  const result = [...groups.values()];
  for (const group of result) group.entries.sort((a,b) => a.row.expiresAt - b.row.expiresAt);
  return result.sort((a,b) => by === 'kind' ? (a.key === 'daily' ? -1 : 1) :
    a.entries[0].row.expiresAt - b.entries[0].row.expiresAt);
}

// SPT 常规池的寻物上交、歼灭和探索。保留其他目标的自由录入，条件按截图原文保存。
function operationForm(dump, save) {
  const form = element('form', '', 'op-form');
  function field(label, input, host = form) {
    const wrap = element('label', label);
    input.ariaLabel = label;
    wrap.append(input);
    host.append(wrap);
    return input;
  }
  const type = field('任务类型', selectField('', ['寻物上交','歼灭','撤离地点','搜集','其他'].map(t => [t,t]), '寻物上交'));
  const period = field('周期', cycle({ kind:'daily' }, () => { hours.value = period.value === 'weekly' ? 168 : 24; refresh(); }));
  const trader = field('商人', selectField('', dump.traders.map(t => [t.slug === 'fence' ? '黑商' : t.name, (dump.traderDisplay?.(t) || t.name) + (t.slug === 'fence' ? ' · Scav' : '')]), dump.traders.find(t=>t.slug==='prapor')?.name || dump.traders[0]?.name));
  const location = field('地图', selectField('', [['','任意地点'], ...Object.entries(dump.maps).map(([id,m]) => [id,m.name])], ''));
  const exit = field('撤离点', element('select'));
  const goals = element('div', '', 'op-goal-fields');
  const list = element('datalist');
  list.id = 'operation-item-options';
  const addGoal = action('添加目标', () => { appendGoal(); refresh(); });
  form.append(goals, list, addGoal);
  function number(label, min, value, host) {
    const input = field(label, element('input'), host);
    input.type = 'number'; input.required = true; input.min = min; input.max = 99999; input.value = value;
    return input;
  }
  const fields = new Set();
  function appendGoal() {
    const box = element('div', '', 'op-goal-field');
    const target = field('物品 / 目标', element('input'), box);
    target.oninput = () => {
      const q = norm(target.value).toLowerCase();
      list.replaceChildren();
      if (!q || !['寻物上交','搜集'].includes(type.value)) return;
      for (const [name,item] of catalog(dump)) {
        if (item && name.toLowerCase().includes(q)) list.append(new Option(item.name,item.name));
        if (list.children.length === 24) break;
      }
    };
    const fir = field('战局中找到或合成', element('input'), box);
    fir.type = 'checkbox'; fir.checked = true;
    const condition = field('击杀条件', element('input'), box);
    condition.placeholder = '部位、距离、武器等';
    const current = number('已完成', 0, 0, box), count = number('目标数量', 1, 1, box);
    const remove = action('移除目标', () => { fields.delete(entry); box.remove(); refresh(); });
    const entry = {box,target,fir,condition,current,count,remove};
    fields.add(entry);
    box.append(remove);
    goals.append(box);
  }
  appendGoal();
  const hours = number('剩余小时', 0, 24), minutes = number('剩余分钟', 0, 0);
  minutes.max = 59;
  const message = element('span', '', 'warn');
  const submit = element('button','保存行动任务','chip'); submit.type = 'submit';
  form.append(message, submit);
  function refresh() {
    const extract = type.value === '撤离地点';
    hours.max = period.value === 'weekly' ? 168 : 24;
    addGoal.hidden = extract;
    for (const g of fields) {
      // 切换任务类型时保留填写过的多项目标，撤离只应用本图的第一组计数。
      const inactive = extract && g.box !== goals.firstElementChild;
      g.box.hidden = g.current.disabled = g.count.disabled = inactive;
      g.remove.hidden = extract || fields.size === 1;
      g.target.parentElement.hidden = g.target.disabled = extract;
      g.target.required = !extract;
      g.target.placeholder = type.value === '歼灭' ? '例如 Scav 或 PMC' : '填写完整名称或目标';
      if (['寻物上交','搜集'].includes(type.value)) g.target.setAttribute('list', list.id);
      else g.target.removeAttribute('list');
      g.fir.parentElement.hidden = type.value !== '寻物上交';
      g.condition.parentElement.hidden = type.value !== '歼灭';
    }
    exit.parentElement.hidden = !extract;
    location.required = extract;
    const exits = dump.operationExits?.(location.value, /^(黑商|Fence)$/i.test(trader.value) ? 'scav' : 'pmc') || [];
    const selected = exit.value;
    exit.replaceChildren(new Option('任意撤离点',''), ...exits.map(e => new Option(e.name,e.name)));
    if (exits.some(e=>e.name===selected)) exit.value = selected;
  }
  type.onchange = trader.onchange = location.onchange = refresh;
  refresh();
  form.onsubmit = event => {
    event.preventDefault();
    const mins = hours.valueAsNumber * 60 + minutes.valueAsNumber;
    if (!mins || mins > Number(hours.max)*60) return message.textContent = '请核对剩余时间';
    const objectives = [];
    for (const {box,target,fir,condition,current,count} of fields) {
      if (box.hidden) continue;
      if (current.valueAsNumber > count.valueAsNumber) return message.textContent = '已完成数量超过目标';
      const name = target.value.trim();
      if (!target.disabled && !name) return message.textContent = '请填写目标';
      const objective = type.value === '寻物上交' ? '上交' + (fir.checked ? '在战局中找到或合成的' : '') + '物品：' + name :
        type.value === '歼灭' ? '消灭' + name + (condition.value.trim() ? ':' + condition.value.trim() : '') :
        type.value === '撤离地点' ? exitGoal(exit.value) : type.value === '搜集' ? '搜集物品：' + name : name;
      objectives.push(objective + ' ' + current.value + '/' + count.value);
    }
    const takenAt = Date.now();
    save({ title:type.value, kind:period.value, trader:trader.value, location:dump.maps[location.value]?.name || '任意地点',
      goal:objectives.join('\n'), takenAt, expiresAt:takenAt + mins*60000 });
  };
  return form;
}

export function mountOperations(host, mode, openShots, hooks = {}) {
  const body = host;
  const collapsed = new Set();
  let groupBy = localStorage.getItem('sunmap.operations.groupBy');
  if (!operationGroups.some(([key]) => key === groupBy)) groupBy = 'kind';
  let folded = false, draft = null;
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
      const next = counterpart(live, old);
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
      draft = null;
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
    const normalized = loaded.map(r => ({ ...r, goal: cleanGoal(r.goal),
      ...(operationIcons(r.goal).squadShared ? { squadShared:true } : {}) }));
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
  const eligible = row => !row.summaryOnly && !row.done && row.checked !== false && row.expiresAt > Date.now();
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
      const text = ['行动任务', kinds[row.kind] + '任务', row.title, row.trader, d.traderName, d.trader?.nickname, d.role,
        d.location, row.goal, d.squadShared ? '小队共享' : '', ...d.goals.map(g => g.label)].join(' ');
      if (!norm(text).toLowerCase().includes(q)) return false;
      if (ui.searchAll) return true;
    }
    // 行动任务只在本机保存，不能作为队友已接或共同已接的证据。
    if (ui.peerCheckedOnly) return false;
    if (ui.inactiveOnly) return !row.done && row.checked !== false && inactive(row);
    if (ui.squadOnly && !d.squadShared || ui.requirementTier) return false;
    if (ui.showDone || ui.showFailed || ui.showIgnored) {
      if (!ui.showDone || !row.done) return false;
    } else if (row.done || ((ui.checkedOnly || ui.eitherCheckedOnly) && row.checked === false)) return false;
    if (ui.trader && ui.trader !== d.trader?.id) return false;
    if (ui.locationOnly && !d.map) return false;
    if (ui.mapOnly && ui.mapId && d.map !== ui.mapId && !/^任意地(?:点|图)$/.test(d.location)) return false;
    return true;
  }

  function canEditGoal(row, idx) {
    return !row.done && current === mode() && rows[idx] === row && row.expiresAt > Date.now();
  }

  function saveGoal(row, idx, index, value, count) {
    if (!canEditGoal(row, idx)) return false;
    if (localStorage.getItem(key(current)) !== JSON.stringify(rows)) { sync(true); return false; }
    const patch = operationProgressPatch(row, index, value, count);
    if (!patch) return false;
    update(idx, { ...patch, progressAt: { ...row.progressAt, [index]:Date.now() } });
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
      if (n !== p?.current || total !== p?.count) saveGoal(row, idx, index, n, total);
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
    group.append(goalCompletion(goal, value => saveGoal(row, idx, index, value, p.count), !!row.done), controls);
    if (p) group.append(progressBar(goal));
    group.append(status);
    return group;
  }

  function detailFor(row, d = operationDetails(row, data), now = Date.now()) {
    const idx = rows.indexOf(row);
    if (idx < 0 || row.expiresAt <= now) return null;
    const detail = element('div', '', 'quest-detail op-detail');
    const list = element('div', '', 'quest-obj-list');
    const items = [];
    for (const [index, goal] of d.goals.entries()) {
      if (hooks.inventory && goal.item && !goal.pickup && goal.progress && items.length < 32) {
        const { id, name } = goal.item;
        const { count, current, remaining } = goal.progress;
        items.push({ key:String(index), objectiveId:String(index), itemId:id, name, firOnly:goal.fir,
          icon:id + '-icon.webp', questCount:count, submittedCount:current, submitted:remaining === 0 });
        continue;
      }
      const line = element('div', '', 'quest-obj');
      const content = element('div', '', 'quest-obj-content');
      const label = element('div', '', 'quest-obj-text');
      if (goal.item) label.append(objectiveItem(goal));
      else label.textContent = goal.label;
      if (goal.extraction && !goal.anyExit) {
        const point = exitTarget(goal.exit);
        if (point) {
          const go = action('定位 · ' + goal.exit.name, () => hooks.goto?.(d.map, point));
          go.className = 'quest-obj-go';
          label.append(go);
        } else if (goal.unresolved) label.append(element('span', ' 请核对撤离点', 'warn'));
        if (d.exits.length && !row.done) label.append(exitPicker(row, d, goal, index, value => {
          if (rows[idx] === row) update(idx, { goal:value, originalGoal:row.originalGoal ?? row.goal });
        }));
      }
      content.append(label, progressControls(row, idx, goal, index));
      line.append(content);
      list.append(line);
    }
    const source = element('details', '', 'op-source');
    source.append(element('summary', '原始目标'), element('div', row.originalGoal ?? row.goal, 'op-goal'));
    const tools = element('div', '', 'op-tools');
    const edit = patch => { if (rows[idx] === row) update(idx, patch); };
    tools.append(cycle(row, kind => edit({ kind })), action('移除', () => edit()));
    if (list.children.length) detail.append(list);
    if (items.length) {
      const id = JSON.stringify([current, row.trader, row.title, row.expiresAt, objectiveKey(row.originalGoal ?? row.goal)]);
      detail.append(hooks.inventory(id, {
        mode:current, items, editable:() => canEditGoal(row, idx),
        setSubmitted(objectiveId, value) {
          const index = Number(objectiveId);
          const count = d.goals[index].progress.count;
          return saveGoal(row, idx, index, value === true ? count : value === false ? 0 : value, count);
        },
        setTarget(objectiveId, count) {
          const index = Number(objectiveId);
          return saveGoal(row, idx, index, d.goals[index].progress.current, count);
        },
      }));
    }
    detail.append(source, tools);
    return detail;
  }

  function logControls(parent, row, idx, choices, now) {
    const badges = element('details', '', 'op-log-review');
    badges.append(element('summary', '有 ' + choices.length + ' 条完成通知待确认'),
      element('p', row.trader + '有任务已完成，游戏日志没有注明任务名称。若完成的是「' + row.title +
        '」，请按时间确认，本地将此任务标为完成。无法确定可忽略。'));
    parent.append(badges);
    const time = at => new Date(at).toLocaleTimeString('zh-CN', { hour12:false, hour:'2-digit', minute:'2-digit', second:'2-digit',
      ...(new Date(at).toDateString() !== new Date(now).toDateString() && {month:'numeric',day:'numeric'}) });
    let chosen = choices.length === 1 ? choices[0] : null;
    const confirm = action('标记本任务完成', () => {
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
      const extra = chosen.count > 1 ? ' · 可能对应 ' + chosen.count + ' 项任务' : '';
      badges.append(element('span', '完成时间 ' + time(chosen.at) + extra, 'op-log-time'));
    } else {
      const select = element('select', '', 'op-log-pick');
      select.ariaLabel = '选择本任务的完成时间';
      select.add(new Option('选择完成时间', ''));
      for (const event of choices) select.add(new Option(time(event.at), event.id));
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
    if (row.summaryOnly) {
      main.classList.add('op-summary');
      const title = element('span', d.traderName, 'quest-row-name');
      if (d.trader?.slug && hooks.portrait) title.prepend(hooks.portrait(d.trader));
      const time = element('span', row.done ? '已完成' : timeLeft(row.expiresAt, now), 'op-time');
      time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
      clocks.push({ time, row, active:!row.done });
      main.append(title, cycle(row, kind => update(idx, { kind })), element('span', row.title, 'qbadge'), time,
        action('补截图', openShots), action('移除', () => update(idx)));
      card.append(main);
      return card;
    }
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
    badges.append(element('span', d.traderName, 'qbadge trader'), element('span', d.role, 'qbadge'));
    if (d.squadShared) badges.append(element('span', '👥 小队共享', 'quest-squad-badge'));
    if (d.map) {
      const exit = d.goals.find(g => g.exit)?.exit;
      const go = action(d.location + (exit ? ' · ' + exit.name : ''), () => hooks.goto?.(d.map, exitTarget(exit)));
      go.className = 'quest-obj-go';
      badges.append(go);
    } else badges.append(element('span', d.location, 'qbadge'));
    const time = element('span', row.done ? '已完成' : timeLeft(row.expiresAt, now), 'op-time');
    time.title = '预计到期 ' + new Date(row.expiresAt).toLocaleString();
    clocks.push({ time, row, active: !row.done });
    badges.append(time);
    const detail = detailFor(row, d, now);
    const sub = d.goals.length > 1 ? d.goals.length + ' 项目标' :
      d.goals.map(g => (g.exit ? '从指定撤离点撤离' : g.label) + (g.progress ? ' ' + g.progress.current + '/' + g.progress.count : '')).join('');
    const summary = element('div', sub, d.goals[0]?.singleRaid ? 'quest-row-sub op-single-raid' : 'quest-row-sub');
    if (d.goals.some(goal => goal.item)) {
      summary.textContent = '';
      summary.classList.toggle('op-row-items', true);
      for (const goal of d.goals) {
        const line = goal.item ? objectiveItem(goal) : element('div', goal.label);
        if (goal.progress) line.append(progressBar(goal), element('b', goal.progress.current + '/' + goal.progress.count));
        summary.append(line);
      }
    }
    text.append(title, summary, badges);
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
    const hit = element('label', '', 'quest-check-hit');
    hit.append(box);
    main.append(hit, text, element('span', '', 'quest-row-color'));
    const participation = raidControls(row, idx);
    if (participation) main.append(participation);
    main.append(actions);
    card.append(main, detail);
    if (choices) logControls(card, row, idx, choices, now);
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
    const groups = groupOperations(visible, groupBy);
    const single = groups.length === 1 && groups[0].label;
    const add = action('截图添加', openShots);
    add.className = 'chip op-add';
    const collapse = action('', () => { folded = !folded; displayGroup(); });
    collapse.className = 'op-collapse';
    function displayGroup() {
      host.classList.toggle('collapsed', folded);
      collapse.setAttribute('aria-expanded', String(!folded));
      collapse.textContent = (folded ? '▶ ' : '▼ ') + '行动任务' + (single ? ' · ' + single : '') + '（' + visible.length + '）';
    }
    displayGroup();
    const manual = action(draft ? '取消添加' : '手动添加', () => {
      folded = false; displayGroup();
      if (draft) {
        draft.remove();
        draft = null;
        manual.textContent = '手动添加';
        return;
      }
      const profile = current;
      draft = operationForm(data, row => {
        if (mode() !== profile || current !== profile) return sync();
        draft = null;
        collapsed.clear();
        store(mergeOperations(rows, [row], Date.now()));
        hooks.saved?.(row);
      });
      manual.textContent = '取消添加';
      header.after(draft);
    });
    manual.disabled = !data;
    header.append(collapse, manual, add);
    body.replaceChildren(header);
    const prestige = hooks.prestige?.(current);
    const { used, max } = operationSlots(rows, current, prestige, now);
    const controls = element('div', '', 'op-group-tools');
    const groupPicker = selectField('行动任务分组', operationGroups, groupBy);
    groupPicker.className = 'op-group-by';
    groupPicker.onchange = () => {
      groupBy = groupPicker.value;
      localStorage.setItem('sunmap.operations.groupBy', groupBy);
      render();
    };
    const quota = element('details', '', 'op-quota');
    const limits = element('div', '', 'op-limits');
    limits.title = '本周期已录入 / 上限。已完成的任务仍占用本期名额，超出上限也可以继续录入。';
    for (const [id, label] of [['daily','PMC 日常'], ['weekly','PMC 周常'], ['scav','黑商 Scav 日常']]) {
      const cell = element('span', label + ' ');
      cell.append(element('b', used[id] + '/' + max[id], used[id] > max[id] ? 'warn' : ''));
      limits.append(cell);
    }
    if (current === 'pve') {
      limits.append(element('small', max.daily > 3 ? '已含 ' + prestige + ' 转奖励' : '2 转后 PMC 日常、周常各增加 1 个'));
    }
    quota.append(element('summary', '本期名额'), element('small', '已录入 / 上限，含已完成任务'), limits);
    controls.append(groupPicker, quota);
    body.append(controls);
    if (draft) body.append(draft);
    if (!rows.some(row => row.expiresAt > now)) body.append(element('div', '在角色页截一张行动任务列表可录入倒计时，展开任务再截图可补全目标。', 'op-hint'));
    for (const {key, label, entries:group} of groups) {
      const kind = groupBy + ':' + key;
      const section = element('section', '', 'op-group quest-trader-group');
      section.dataset.kind = key;
      const list = element('div', '', 'quest-rows');
      const caret = element('span', '', 'legend-caret');
      const head = action('', () => {
        if (!collapsed.delete(kind)) collapsed.add(kind);
        display();
      });
      head.className = 'quest-trader-head';
      head.append(caret, element('span', label, 'quest-trader-name'), element('span', String(group.length), 'quest-trader-count'));
      function display() {
        const open = !collapsed.has(kind);
        section.classList.toggle('collapsed', !open);
        head.setAttribute('aria-expanded', String(open));
        caret.textContent = open ? '▼' : '▶';
      }
      if (groups.length > 1) { display(); section.append(head); }
      for (const entry of group) list.append(renderRow(entry, now, candidates.get(entry.row)));
      section.append(list);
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
    unchanged(row) {
      if (current !== mode()) return false;
      const prior = counterpart(rows, row);
      return !!prior && (row.summaryOnly || (cleanGoal(prior.goal) === cleanGoal(row.goal) &&
        (!row.squadShared || prior.squadShared)));
    },
    syncLog() { if (logSignature !== JSON.stringify(logs())) sync(true); },
    host, detailFor,
    refresh: render,
    activeLocations() {
      if (!data || current !== mode()) return [];
      return rows.filter(row => eligible(row) && !inactive(row)).map(row => ({ row, detail:operationDetails(row, data) }));
    },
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
      folded = false;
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
        const prior = counterpart(change.before, row);
        return prior && counterpart(change.after, prior) === applied ? [prior] : [];
      });
      store(restored);
    },
  };
}
