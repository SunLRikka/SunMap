'use strict';

// 复用客户端补录、变体归并和匹配规则，只输出汇总，不读取玩家配置。
const path = require('node:path');
const maps = require('../src/maps-data');
const quests = require('../src/quests-data');
const snapshot = require('../data/door-anchors.json');
const { normalizeQuestMaps } = require('../renderer/common/phase6-map-ui.js');
const { applyTaskWikiData } = require('../renderer/common/task-wiki-data.js');
const { taskSpawnKey } = require('../renderer/common/fieldfix-contract.js');
const { attachEntrances } = require('../renderer/common/door-anchors.js');
const { optionalObjective, mapBringList } = require('../renderer/common/quest-filter.js');

function audit() {
  const root = path.join(__dirname, '../data');
  maps.load(path.join(root, 'maps-dump.json'));
  const dump = structuredClone(require('../data/quests-dump.json'));
  quests.applyQuestsOverlay(dump, root);
  normalizeQuestMaps(applyTaskWikiData(dump, {
    items: require('../data/task-items.json').items, points: require('../data/task-spawn-images.json').points,
  }), maps.listMaps());
  attachEntrances(dump.tasks, maps.get().maps, snapshot);
  const matched = new Map();
  for (const t of dump.tasks) for (const o of t.objectives || []) {
    if (!o || optionalObjective(o)) continue;
    for (const p of [...(o.spots || []), ...(o.zones || [])]) {
      const e = p.entrancePoint;
      if (!e?.source?.startsWith('auto-')) continue;
      matched.set(taskSpawnKey(p.map, t.id, o.id, p), { task: t.id, objective: o, point: p, entrance: e });
    }
  }
  return { dump, matched };
}

// 主进程查价不加载整套地图和场景门。仅导出携带清单补出的门锁，任务本身声明的备选组优先。
function inferredKeys(dump) {
  const result = {};
  const objectives = new Map(dump.tasks.flatMap(t => t.objectives.map(o => [o.id, o])));
  const { keys } = mapBringList(dump.tasks, null, { allMaps: true, includeObjectives: true, itemName: id => id });
  for (const { ids, objectiveIds } of keys) {
    for (const id of objectiveIds) {
      if (!objectives.get(id)?.requiredKeys?.length) (result[id] ||= []).push(...ids);
    }
  }
  return Object.fromEntries(Object.keys(result).sort().map(id => [id, [...new Set(result[id])].sort()]));
}

if (require.main === module) {
  const { matched, dump } = audit();
  if (process.argv.includes('--write-keys')) {
    const file = path.join(__dirname, '../data/task-lock-keys.json');
    require('node:fs').writeFileSync(file, JSON.stringify(inferredKeys(dump), null, 2) + '\n');
  }
  const doors = Object.values(snapshot.maps).flat();
  const points = [...matched.values()];
  const locks = points.filter(p => p.entrance.source === 'auto-lock');
  console.log(JSON.stringify({ maps: Object.keys(snapshot.maps).length, doors: doors.length,
    keyed: doors.filter(d => d.requiresKey).length, excluded: snapshot.excluded,
    tasks: new Set(points.map(p => p.task)).size, points: matched.size,
    locks: locks.length, ordinary: matched.size - locks.length }));
}
module.exports = { audit, inferredKeys };
