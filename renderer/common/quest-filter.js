import { traderDisplayName, traderOrderIndex, btrTraderId, traderById } from './trader-order.js';
import * as implicitModule from './implicit-carry.js';
const { implicitCarryIds } = globalThis.AquaImplicitCarry || implicitModule.default;

/**
 * 任务侧边栏的纯逻辑：搜索 / 筛选 / 分组（按商人）。
 *
 * 单独放一个模块是为了能直接单测（不碰 DOM），map.js 只负责画。
 * 数据来自 data/quests-dump.json（tools/fetch-quests.js 生成）。
 *
 * 历史：早先商人下面还按前置链深度分「起始 / 前期 / 中期 / 后期 / 终局」五档小节，
 * 用户明确说不需要这种分类（多一层折叠、还老点错），已整体移除。
 * 前置链深度仍然保留在任务行上的「链N」角标里，需要时一眼能看到。
 */

/** 目标类型 -> 中文 */
export const TYPE_LABELS = {
  visit: '到达',
  shoot: '击杀',
  giveItem: '上交物品',
  giveQuestItem: '上交任务物品',
  findItem: '拾取物品',
  findQuestItem: '拾取任务物品',
  plantItem: '放置物品',
  plantQuestItem: '放置任务物品',
  mark: '标记',
  extract: '撤离',
  buildWeapon: '组装武器',
  useItem: '使用物品',
  experience: '经验',
  skill: '技能',
  traderLevel: '商人等级',
  traderStanding: '商人好感',
  taskStatus: '任务状态',
  globalVariable: '全局变量',
  sellItem: '出售物品',
  dialogue: '对话',
};

export function typeLabel(type) {
  return TYPE_LABELS[type] || type || '目标';
}

/** 目标类型 -> 大类（用于筛选；击杀类的区域是刷怪区，默认不画） */
export function typeGroup(type) {
  switch (type) {
    case 'visit':
    case 'mark':
    case 'plantItem':
    case 'plantQuestItem':
    case 'extract':
      return 'place';
    case 'findItem':
    case 'findQuestItem':
    case 'giveItem':
    case 'giveQuestItem':
    case 'useItem':
    case 'sellItem':
      return 'item';
    case 'shoot':
      return 'kill';
    default:
      return 'other';
  }
}

/** 单个目标在当前地图上是否有可画的东西 */
function objectiveHasLocation(o, mapId) {
  const onMap = (m) => !mapId || m === mapId;
  const zones = (o.zones || []).filter((z) => onMap(z.map));
  const spots = (o.spots || []).filter((s) => onMap(s.map));
  return { zones, spots };
}

/**
 * 汇总一个任务在当前地图上的可画内容。
 * 注意：zones/spots 都带 map 字段，一张图可能有多份（ground-zero 的 PVE/PVP 变体等）。
 * opts.hiddenObjectives：被用户"取消勾选"的目标 id 集合（这些目标的地点不画到图上）。
 */
// Group by the exact participants of each objective. Per-peer legend toggles can
// then use the same visibility rule as a whole task, including overlapping plans.
export function participationState(task, completed, hidden, paused, showOptional = false) {
  const ids = (task.objectives || []).filter(o => showOptional || !optionalObjective(o))
    .map(o => o.id).filter(id => id && !completed?.has(id));
  const included = ids.filter(id => !hidden.has(id) && !paused?.has(id)).length;
  return { ids, checked: included > 0 && included === ids.length, indeterminate: included > 0 && included < ids.length };
}

export const optionalObjective = o => o?.optional === true || /[（(]可选项[）)]/.test(o?.text);

export function skipRaidObjectives(checked, tasksById, completed, hidden, paused, showOptional = false) {
  for (const id of checked) {
    const task = tasksById.get(id);
    if (!task) continue;
    for (const oid of participationState(task, completed, hidden, paused, showOptional).ids) if (!paused?.has(oid)) hidden.add(oid);
  }
}

// 两种暂停互斥。只恢复本局时不能顺手清掉跨局暂停，单独恢复一项也不动同任务的其他目标。
export function setParticipation(hidden, paused, ids, action) {
  let changed = false;
  for (const id of ids) {
    if (action === 'resume') {
      hidden.delete(id);
      changed = paused.delete(id) || changed;
    } else if (action === 'pause') {
      hidden.delete(id);
      if (!paused.has(id)) { paused.add(id); changed = true; }
    } else if (action === 'skip' && !paused.has(id)) hidden.add(id);
  }
  return changed;
}

export function requiredMaps(task) {
  const optional = new Set(), required = new Set();
  for (const o of task.objectives || []) {
    const maps = optionalObjective(o) ? optional : required;
    for (const id of o.maps || []) maps.add(id);
    for (const point of [...o.zones || [], ...o.spots || []]) if (point.map) maps.add(point.map);
  }
  return [...new Set([...(task.maps || []).filter(id => !optional.has(id)), ...required])];
}

