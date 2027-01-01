'use strict';

/**
 * 任务数据加载（主进程侧）。
 *
 * data/quests-dump.json 由 tools/fetch-quests.js 生成（构建期快照，运行时完全离线）：
 *   { fetchedAt, source, attribution, traders[], maps{}, tasks[] }
 * 结构说明见 tools/fetch-quests.js 顶部注释。
 *
 * 渲染层的搜索/分组/筛选逻辑在 renderer/common/quest-filter.js（纯函数，可单测），
 * 这里只负责读取与基本校验，避免把纯逻辑塞进主进程。
 */
const fs = require('fs');
const path = require('path');
const squad = require('../data/quest-squad.json');

let DATA = null;

function load(dumpPath, dataDir = path.dirname(dumpPath)) {
  const raw = JSON.parse(fs.readFileSync(dumpPath, 'utf-8'));
  applyQuestsOverlay(raw, dataDir);
  const tasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  const traders = Array.isArray(raw.traders) ? raw.traders : [];
  DATA = {
    fetchedAt: raw.fetchedAt || null,
    source: raw.source || null,
    attribution: raw.attribution || null,
    traders,
    maps: raw.maps || {},
    items: raw.items || {},
    tasks,
    stats: stats(tasks),
  };
  return DATA;
}

function stats(tasks) {
  let zones = 0;
  let spots = 0;
  let withZones = 0;
  let withSpots = 0;
  for (const t of tasks) {
    let z = 0;
    let s = 0;
    for (const o of t.objectives || []) {
      z += (o.zones || []).length;
      s += (o.spots || []).length;
    }
    zones += z;
    spots += s;
    if (z) withZones++;
    if (s) withSpots++;
  }
  return { tasks: tasks.length, zones, spots, withZones, withSpots };
}

function get(id) {
  if (!DATA) throw new Error('quests data not loaded');
  return id == null ? DATA : DATA.tasks.find(t => t.id === String(id).toLowerCase());
}

function isLoaded() {
  return Boolean(DATA);
}

/** 任务数据是否"够用"：没有任何任务时侧边栏应给出提示而不是空白 */
function summary() {
  const d = get();
  return { ...d.stats, fetchedAt: d.fetchedAt, traders: d.traders.length, maps: Object.keys(d.maps).length };
}

/**
 * 任务补录（data/quests-overlay.json，由 tools/fetch-quests-overlay.js 生成）。
 *
 * tarkov.dev 快照缺新版本任务（BTR 司机线/万圣节/逐光而行/破镜重圆…），eftarkov
 * 网站页面收录得快，补录层专门装这些。按 **稳定任务 id** 去重（无合法 id 的旧记录回退名称比较）：上游哪天自己也收录了
 * （每日重抓 quests-dump.json），同 id 的任务以 dump 为准，补录条目自动让位。
 *
 * **为什么还要按 id 去重**（2026-11-12 查出来的）：只按名字去重会漏。补录里有几条是
 * "同一个任务换了个写法"，名字对不上就进来了，于是同一个 id 在任务列表里出现两行：
 *   - `67e993b1ac26bf29380a320b`：dump「天降大礼 [PVP ZONE]」(lv35) + 补录「天降大礼（PVP）」(lv1)
 *   - `5d25e29d86f7740a22516326`：dump「生存者之路 -  雕鸮」(两个空格) + 补录「生存者之路 - 雕鸮」
 *   - `5d25e44f86f77443e625e385`：dump「猎人之路 - 蒸发密令 - 1」+ 补录「猎人之路 - 蒸发密令」
 * 后果不只是"列表里多一行"：`quest.checked` 是 `Set<id>`，勾一下两条一起变；
 * `tasks.find(t => t.id === id)` 永远只返回第一条（按等级排序时看着像"没排序"）。
 * 名字比较也顺手做了去空白归一（上面第二条就是空格差异）。
 *
 * 必须在任务数据的所有消费口调用（见交接文档"overlay 必须合并两次"）：
 *   - main.js#registerAppProtocol 里 app://data/quests-dump.json 的响应
 *   - main.js#ensureQuestTasks（主进程 OCR 匹配用的任务表）
 * 文件缺失/损坏一律静默跳过 —— 补录挂了不能拖死主数据。
 *
 * @param {{tasks:object[]}} dump 已解析的 quests-dump.json（原地追加）
 * @param {string} dataDir 数据目录（含 quests-overlay.json）
 * @returns {{applied:number, skipped:number, total:number}}
 */
