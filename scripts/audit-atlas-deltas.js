'use strict';
// 无 SPT 时 CI 仍能检查快照的匹配、实景图关联、车体范围与偏移，不读取任何玩家配置。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { audit } = require('./audit-door-anchors');
const { attachTaskDeltas, aligned, routeTarget } = require('../renderer/common/atlas-offset');
const snapshot = require('../data/atlas-deltas.json');
const guides = require('../data/task-guides.json').guides;
const { dump } = audit();
const spt = process.argv[2];
const forced = spt && JSON.parse(fs.readFileSync(path.join(spt,
  'SPT_Runtime/SPT_Data/database/locations/tarkovstreets/looseLoot.json'), 'utf8')).spawnpointsForced;
attachTaskDeltas(dump.tasks, snapshot);
const cars=new Set();
for (const r of snapshot.records) {
  const task = dump.tasks.find(t => t.id === r.taskId);
  const objective = task.objectives.find(o => o.id === r.objectiveId);
  const matches = objective[(r.kind || 'spot')+'s'].filter(p => p.atlasDelta === r);
  assert.equal(matches.length, 1, r.label);
  const p=matches[0], target=aligned(r.map,p);
  assert.equal(routeTarget(r.map,p,false),p);
  const { shots, item, group, car, sector, sha256, box } = r.source;
  if (item) assert.equal(item,objective.item);
  for (const file of shots || []) assert.ok(fs.existsSync(path.join(__dirname, '../data/task-shots', file)));
  if (!car) continue;
  const section = guides[r.taskId].guideHtml.split('data-marker="' + r.markerId + '"')[1].split('data-marker=')[0];
  assert.deepEqual(shots, [...section.matchAll(/data-shot="(\d+)"/g)].map(m => m[1] + '.webp'));
  assert.match(sha256, /^[0-9a-f]{64}$/);
  for (const q of [target,car]) assert.ok(q.x>=box[0] && q.x<=box[3] && q.z>=box[2] && q.z<=box[5]);
  assert.ok(Math.hypot(target.x-car.x,target.z-car.z)<3);
  const stop=routeTarget(r.map,p,true);
  assert.deepEqual({x:stop.x,y:stop.y,z:stop.z},r.approach);
  const [x,z]=r.source.axis;
  assert.ok(Math.abs((stop.x-car.x)*z-(stop.z-car.z)*x)>r.source.halfSize[0]);
  assert.ok(Math.abs(stop.y-car.y)<.4);
  cars.add(sector+':'+r.source.gameObject);
  if (forced && r.precision==='item') {
    const same = q => ['x','y','z'].every(k => Math.abs(target[k]-q[k])<1e-6);
    const hits = forced.filter(({template:t})=>t.Items.some(i=>i._tpl===item) && same(t.Position) &&
      t.GroupPositions.some(g=>g.Name===group && same(g.Position)));
    assert.equal(hits.length,1,r.label);
  }
}
assert.equal(cars.size,8);
if (spt && process.argv[3]) {
  const {inspect,checklist}=require('./quest-spatial-audit');
  const {records,results}=inspect(spt,process.argv[3]);
  const file=path.join(__dirname,'../docs/quest-spatial-audit.tsv');
  const expected=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
  if (checklist(results)!==expected) throw Error('全图核查结论已变化，请先对照新旧清单复核');
  assert.deepEqual(JSON.parse(JSON.stringify(records)),snapshot.records);
}
console.log('PASS',snapshot.records.length,'条校正，',cars.size,'辆独立救护车',spt ? '含 SPT' : '本地快照');