export function questLocationGroups(task, mapId, owners, hiddenByOwner, showKill, showOptional = false) {
  const groups = new Map();
  for (const objective of task.objectives || []) {
    const active = [...owners].filter(id => !hiddenByOwner.get(id)?.has(objective.id));
    if (!active.length) continue;
    const key = JSON.stringify(active);
    if (!groups.has(key)) groups.set(key, { owners: new Set(active), objectives: [] });
    groups.get(key).objectives.push(objective);
  }
  return [...groups.values()].map(({ owners, objectives }) => ({ owners,
    ...taskLocation({ objectives }, mapId, { showKill, showOptional }) })).filter(g => g.zones.length || g.spots.length);
}

export function questPanelWidth(value, viewport) {
  const max = Math.min(720, Math.floor(viewport * .65));
  return Math.min(Math.max(260, max), Math.max(260, Math.round(Number(value) || 310)));
}

export function taskLocation(task, mapId, opts = {}) {
  const showKill = Boolean(opts.showKill);
  const hidden = opts.hiddenObjectives instanceof Set ? opts.hiddenObjectives : null;
  const zones = [];
  const spots = [];
  const texts = [];
  let totalObjectives = 0;
  for (const o of task.objectives || []) {
    if (optionalObjective(o) && !opts.showOptional) continue;
    totalObjectives++;
    if (hidden && o && o.id && hidden.has(o.id)) continue; // 被用户隐藏的目标：不画地点
    const group = typeGroup(o.type);
    const hit = objectiveHasLocation(o, mapId);
    if (group === 'kill' && !showKill) {
      // 击杀区默认不画，但目标本身仍要在列表里显示
      continue;
    }
    const mark = p => optionalObjective(o) ? { ...p, optional: true } : p;
    zones.push(...hit.zones.map(mark));
    spots.push(...hit.spots.map(mark));
    for (const z of hit.zones) texts.push({ type: o.type, text: o.text });
    for (const s of hit.spots) texts.push({ type: o.type, text: o.text });
  }
  return { zones, spots, totalObjectives, locatedTexts: texts };
}

/** 任务是否有"可画的地点"（受 showKill 影响） */
export function taskHasLocation(task, mapId, opts = {}) {
  const loc = taskLocation(task, mapId, opts);
  return loc.zones.length > 0 || loc.spots.length > 0;
}

/**
 * 要"带进图"的目标类型：放置类（要塞进某处）、使用类，以及**带物品的标记类**。
 *
 * `mark` 是 2026-11 才需要放进来：新任务「恶意环伺」的两个 mark 目标要拿信号干扰器去
 * 标记信号源，上游把物品挂在 objectives[].items 上，但这里没认这个类型，于是
 * 「本图要带」里什么都没有（用户 2026-11-21 报的）。现存的 73 个 mark 目标里
 * 一个都没带 items，所以加进来不会误伤老数据。
 */
const BRING_TYPES = new Set(['plantItem', 'plantQuestItem', 'useItem', 'mark']);

/**
 * 「进图要带」清单：把任务目标里那些**必须带进战局**的东西挑出来。
 *
 * - 钥匙：目标上的 `requiredKeys`（一个数组 = 一组"任意一把即可"的替代钥匙）
 * - 物品：放置类 / 使用类目标上的 `item` 或 `itemIds`（任务物品），**数量累加**
 *   （4 个"安装第 N 个 WI-FI 摄像头"的目标 = 摄像头 ×4，不能按名字去重压成 1 个）
 * - 文案里隐含的：标记工具 MS2000（`mark` 目标 item 全是 null）、放置类目标提到的摄像头
 *   —— 规则见 `IMPLICIT_*` 的注释，和「本图要带」用的是同一套。
 * 注意 `findItem/findQuestItem` 是"进图去捡"，`giveItem/giveQuestItem` 是在任务界面交，
 * 都不算"要带进去"——所以刻意不列它们（免得清单越看越长、还把玩家误导了）。
 *
 * @param {object} task 任务（data/quests-dump.json 里的一条）
 * @param {(id:string)=>string} [itemName] 物品 id -> 中文名（渲染层传 questItemName）
 * @returns {{keys: string[][], items: Array<{name:string,count:number}>, empty: boolean}}
 */
export function questBringList(task, itemName = (id) => String(id)) {
  const keys = [];
  const itemMap = new Map(); // name -> { name, count }
  const seenKey = new Set();
  const nameOf = (id) => {
    let n;
    try { n = itemName(id); } catch { n = null; }
    const s = n == null || n === '' ? String(id == null ? '' : id) : String(n);
    return s.trim();
  };
  const pushItem = (id, count) => {
    const n = nameOf(id);
    if (!n) return false;
    const cur = itemMap.get(n);
    if (cur) cur.count += count;
    else itemMap.set(n, { name: n, count });
    return true;
  };

  for (const o of task && Array.isArray(task.objectives) ? task.objectives : []) {
    if (optionalObjective(o)) continue;
    if (!o || typeof o !== 'object') continue;
    for (const grp of o.requiredKeys || []) {
      const names = [];
      for (const id of grp || []) {
        const n = nameOf(id);
        if (!n || seenKey.has(n) || names.includes(n)) continue;
        seenKey.add(n);
        names.push(n);
      }
      if (names.length) keys.push(names);
    }

    const each = Math.max(1, Number(o.count) || 1);
    // 这个目标自己算过哪些物品（结构化数据与文案识别不重复计数）
    const counted = new Set();
    const add = (id, count) => {
      const n = nameOf(id);
      if (!n) return;
      counted.add(n);
      pushItem(id, count);
    };

    if (BRING_TYPES.has(o.type)) {
      if (o.item) add(o.item, each);
      const ids = (o.itemIds || []).filter(Boolean);
      if (ids.length) add(ids[0], Math.max(1, Number(o.itemTotal) || each));
    }

    for (const id of implicitCarryIds(o)) if (!counted.has(nameOf(id))) add(id, each);
  }
  return { keys, items: [...itemMap.values()], empty: keys.length === 0 && itemMap.size === 0 };
}

