// 地图与仓库共用携带规则。Electron 主进程与页面分别使用 CommonJS 和浏览器模块。
(function (publish) {
  if (typeof module !== 'undefined' && module.exports) module.exports = publish(require('./implicit-carry'));
  else globalThis.AquaQuestBring = publish(globalThis.AquaImplicitCarry);
})(function (implicit) {
  'use strict';
  const { implicitCarryIds } = implicit;

  const optionalObjective = o => o?.optional === true || /[（(]可选项[）)]/.test(o?.text);

  function requiredMaps(task) {
    const optional = new Set(), required = new Set();
    for (const o of task.objectives || []) {
      const maps = optionalObjective(o) ? optional : required;
      for (const id of o.maps || []) maps.add(id);
      for (const point of [...o.zones || [], ...o.spots || []]) if (point.map) maps.add(point.map);
    }
    return [...new Set([...(task.maps || []).filter(id => !optional.has(id)), ...required])];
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
  function questBringList(task, itemName = (id) => String(id)) {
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
  function formatBringKeys(keys) {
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
  function mapBringList(tasks, mapId, opts = {}) {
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

  return { optionalObjective, requiredMaps, mapBringList, questBringList, formatBringKeys };
});