const { anyItemGroup } = require('./item-demand');
const { currentQuest, sameRaidRule } = require('./quest-corrections');
const { correctQuestObjectives } = require('./quest-overlay-fixes');
const { restrictions, profileKey, allowed } = require('./quest-profile');

function applyQuestsOverlay(dump, dataDir) {
  let applied = 0;
  let patched = 0;
  let skipped = 0;
  try {
    const file = path.join(dataDir, 'quests-overlay.json');
    if (!fs.existsSync(file)) {
      applyQuestWikiMetadata(dump, dataDir);
      return { applied, patched, skipped, total: 0 };
    }
    const overlay = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const tasks = Array.isArray(overlay.tasks) ? overlay.tasks : [];
    // 新赛季任务有时先于物品目录上线。补齐已核对的任务物品，保留上游已有的名字。
    for (const [id, name] of Object.entries(overlay.itemNames || {})) {
      if (!/^[a-f0-9]{24}$/i.test(id) || typeof name !== 'string' || !name.trim()) continue;
      dump.items ||= {};
      dump.items[id] ||= name.trim();
    }
    dump.tasks = dump.tasks || [];
    const ids = new Set();
    const names = new Set();
    for (const t of dump.tasks) {
      if (!t) continue;
      if (t.id) ids.add(t.id);
      names.add(nameKey(t.name));
    }
    for (const t of tasks) {
      if (!t || !t.name) { skipped++; continue; }
      if ((t.id && ids.has(t.id)) || (!/^[a-f0-9]{24}$/i.test(t.id || '') && names.has(nameKey(t.name)))) { skipped++; continue; }
      if (t.id) ids.add(t.id);
      names.add(nameKey(t.name));
      dump.tasks.push(t);
      applied++;
    }

    // 模式属于稳定 ID，不属于哪份快照。刷新后同 ID 的原生记录仍须带上该信息。
    for (const task of dump.tasks) {
      const modes = overlay.modesById?.[task?.id];
      if (Array.isArray(modes) && modes.length) task.modes = modes;
    }

    // 补丁层：按 id 改**已有**任务（上游漏字段 / 数值不对时用，改完不怕重新抓取覆盖）。
    // 例：恶意环伺的两个 mark 目标上游压根没给 items，wiki 上写着要「信号干扰器 ×2」。
    const patches = overlay.patches && typeof overlay.patches === 'object' ? overlay.patches : null;
    if (patches) {
      const byId = new Map();
      for (const t of dump.tasks) if (t && t.id) byId.set(t.id, t);
      for (const [tid, patch] of Object.entries(patches)) {
        const t = byId.get(tid);
        if (!t || !patch || typeof patch !== 'object') continue;
        const objPatch = patch.objectives && typeof patch.objectives === 'object' ? patch.objectives : null;
        if (objPatch && Array.isArray(t.objectives)) {
          for (const o of t.objectives) {
            const p = o && objPatch[o.id];
            if (!p || typeof p !== 'object') continue;
            Object.assign(o, p);
            patched++;
          }
        }
        // objectives 之外的顶层字段也允许覆盖（name / maps / requires …）
        for (const [k, v] of Object.entries(patch)) {
          if (k === 'objectives' || k.startsWith('_')) continue;   // _note 之类是给人看的，别塞进任务对象
          t[k] = v;
          patched++;
        }
      }
    }
  } catch {
    // 补录数据坏了就当没有，别影响主任务库
  }
  if (fs.existsSync(path.join(dataDir, 'holiday-2026.json'))) {
    applied += require('./holiday-content').addHolidayTask(dump);
  }
  applyQuestWikiMetadata(dump, dataDir);
  return { applied, patched, skipped, total: (dump.tasks || []).length };
}