/** 钥匙组 -> 一行文字：组内"或"（替代钥匙），组间"、" */
export function formatBringKeys(keys) {
  return (Array.isArray(keys) ? keys : [])
    .map((g) => (Array.isArray(g) ? g.join(' 或 ') : String(g)))
    .filter(Boolean)
    .join('、');
}

/** "带入战局"这种目标没有地图归属（maps 为空），但它确实是"进图要带" —— 归到任务所在图 */
const CARRY_TEXT_RE = /带入战局|带进战局|携带|随身/;

/**
 * 「本图要带」：把**当前地图上、已勾选任务**里要带进战局的东西汇总成一张清单。
 *
 * 和 `questBringList`（单个任务的明细）的区别：
 *  - 这里跨任务合并：同一把钥匙 / 同一个物品只出现一次，数量累加；
 *  - 按目标过滤：目标没落在本图上的不算（上交类目标本来就没有地图归属，天然被排掉）；
 *  - **尊重目标级取消勾选**：`hiddenObjectives` 里的目标整条跳过，它的钥匙/物品跟着消失
 *    （用户要求：取消勾选"需要物品的目标或次要目标"，清单要同步去掉）。
 *  - 数量按**每个目标**累加：4 个"安装第 N 个 WI-FI 摄像头"的目标 = 摄像头 ×4；
 *    一个目标文案里提到 MS2000 = 指示器 ×1。
 *
 * @param {object[]} tasks data/quests-dump.json 的 tasks
 * @param {string} mapId 当前地图 id
 * @param {{checked?:Set<string>, hiddenObjectives?:Set<string>, itemName?:(id:string)=>string}} [opts]
 * @returns {{keys: Array<{names:string[], tasks:string[]}>, items: Array<{name:string, count:number, alt:number, tasks:string[]}>, unknown:number, empty:boolean}}
 */
