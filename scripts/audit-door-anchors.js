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
const { optionalObjective } = require('../renderer/common/quest-filter.js');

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

if (require.main === module) {
  const { matched } = audit();
  const doors = Object.values(snapshot.maps).flat();
  const points = [...matched.values()];
  const locks = points.filter(p => p.entrance.source === 'auto-lock');
  console.log(JSON.stringify({ maps: Object.keys(snapshot.maps).length, doors: doors.length,
    keyed: doors.filter(d => d.requiresKey).length, excluded: snapshot.excluded,
    tasks: new Set(points.map(p => p.task)).size, points: matched.size,
    locks: locks.length, ordinary: matched.size - locks.length }));
}
module.exports = { audit };
