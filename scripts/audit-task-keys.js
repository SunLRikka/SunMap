'use strict';

// node scripts/audit-task-keys.js [SPT_Data/database]
// 对照任务补丁合并后的开门、携带和交付。距离只用于筛出待查项，不能把最近的门直接当成任务门。
const path = require('node:path');
const assert = require('node:assert/strict');
const { audit, inferredKeys } = require('./audit-door-anchors');
const { taskKeys } = require('../tools/build-key-economy');
const { taskDemands } = require('../src/item-demand');
const { mapBringList, optionalObjective } = require('../renderer/common/quest-filter');
const locks = require('../data/task-lock-keys.json');
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

function chemicalCheck(task, database) {
  const conditions = require(path.resolve(database,'templates/quests.json'))[task.id].conditions.AvailableForFinish;
  const items = conditions.filter(c => c.isNecessary !== false);
  assert.equal(items.length,4);
  for (const c of conditions) {
    const o = task.objectives.find(o => o.id === c.id);
    assert.equal(!!o.optional,c.isNecessary === false);
    if (o.optional) continue;
    assert.equal(c.conditionType,o.type.startsWith('find') ? 'FindItem' : 'HandoverItem');
    assert.deepEqual(c.target,o.item ? [o.item] : o.itemIds);
    assert.equal(c.value,o.count);
  }
  const folder = task.objectives.find(o => o.type === 'findQuestItem');
  const loose = require(path.resolve(database,'locations/bigmap/looseLoot.json'));
  const spawns = loose.spawnpointsForced.filter(p => p.template.Items.some(i=>i._tpl === folder.item));
  assert.equal(new Set(spawns.map(p=>p.template.Id)).size,1);
  const points = spawns[0].template.GroupPositions.map(p => p.Position);
  const indexes = folder.spots.map(p=>points.findIndex(q=>dist(p,q)<.01));
  assert.deepEqual([...indexes].sort(),[0,1,2]);
  return { required:items.length, optional:conditions.length-items.length, folder:folder.spots.map((p,i)=>({
    marker:p.markerId, label:p.label, image:p.imageUrl, offset:dist(p,points[indexes[i]]) })) };
}

function auditTaskKeys(dump, maps) {
  assert.deepEqual(inferredKeys(dump), locks, '请核对携带清单自动匹配的门锁快照');
  const ids = new Map(require('../data/economy-dump.json').items.filter(i=>i.types?.includes('keys')).map(i=>[i.id,i.name]));
  const estimates = taskKeys(dump.tasks,locks,ids);
  const doors = new Map(maps.map(m=>[m.id,m.detail.locks || []]));
  const rows = [], problems = [];
  for (const t of dump.tasks) {
    const bring = mapBringList([t],null,{allMaps:true,includeObjectives:true,itemName:id=>id}).keys;
    const collected = t.objectives.filter(o=>['findItem','giveItem'].includes(o.type));
    const uses = new Set();
    for (const o of t.objectives) {
      const groups = o.requiredKeys?.length ? o.requiredKeys : o.keyPickup ? [[o.keyPickup.keyId]] : (locks[o.id] || []).map(id=>[id]);
      const points = [...(o.zones || []),...(o.spots || [])];
      for (const group of groups) for (const key of group) {
        uses.add(key);
        const nearest = Math.min(...points.flatMap(p=>(doors.get(p.map)||[]).filter(l=>l.key?.id===key).map(l=>dist(l.position,p))));
        const also = collected.filter(q=>q.item===key || q.itemIds?.includes(key)).map(q=>q.type);
        const carried = bring.some(g=>g.ids.includes(key) && g.objectiveIds.includes(o.id));
        const demand = ['regular','pve','pvps'].some(mode=>taskDemands([t],key,[],{
          mode,prestigeLevel:0,done:new Set(),completed:new Set(),submitted:{},
        }).some(r=>r.category==='key' || r.opensDoor));
        const estimated = estimates[key]?.some(r=>r.taskId===t.id);
        const row = { task:t.id, name:t.name, objective:o.id, key, keyName:ids.get(key), also, alternative:group.length>1,
          optional:optionalObjective(o), inferred:!!locks[o.id], distance:Number.isFinite(nearest) ? +nearest.toFixed(2) : null,
          carried, demand, estimated:!!estimated };
        rows.push(row);
        if (!ids.has(key) || !demand || !estimated || (!row.optional && !carried) || (also.length && nearest>30))
          problems.push(row);
      }
    }
    for (const {ids} of bring) for (const key of ids) if (!uses.has(key)) problems.push({task:t.id,key,extraCarry:true});
  }
  const exceptions = rows.filter(r=>r.distance===null || r.distance>30);
  const countTasks = list=>new Set(list.map(r=>r.task)).size;
  return { summary:{ tasks:dump.tasks.length, openingTasks:countTasks(rows), links:rows.length,
    inferredObjectives:Object.keys(locks).length, inferred:rows.filter(r=>r.inferred).length,
    alsoCollectedTasks:countTasks(rows.filter(r=>r.also.length)), distantOrMissing:exceptions.length },
    problems, exceptions, rows };
}

if (require.main === module) {
  const {dump} = audit();
  const result = auditTaskKeys(dump,require('../src/maps-data').get().maps);
  if (process.argv[2]) result.chemical = chemicalCheck(dump.tasks.find(t=>t.name==='化学品 - 1'), process.argv[2]);
  console.log(JSON.stringify(result,null,2));
  if (result.problems.length) process.exitCode=1;
}
module.exports = { auditTaskKeys, chemicalCheck };