export function mapBringList(tasks, mapId, opts = {}) {
  const checked = opts.checked instanceof Set ? opts.checked : null;
  const hidden = opts.hiddenObjectives instanceof Set ? opts.hiddenObjectives : null;
  const itemName = typeof opts.itemName === 'function' ? opts.itemName : () => null;
  const keyMap = new Map();
  const itemMap = new Map();
  let unknown = 0;

  const nameOf = (id) => {
    try {
      const n = itemName(id);
      return n == null || n === '' ? null : String(n).trim();
    } catch {
      return null;
    }
  };
  const onMap = (o) =>
    (o.maps || []).includes(mapId) ||
    [...(o.zones || []), ...(o.spots || [])].some((z) => z && z.map === mapId);

  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || typeof task !== 'object') continue;
    if (checked && !checked.has(task.id)) continue; // 没勾的任务不算
    if (opts.doneIds?.has(task.id)) continue;
    const taskOnMap = requiredMaps(task).includes(mapId);
    // 这个任务已经算过哪些物品（"带入战局"类目标只在没算过时补一次，
    // 否则"将一个 MS2000 标记器带入战局"和"使用 MS2000 标记区域"会被加成 2 个）
    const taskIds = new Set();
    // 同一把钥匙可能服务多个任务。弹窗只处理所点来源在本图的目标，不能用整格的合并列表。
    const addSource = (entry, o) => {
      if (!opts.includeObjectives || !o.id) return;
      (entry.objectiveIds ||= []).push(o.id);
      const byTask = entry.taskObjectives ||= new Map();
      if (!byTask.has(task.id)) byTask.set(task.id, []);
      byTask.get(task.id).push(o.id);
    };

    /** 一个目标能带出什么。onlyBring=true 时只认"带入战局"类目标且不重复计数。 */
    const handle = (o, onlyBring) => {
      if (hidden && o.id && hidden.has(o.id)) return; // 目标被单独取消勾选

      const text = String(o.text || '');
      const hasMapInfo = (o.maps || []).length
        || (o.zones || []).length || (o.spots || []).length;
      const bringOnly = !hasMapInfo && CARRY_TEXT_RE.test(text);
      if (onlyBring !== bringOnly) return;
      // 没有地图归属的"带入战局"类目标（findItem 次要目标）归到任务所在图，
      // 否则"将一个 MS2000 标记器带入战局"永远不会出现在任何一张图的清单里
      const applies = opts.allMaps === true || (hasMapInfo ? onMap(o) : (taskOnMap && bringOnly));
      if (!applies) return;

      // 自动识别出的锁门也沿用本图清单的 k: 勾选记录。另一张图的门不能混进来。
      const keyGroups = [...(o.requiredKeys || [])];
      if (o.keyPickup && !keyGroups.length) keyGroups.push([o.keyPickup.keyId]);
      if (!keyGroups.length) {
        for (const p of [...(o.spots || []), ...(o.zones || [])]) {
          const door = p.entrancePoint;
          if ((opts.allMaps || p.map === mapId) && door?.source === 'auto-lock' && door.keyId) keyGroups.push([door.keyId]);
        }
      }
      for (const grp of keyGroups) {
        const ids = (grp || []).filter(Boolean);
        if (!ids.length) continue;
        const names = ids.map(nameOf).filter(Boolean);
        if (!names.length) { unknown++; continue; }
        const sig = [...ids].sort().join('|');
        if (!keyMap.has(sig)) keyMap.set(sig, { ids, names, tasks: [], taskIds: [] });
        const e = keyMap.get(sig);
        if (o.keyPickup && !hidden?.has(o.keyPickup.visitId)) e.keyPickup = o.keyPickup;
        addSource(e, o);
        if (task.name && !e.tasks.includes(task.name)) e.tasks.push(task.name);
        if (!e.taskIds.includes(task.id)) e.taskIds.push(task.id);
      }

      // 这个目标已经算过哪些物品 id（结构化数据与文案识别不重复计数）
      const counted = new Set();
      const addItem = (id, count, alt) => {
        const n = nameOf(id);
        if (!n) { unknown++; return; }
        counted.add(id);
        taskIds.add(id);
        const k = `${id}|${alt || 0}`;
        const cur = itemMap.get(k);
        if (cur) {
          cur.count += count;
          if (task.name && !cur.tasks.includes(task.name)) cur.tasks.push(task.name);
          if (!cur.taskIds.includes(task.id)) cur.taskIds.push(task.id);
        } else {
          itemMap.set(k, { id, name: n, count, alt: alt || 0, taskCounts: new Map(), tasks: task.name ? [task.name] : [], taskIds: [task.id] });
        }
        const item = itemMap.get(k);
        item.taskCounts.set(task.id, (item.taskCounts.get(task.id) || 0) + count);
        addSource(item, o);
      };

      if (BRING_TYPES.has(o.type)) {
        if (o.item) addItem(o.item, Math.max(1, Number(o.count) || 1), 0);
        const ids = (o.itemIds || []).filter(Boolean);
        if (ids.length) {
          // itemIds 多于一个 = "任意一种都行"（8 种 7.62 弹药包之类），
          // 只拿第一个当代表，另记 alt 表示还有几种可选
          const cnt = Math.max(1, Number(o.count) || Number(o.itemTotal) || 1);
          addItem(ids[0], cnt, ids.length > 1 ? ids.length : 0);
        }
      }

      // 文案里隐含的携带物（每个目标各算一次，数量取目标的 count）
      const each = Math.max(1, Number(o.count) || 1);
      // "带入战局"类目标只是提醒你要带，不能和真正消耗它的目标叠加。
      for (const id of implicitCarryIds(o)) {
        if (!counted.has(id) && (!bringOnly || !taskIds.has(id))) addItem(id, each, 0);
      }
    };

    const objectives = (task.objectives || []).filter((o) => o && typeof o === 'object' && !optionalObjective(o));
    // 两遍：先算真正要用的（会消耗的），再算"带入战局"的提醒（不叠加）
    for (const o of objectives) handle(o, false);
    for (const o of objectives) handle(o, true);
  }

  // 剧情使用独立进度和物品名，合并到个人清单时保留来源，不加入已接任务或队友列表。
  for (const stage of opts.localGear || []) {
    for (const group of stage.keys) {
      const sig = [...group.ids].sort().join('|');
      if (!keyMap.has(sig)) keyMap.set(sig, { ...group, tasks: [], taskIds: [] });
      const key = keyMap.get(sig);
      key.tasks.push(stage.name);
      key.taskIds.push(stage.id);
    }
    for (const it of stage.items) {
      const sig = it.id + '|0';
      if (!itemMap.has(sig)) itemMap.set(sig, { id: it.id, name: it.name, count: 0, alt: 0, taskCounts: new Map(), tasks: [], taskIds: [] });
      const entry = itemMap.get(sig);
      // 实验室白卡等入场物品可同时满足多个剧情，独立放置的消耗品仍需相加。
      entry.count = it.uniqueUse ? Math.max(entry.count, it.count) : entry.count + it.count;
      entry.tasks.push(stage.name);
      entry.taskIds.push(stage.id);
      entry.taskCounts.set(stage.id, it.count);
    }
  }
  const keys = [...keyMap.values()].sort((a, b) => a.names[0].localeCompare(b.names[0], 'zh'));
  const items = [...itemMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'));
  return { keys, items, unknown, empty: keys.length === 0 && items.length === 0 };
}

