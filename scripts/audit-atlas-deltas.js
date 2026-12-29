'use strict';

// 只核对已登记的证据，未匹配的任务点保持为空。传入 SPT 根目录时额外比对本机的物品表。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { audit } = require('./audit-door-anchors');
const { attachTaskDeltas, routeTarget } = require('../renderer/common/atlas-offset');
const snapshot = require('../data/atlas-deltas.json');
const guides = require('../data/task-guides.json').guides;
const { dump } = audit();
const spt = process.argv[2];
const forced = spt && JSON.parse(fs.readFileSync(path.join(spt,
  'SPT_Runtime/SPT_Data/database/locations/tarkovstreets/looseLoot.json'), 'utf8')).spawnpointsForced;
attachTaskDeltas(dump.tasks, snapshot);

for (const r of snapshot.records) {
  const task = dump.tasks.find(t => t.id === r.taskId);
  const objective = task.objectives.find(o => o.id === r.objectiveId);
  const matches = objective.spots.filter(p => p.atlasDelta === r);
  assert.equal(matches.length, 1, r.label);
  const phone = routeTarget(r.map, matches[0], true);
  const { shots, item, group, car, sector, sha256, box } = r.source;
  assert.equal(item, objective.item);
  const section = guides[r.taskId].guideHtml.split('data-marker="' + r.markerId + '"')[1].split('data-marker=')[0];
  assert.deepEqual(shots, [...section.matchAll(/data-shot="(\d+)"/g)].map(m => m[1] + '.webp'));
  for (const file of shots) assert.ok(fs.existsSync(path.join(__dirname, '../data/task-shots', file)));
  assert.match(sha256, /^[0-9a-f]{64}$/);
  for (const p of [phone, car]) assert.ok(p.x >= box[0] && p.x <= box[3] && p.z >= box[2] && p.z <= box[5]);
  assert.ok(Math.hypot(phone.x - car.x, phone.z - car.z) < 3);
  if (forced) {
    const same = p => ['x','y','z'].every(k => Math.abs(phone[k] - p[k]) < 1e-6);
    const hits = forced.filter(({ template:t }) => t.Items.some(i => i._tpl === item) && same(t.Position)
      && t.GroupPositions.some(g => g.Name === group && same(g.Position)));
    assert.equal(hits.length, 1, r.label);
  }
  console.log('PASS', task.name, r.label, group, sector, forced ? '含 SPT 刷点核对' : '本地快照核对');
}