function applyQuestWikiMetadata(dump, dataDir) {
  // 客户端可能仍在使用更新目录中上一次下载的快照。
  if (Array.isArray(dump.tasks)) dump.tasks = dump.tasks.filter(currentQuest);
  const briefs = fs.existsSync(path.join(dataDir, 'task-briefs.json')) ? require('../data/task-briefs.json') : {};
  for (const task of dump.tasks || []) {
    // 「化学品 - 1」按攻略的刷点标记编号，必须先匹配坐标，再调整同一组的展示顺序。
    const spotGuides = briefs.spotGuides?.[task.id];
    if (spotGuides) applySpotGuides(task, spotGuides);
    correctQuestObjectives(task);
    // 同一任务的 Wiki 详情优先，包括已核对且没有共享目标的空列表。
    const wikiShared = squad.wiki[task.id];
    const sharedIds = wikiShared ?? squad.templates[task.id];
    if (briefs.collector && task.id === briefs.collector.id) {
      const objectives = task.objectives ||= [];
      const known = new Set(objectives.filter(o => o.type === 'giveItem').flatMap(o => o.itemIds || []));
      dump.items ||= {};
      for (const { item, name, count, foundInRaid } of briefs.collector.items) {
        dump.items[item] ||= name;
        if (known.has(item)) continue;
        // 中文 Wiki 已有 49 件，旧任务库只有 44 件。上游补齐任意一件后使用它的实际目标 ID。
        objectives.push({ id: task.id + '-' + item, type: 'giveItem', text: '上交战局中找到的物品：' + name,
          count, itemTotal: count, foundInRaid, optional: false, maps: [], item: null,
          itemIds: [item], requiredKeys: [], zones: [], spots: [] });
      }
      task.collectorPosters = briefs.collector.items.map(i => i.name);
    }
    const brief = briefs.tasks?.[task.id];
    if (brief) {
      // 保留英文名供游戏日志、截图识别和搜索使用。上游已有中文译名时不覆盖。
      if (task.name === brief.original) {
        task.nameEn ||= task.name;
        task.name = brief.title;
      }
      task.wikiBrief = brief;
    }
    const options = briefs.keyOptions?.[task.id];
    const plantMarkers = briefs.plantMarkers?.[task.id];
    if (brief || options || plantMarkers) for (const objective of task.objectives || []) {
      const keys = objective.maps?.length === 1 && options?.[objective.maps[0]];
      if (keys?.length && !objective.requiredKeys?.length) objective.requiredKeys = [keys];
      // Wiki 把同一地堡的水和口粮合写为一段。只共享图文定位，保留游戏的独立判定区和进度。
      const marker = plantMarkers?.objectives?.[objective.id];
      if (marker && objective.type === 'plantItem' && objective.zones?.length === 1) {
        const zone = objective.zones[0];
        if (zone.map === plantMarkers.map && (!zone.markerId || zone.markerId === marker)) zone.plantGuideMarker = marker;
      }
      const photo = brief?.points?.[objective.id];
      if (!photo) continue;
      const points = [...objective.zones || [], ...objective.spots || []].filter(p => p.map === photo.map);
      if (points.length === 1 && !points[0].imageUrls?.length) {
        points[0].imageUrl ||= 'app://data/task-shots/' + photo.shot + '.webp';
      }
    }
    Object.assign(task, restrictions[task.id]);
    const zoneMarkers = briefs.zoneMarkers?.[task.id];
    const rule = sameRaidRule(task);
    if (rule) task.sameRaid = rule;
    for (const objective of task.objectives || []) {
      // 森林 ZB-014 的可选判定区上游重复叠加了中心坐标。只修正这份异常轮廓，保留实际地堡中心。
      if (objective.id === '5a3fbe3a86f77414422e0d9b') {
        for (const zone of objective.zones || []) {
          if (zone.x !== 443.01 || zone.z !== 67.67 || zone.outline?.[0]?.[0] !== 879.09) continue;
          zone.outline = zone.outline.map(([x, z]) => [+(x - zone.x).toFixed(2), +(z - zone.z).toFixed(2)]);
          zone.top = +(zone.top - zone.y).toFixed(2);
          zone.bottom = +(zone.bottom - zone.y).toFixed(2);
        }
      }
      // 同一辆救护车的判定区在快照中重复了两次。只合并同目标的完整重复记录，
      // 保留不同楼层、轮廓、攻略图以及其他目标在同一个位置的独立操作。
      for (const field of ['zones', 'spots']) {
        const points = objective[field];
        if (!Array.isArray(points) || points.length < 2) continue;
        const seen = new Set();
        objective[field] = points.filter(point => {
          const key = JSON.stringify(point);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }
      // 同一目标的多处标记区与攻略段落顺序可能不同。按核对过的地图、位置和高度绑定，刷新换点后失效。
      if (zoneMarkers) for (const zone of objective.zones || []) {
        const key = [objective.id, objective.type, zone.map, zone.x, zone.y, zone.z].join('|');
        const binding = zoneMarkers[key];
        if (!binding || zone.imageUrl || zone.imageUrls?.length || zone.plantGuideMarker) continue;
        const marker = typeof binding === 'string' ? binding : binding.markerId;
        if (!marker || (zone.markerId && zone.markerId !== marker) || (zone.zoneGuideMarker && zone.zoneGuideMarker !== marker)) continue;
        zone.zoneGuideMarker = marker;
        if (binding.camera) {
          zone.camera = binding.camera;
          zone.landmark = binding.landmark;
        }
        // 少数攻略段落的链接已经失效，仍能从离线原图核实同一地点。
        if (binding.shots?.length) zone.imageUrls = binding.shots.map(id => 'app://data/task-shots/' + id + '.webp');
      }
      const group = anyItemGroup(objective);
      if (group) objective.anyItem = group;
      objective.optional = objective.optional === true || /[（(]可选项[）)]/.test(objective.text);
      objective.squadShared = sharedIds?.includes(objective.id) === true || (!wikiShared && objective.squadShared === true);
    }
    // PvE 的实拍任务页在四处机位之后直接显示初始装备，两个机位对应 50%。
    // 仅排除当前快照中多出的击杀项，不用 PvE 的观察覆盖常规或赛季档。
    if (task.id === '675c15fbf7da9792a4059871' &&
        task.objectives?.filter(o => o.zones?.some(p => p.camera)).length === 4) {
      task.cameraGuide = true;
      const extra = task.objectives.find(o => o.id === '675c1c980fd114390c638b89' && o.type === 'shoot' && o.count === 15);
      if (extra) task.omitObjectivesByMode = { pve:[extra.id] };
    }
    task.squadShared = task.objectives?.some(o => o.squadShared) === true || (!wikiShared && task.squadShared === true);
    // 「事倍功半」只要求海关秘密撤离。同步裁掉目标上的地图，避免坐标归一化时又加回来。
    if (task.id === '675c1cf4a757ddd00404f0a3') {
      const maze = '6733700029c367a3d40b02af';
      for (const entry of [task, ...task.objectives || []]) {
        entry.maps = entry.maps?.filter(id => id !== maze);
        for (const key of ['zones', 'spots']) if (entry[key]) entry[key] = entry[key].filter(p => p.map !== maze);
      }
    }
  }
  try {
    const file = path.join(dataDir, 'quest-wiki-requirements.json');
    if (!fs.existsSync(file)) return;
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf-8'));
    for (const task of dump.tasks || []) {
      const requirement = task && snapshot.requirements?.[task.id];
      // 3.2.2 实际接取记录：第四项 LL2 完成后已经能接取「借刀杀人」。只纠正已知的 5 项快照。
      if (task.id === '5c1234c286f77406fa13baeb') {
        for (const option of requirement?.any?.options || []) {
          if (option.tier === 2 && option.count === 5) option.count = 4;
        }
      }
      if (requirement) task.wikiRequirements = requirement;
    }
    dump.wikiRewardNames = snapshot.rewardNames;
  } catch {
    // Wiki supplements are optional in older packages.
  }
}

/** 任务名的比较口径：去掉所有空白（上游改过一次「生存者之路 -  雕鸮」多了个空格） */
function nameKey(name) {
  return String(name == null ? '' : name).replace(/\s+/g, '');
}

// 日志回扫可以横跨多个角色。按 ID 在全集中查名，识图和物品统计则使用各自的模式视图。
// 旧存档里还可能有旧版任务或活动 ID，不在索引中的记录不能据此从存档删除。
function createQuestCatalog(tasks) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const views = new Map();
  function forMode(mode, settings) {
    if (!['regular', 'pve', 'pvps'].includes(mode)) return tasks;
    const profile = profileKey(settings, mode);
    const key = JSON.stringify([mode, profile]);
    if (!views.has(key)) {
      const excluded = tasks.filter(t => !allowed(t, profile));
      const hidden = new Set(excluded.map(t => t.id));
      const visible = tasks.filter(t => !hidden.has(t.id) && (!t.modes?.length || t.modes.includes(mode)));
      const view = visible.map(task => {
        if (task.variantsByMode?.[mode]) task = { ...task, ...task.variantsByMode[mode] };
        const requires = task.requiresByMode?.[mode] || task.requires || [];
        const scoped = requires.filter(id => !hidden.has(id) && (!byId.get(id)?.modes?.length || byId.get(id).modes.includes(mode)));
        const omit = task.omitObjectivesByMode?.[mode];
        if (omit?.length) {
          const objectives = task.objectives.filter(o => !omit.includes(o.id));
          return { ...task, requires:scoped, objectives, squadShared:objectives.some(o => o.squadShared) };
        }
        return requires === task.requires && scoped.length === requires.length ? task : { ...task, requires: scoped };
      });
      // 无 ID 的旧物品需求也要排除，不能把所有无法匹配的历史任务一起丢掉。
      Object.defineProperty(view, 'excluded', { value: excluded });
      views.set(key, view);
    }
    return views.get(key);
  }
  function find(id) { return byId.get(String(id || '').toLowerCase()); }
  function eventMode(event) {
    // 不改原始事件，后续日志补齐 Session mode 时仍能纠正这次的推断。
    if (event.mode && event.mode !== 'unknown') return event.mode;
    const modes = find(event.questId)?.modes;
    return modes?.length === 1 ? modes[0] : 'unknown';
  }
  return { find, forMode, eventMode };
}

// 任务刷新会重排 spots。「私人俱乐部」桌面和桌下挨得很近，高度必须一起核对。
function applySpotGuides(task, guides) {
  for (const o of task.objectives || []) {
    const group = guides[o.id];
    if (!group || o.type !== 'findQuestItem' || o.item !== group.item || !o.spots?.length) continue;
    const ordered = new Map();
    for (const point of o.spots) {
      if (point.map !== group.map || point.imageUrl || point.imageUrls?.length) continue;
      const xyz = [point.x, point.y, point.z];
      if (!xyz.every(Number.isFinite)) continue;
      const source = group.points[xyz.join(',')];
      if (!source || (point.markerId && point.markerId !== source.marker)) continue;
      if (source.marker) point.markerId = source.marker;
      point.imageUrls = source.shots.map(id => 'app://data/task-shots/' + id + '.webp');
      point.imageUrl = point.imageUrls[0];
      if (source.number) ordered.set(source.number, point);
    }
    // 「货运追踪」四张图共用一个总览链接。无独立标记时，只在整组坐标都吻合时校正编号。
    if (ordered.size === o.spots.length && o.spots.every((_, i) => ordered.has(i + 1))) {
      o.spots = o.spots.map((_, i) => ordered.get(i + 1));
    }
  }
}

module.exports = { load, get, isLoaded, summary, applyQuestsOverlay, createQuestCatalog };