// 同一张图使用房间已经共享的任务 ID，不受个人列表筛选或颜色影响。
export function roomQuestNumbers(room, tasks, mapId) {
  if (room?.status !== 'online' || !room.caps?.includes('quests')) return null;
  const ids = new Set(room.selfQuests || []);
  for (const peerIds of Object.values(room.quests || {})) {
    for (const id of peerIds) ids.add(id);
  }
  return questNumbers(ids, tasks, mapId);
}

export function questNumbers(ids, tasks, mapId) {
  if (!mapId || !tasks) return new Map();
  const accepted = [...ids].filter(id => {
    const task = tasks.get(id);
    return task?.maps?.includes(mapId) || (task && taskHasLocation(task, mapId, { showKill: true }));
  });
  return new Map(accepted.sort().map((id, index) => [id, index + 1]));
}

export function roomQuestNumberQuery(query) {
  const input = String(query || '').trim();
  const match = /^(?:[#＃]\s*([1-9]\d*)|([1-9]\d*)\s*号(?:任务)?)$/.exec(input);
  return match ? Number(match[1] || match[2]) : null;
}

/**
 * 房间快照里"队友勾选的任务"的指纹（顺序无关的哈希和）：内容没变就不要重算任务图层/重建图例。
 * 每次状态推送都会带一份 room.quests（跨进程传输后对象引用会变，不能按引用比），
 * 而人加入/离开会让对象键的顺序也变，所以**人顺序与 id 顺序都必须无关**。
 * @param {object} quests {peerId: [taskId]}
 */
export function questsFingerprint(quests) {
  const hash = (s) => {
    let h = 2166136261;
    const str = String(s);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const src = quests && typeof quests === 'object' ? quests : {};
  let acc = 0;   // 加法可交换 -> 与遍历顺序无关
  let n = 0;
  for (const [pid, ids] of Object.entries(src)) {
    if (!Array.isArray(ids) || !ids.length) continue;
    n += 1;
    for (const id of ids) acc = (acc + hash(`${pid}\u0000${id}`)) >>> 0;
  }
  return `${n}:${acc.toString(16)}`;
}

/**
 * 任务在**每张图**上各有多少可画的东西（与当前地图无关）。
 * 用来回答"我勾了这个任务，为什么地图上什么都没有"——因为它的位置在别的图。
 * 击杀类目标按 showKill 决定是否计入（和地图上画的一致）。
 * @returns {Array<{mapId:string, zones:number, spots:number}>} 点多的图在前
 */
export function locationsByMap(task, opts = {}) {
  const showKill = Boolean(opts.showKill);
  const byMap = new Map();
  const bump = (mapId, kind) => {
    if (!mapId) return;
    if (!byMap.has(mapId)) byMap.set(mapId, { mapId, zones: 0, spots: 0 });
    byMap.get(mapId)[kind] += 1;
  };
  for (const o of task.objectives || []) {
    if ((optionalObjective(o) && !opts.showOptional) || opts.hiddenObjectives?.has(o.id)) continue;
    if (typeGroup(o.type) === 'kill' && !showKill) continue;
    for (const z of o.zones || []) bump(z.map, 'zones');
    for (const s of o.spots || []) bump(s.map, 'spots');
  }
  return [...byMap.values()].sort((a, b) => b.zones + b.spots - (a.zones + a.spots) || String(a.mapId).localeCompare(String(b.mapId)));
}

/** 除当前地图外，任务还有哪些图有可画的地点（用于"位置在别的图 · 切过去"提示） */
export function otherMapsWithLocation(task, mapId, opts = {}) {
  return locationsByMap(task, opts).filter((m) => m.mapId !== mapId);
}

/**
 * 每张地图上有几个"我勾选的任务"（顶部地图下拉里显示在地图名后面）。
 * 口径和地图上真正画出来的标记一致：同一个任务在某张图上有多个区域也只算 1 个。
 * @param {Array} tasks quests-dump 的 tasks
 * @param {Iterable<string>} checkedIds 已勾选的任务 id
 * @returns {Map<string, number>} mapId -> 数量（没有任务的图不出现）
 */
export function checkedCountByMap(tasks, checkedIds, opts = {}) {
  const counts = new Map();
  const ids = checkedIds instanceof Set ? checkedIds : new Set(checkedIds || []);
  if (!ids.size) return counts;
  const byId = new Map();
  for (const t of tasks || []) if (t && t.id) byId.set(t.id, t);
  for (const id of ids) {
    const t = byId.get(id);
    if (!t) continue;
    const seen = new Set();
    for (const loc of locationsByMap(t, opts)) {
      if (!loc || !loc.mapId || seen.has(loc.mapId)) continue;
      seen.add(loc.mapId);
      counts.set(loc.mapId, (counts.get(loc.mapId) || 0) + 1);
    }
  }
  return counts;
}

function norm(s) {
  return String(s == null ? '' : s).toLowerCase();
}

/** 搜索匹配：名称 / 目标文字 / 商人 / id，空格分词，全部命中才算 */
export function matchesQuery(task, query, trader) {
  const q = norm(query).trim();
  if (!q) return true;
  const hay = [task.name, task.nameEn, task.sourceName, task.id];
  if (task.prestigeStage) {
    const stage = ["", "一", "二", "三", "四", "五", "六"][task.prestigeStage] || task.prestigeStage;
    hay.push(`${stage}转`, `${task.prestigeStage}转`, `转生${task.prestigeStage}`, `新起点${task.prestigeStage}转`, `${stage}转新起点`, `新起点（${stage}转）`);
  }
  if (trader) hay.push(trader.name, trader.nickname, trader.slug, traderDisplayName(trader, true), traderDisplayName(trader, false));
  for (const o of task.objectives || []) hay.push(o.text, typeLabel(o.type));
  const text = norm(hay.join('\n'));
  return q.split(/\s+/).every((tok) => text.includes(tok));
}

/**
 * 队友勾选任务的索引（房间共享的那份 {peerId: [taskId]}）。
 * - `ids`：有人勾了的任务 id 集合（筛选「队友勾的」用）
 * - `byTask`：taskId -> [peerId, ...]（列表角标、展开明细里"具体谁勾的"用）
 * - `byPeer`：peerId -> Set(taskId)（图例/统计用）
 * @param {object} quests 房间快照里的 room.quests
 */
export function peerQuestIndex(quests) {
  const ids = new Set();
  const byTask = new Map();
  const byPeer = new Map();
  const src = quests && typeof quests === 'object' ? quests : {};
  for (const [pid, list] of Object.entries(src)) {
    if (!pid || !Array.isArray(list) || !list.length) continue;
    const set = new Set();
    for (const id of list) {
      const t = String(id == null ? '' : id);
      if (!t) continue;
      ids.add(t);
      set.add(t);
      if (!byTask.has(t)) byTask.set(t, []);
      if (!byTask.get(t).includes(pid)) byTask.get(t).push(pid);
    }
    if (set.size) byPeer.set(pid, set);
  }
  return { ids, byTask, byPeer };
}

function questLogManaging(ui, diagnostic) {
  return ui?.logSync !== false &&
    ['watching', 'recovered'].includes(diagnostic?.state) && diagnostic.lastReadAt > 0 && !diagnostic.lastError;
}

export function hideQuestAccept(ui, diagnostic) {
  return ui?.hideAcceptOnLog !== false && questLogManaging(ui, diagnostic);
}

export function hideQuestProgressActions(ui, diagnostic) {
  return ui?.showManualProgressOnLog !== true && questLogManaging(ui, diagnostic);
}

const progressFilters = ['eitherCheckedOnly', 'checkedOnly', 'peerCheckedOnly', 'inactiveOnly', 'showDone', 'showIgnored', 'showFailed'];
// 「小队共享」按游戏任务类型筛选，与任何人的接取进度分开。
export function squadFilterReset(ui, selected = 'squadOnly') {
  if (!ui.squadOnly || !ui[selected]) return [];
  if (selected === 'squadOnly') return progressFilters.filter(key => ui[key]);
  return progressFilters.includes(selected) ? ['squadOnly'] : [];
}

/**
 * 过滤任务。
 * opts: { query, traderId, mapId, mapOnly, locationOnly, checkedOnly, checked,
 *         peerCheckedOnly, peerChecked, showKill, levelMax, doneIds, showDone,
 *         ignoredIds, showIgnored, failedIds, showFailed }
 * 我已接和队友已接同时开启取交集，「我或队友已接」取并集。归档状态多选取并集，未选时默认隐藏这三类。
 * 小队共享只看任务类型，不使用任何人的接取、完成或暂停进度。
 */
export function filterTasks(tasks, tradersById, opts = {}) {
  const { query = '', traderId = '', mapId = null, mapOnly = true, squadOnly = false, locationOnly = !squadOnly, checkedOnly = false,
    checked = null, peerCheckedOnly = false, peerChecked = null, showKill = false, levelMax = 0,
    doneIds, showDone, ignoredIds, showIgnored, failedIds, showFailed, blockedObjectives, completedObjectives } = opts;
  // 恢复入口包含无坐标、可选以及被前置挡住的目标，不必先把「有地点」等筛选逐个取消。
  if (opts.inactiveOnly && !squadOnly) return tasks.filter(task => checked?.has(task.id) && !doneIds?.has(task.id)
    && task.objectives?.some(o => o.id && !completedObjectives?.has(o.id) &&
      (opts.hiddenObjectives?.has(o.id) || opts.pausedObjectives?.has(o.id)))
    && matchesQuery(task, query, tradersById.get(task.trader)));
  if (opts.searchAll && query.trim()) return tasks.filter(task => matchesQuery(task, query, tradersById.get(task.trader)));
  const statusOnly = showDone || showIgnored || showFailed;
  const out = [];
  for (const task of tasks) {
    if (traderId && task.trader !== traderId) continue;
    if (levelMax && (task.level || 0) > levelMax) continue;
    // 「击杀区」同时筛选任务。多图任务不能凭另一张图的击杀目标，把本图放置任务也选进来。
    if (showKill && !task.objectives?.some(o => typeGroup(o.type) === 'kill' &&
      (!optionalObjective(o) || opts.showOptional) && (!mapOnly || !mapId || objectiveOnMap(o,mapId) ||
        isAnyMapObjective(o) || (!o.maps?.length && !o.zones?.length && !o.spots?.length)))) continue;
    let blocked = null;
    if (squadOnly) {
      if (!task.squadShared) continue;
    } else {
      const shared = opts.eitherCheckedOnly && peerChecked?.has(task.id);
      if (!shared && (checkedOnly || opts.eitherCheckedOnly) && !checked?.has(task.id)) continue;
      // 队友发来的是他仍在进行的任务，本人的归档与前置进度不能将它排除。
      if (peerCheckedOnly || shared) {
        if (!peerChecked?.has(task.id)) continue;
        blocked = opts.peerHidden?.get(task.id);
        // 同一地点只要有一人仍需前往就保留。归档记录不再贡献本人的目标。
        if (blocked?.size && shared && checked?.has(task.id) && !doneIds?.has(task.id)
            && !ignoredIds?.has(task.id) && !failedIds?.has(task.id)) {
          blocked = new Set([...blocked].filter(id => blockedObjectives?.has(id) || completedObjectives?.has(id) ||
            opts.hiddenObjectives?.has(id) || opts.pausedObjectives?.has(id)));
        }
      } else {
        const isDone = doneIds?.has(task.id);
        const isIgnored = ignoredIds?.has(task.id);
        const isFailed = failedIds?.has(task.id);
        if (statusOnly) {
          if (!(isDone && showDone || isIgnored && showIgnored || isFailed && showFailed)) continue;
        } else if (isDone || isIgnored || isFailed) continue;
        if (mapOnly && mapId && !statusOnly) blocked = blockedObjectives;
        if (blocked && taskBlockedOnMap(task, mapId, blocked, completedObjectives, opts.showOptional)) continue;
      }
    }
    const trader = tradersById.get(task.trader);
    if (!matchesQuery(task, query, trader)) continue;
    // 转生任务有目标但未必有地图坐标，主动搜索时允许找到它。
    const prestigeSearch = Boolean(task.prestigeStage && String(query).trim());
    if (!prestigeSearch && mapOnly && mapId && !matchesTaskMap(task, mapId, opts.showOptional)) continue;
    if (!prestigeSearch && locationOnly && !taskHasLocation(task, mapOnly ? mapId : null,
      { showKill, showOptional: opts.showOptional, hiddenObjectives: blocked })) continue;
    out.push(task);
  }
  // 单看放弃或失败时按标记的先后排序。Set 和存盘数组都保留插入顺序。
  const ordered = squadOnly || showDone || (showIgnored && showFailed) ? null : showIgnored ? ignoredIds : showFailed ? failedIds : null;
  if (ordered?.size) {
    const order = new Map();
    let at = 0;
    for (const id of ordered) order.set(String(id), at++);
    out.sort((a, b) => (order.get(String(a.id)) ?? 1e9) - (order.get(String(b.id)) ?? 1e9));
  }
  return out;
}

function objectiveOnMap(objective, mapId) {
  return objective.maps?.includes(mapId) || objective.zones?.some(point => point.map === mapId) ||
    objective.spots?.some(point => point.map === mapId);
}

export function matchesTaskMap(task, mapId, showOptional = false) {
  return requiredMaps(task).includes(mapId) || !!task.objectives?.some(o =>
    optionalObjective(o) ? showOptional && objectiveOnMap(o, mapId) : isAnyMapObjective(o));
}

export function taskBlockedOnMap(task, mapId, blocked, completed, showOptional = false) {
  const objectives = (task.objectives || []).filter(o => showOptional || !optionalObjective(o));
  return !!blocked && objectives.some(o => blocked.has(o.id) && objectiveOnMap(o, mapId)) &&
    !objectives.some(o => !blocked.has(o.id) && !completed?.has(o.id) &&
      (objectiveOnMap(o, mapId) || isAnyMapObjective(o)));
}

/**
 * 分组：商人 -> 阶段 -> 任务
 * 返回 [{ trader, count, stages: [{ order, label, tasks }] }]，只含非空分组。
 */
/**
 * 按商人分组（每个商人一组，组内任务平铺）。
 * 组内排序：等级从小到大，同等级按名字（中文排序）。
 * 不再按 stage 分「起始/中期」小节 —— 那是用户明确要求去掉的一层分类。
 */
export function groupTasks(tasks, tradersById, communityNames = true) {
  const btrId = btrTraderId(tradersById);
  const byTrader = new Map();
  for (const t of tasks) {
    // 上游没给商人的任务归到 BTR（用户 2026-11-15："其他"分组里的任务实际都是 BTR 的）
    const known = traderById(tradersById, t.trader);
    const tid = known ? t.trader : (btrId || '__none__');
    if (!byTrader.has(tid)) byTrader.set(tid, []);
    byTrader.get(tid).push(t);
  }
  const groups = [];
  for (const [tid, list] of byTrader) {
    const raw = traderById(tradersById, tid);
    const trader = raw
      ? { ...raw, name: traderDisplayName(raw, communityNames) }   // fence → 黑商
      : { id: tid, name: '其他', nickname: '', slug: '' };
    list.sort((a, b) => (a.level || 0) - (b.level || 0) || String(a.name).localeCompare(String(b.name), 'zh'));
    groups.push({ trader, count: list.length, tasks: list });
  }
  // 用户定稿的商人顺序（俄商→医生→黑商→…），同序再按名字兜底
  groups.sort((a, b) => traderOrderIndex(a.trader) - traderOrderIndex(b.trader)
    || String(a.trader.name).localeCompare(String(b.trader.name), 'zh'));
  return groups;
}

// 保留全集，以便玩家在同一窗口切换角色，未知任务仍由原存档保管。
export function tasksForMode(tasks, mode, settings = {}) {
  const edition = settings.gameEdition || '白边';
  const faction = (mode === 'pve' ? settings.pveFaction : settings.pvpFaction) || 'USEC';
  const hidden = new Set(tasks.filter(t => (t.modes?.length && !t.modes.includes(mode))
    || (t.edition && !edition.split('+').includes(t.edition)) || (t.faction && t.faction !== faction)).map(t => t.id));
  const visible = tasks.filter(t => !hidden.has(t.id));
  return visible.map(t => {
    if (t.variantsByMode?.[mode]) t = { ...t, ...t.variantsByMode[mode] };
    const requires = t.requiresByMode?.[mode] || t.requires || [];
    const omit = t.omitObjectivesByMode?.[mode];
    if (omit?.length) {
      const objectives = t.objectives.filter(o => !omit.includes(o.id));
      return { ...t, requires:requires.filter(id => !hidden.has(id)), objectives, squadShared:objectives.some(o => o.squadShared) };
    }
    if (requires === t.requires && !requires.some(id => hidden.has(id))) return t;
    return { ...t, requires: requires.filter(id => !hidden.has(id)) };
  });
}

export function isAnyMapObjective(o) {
  return /任意(?:一张)?地图|所有地图|任一地图/.test(o?.text || '') && !o.zones?.length && !o.spots?.length;
}

/** 纯文字的全图/多图计数目标只有一个进度。只裁剪展示模型，不改筛选、地图定位或原始数据。 */
export function compactObjectiveModel(model, mapId) {
  const shared = new Set(model.entries.filter(({ objective: o, maps, points }) => !points.length &&
    (isAnyMapObjective(o) || (o.type === 'shoot' && !maps.length) || maps.length >= 8)));
  // 任务物品上交和撤离承接同一地图的步骤。优先采用实际点位，忽略无坐标的活动图副本。
  const scope = new Set(model.entries.flatMap(entry => {
    if (optionalObjective(entry.objective) || shared.has(entry)) return [];
    return entry.points.length ? entry.points.map(({ point }) => point.map) : entry.maps;
  }));
  const inherited = scope.size === 1 ? [...scope] : [];
  const entries = model.entries.map(entry => {
    if (shared.has(entry)) return { ...entry, shared: true };
    if (!entry.maps.length && ['giveQuestItem', 'extract'].includes(entry.objective.type) && inherited.length) {
      return { ...entry, maps: inherited };
    }
    return entry;
  });
  const maps = model.maps.map(map => ({ ...map, entries: entries.filter(entry => !entry.shared && entry.maps.includes(map.id)) }))
    .filter(map => map.entries.length);
  const current = entries.filter(entry => entry.shared || entry.maps.includes(mapId));
  return { entries, maps, current };
}

/** 一行任务的摘要信息（副标题用） */
export function taskSummary(task, mapId, mapsIndex = null, opts = {}) {
  const loc = taskLocation(task, mapId, opts);
  const active = (task.objectives || []).filter(o => opts.showOptional || !optionalObjective(o));
  const kill = active.some(o => typeGroup(o.type) === 'kill');
  const any = active.some(isAnyMapObjective);
  const located = active.some(o => o.zones?.length || o.spots?.length);
  const parts = [];
  if (loc.zones.length) parts.push(`${loc.zones.length} 个地点`);
  if (loc.spots.length) parts.push(`${loc.spots.length} 个刷新点`);
  if (!loc.zones.length && !loc.spots.length) parts.push(`${loc.totalObjectives} 个目标` + (kill ? '' : '（无地点）'));
  if (opts.showOptional && [...loc.zones, ...loc.spots].some(p => p.optional)) parts.push('◇ 可选点位');
  if (any) {
    parts.push('任意地图');
  } else if (mapsIndex && mapId && task.maps) {
    const names = task.maps.map((m) => (mapsIndex[m] && mapsIndex[m].name) || null).filter(Boolean);
    if (names.length && (located || names.length <= 3))
      parts.push(names.length > 3 ? `${names.length} 张地图` : names.join('/'));
  }
  return parts.join(' · ');
}
