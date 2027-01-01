'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { audit } = require('../scripts/audit-door-anchors');
const { auditTaskKeys } = require('../scripts/audit-task-keys');
const { mapBringList } = require('../renderer/common/quest-filter');
const { dump } = audit();
const maps = require('../src/maps-data').get().maps;
const byName = name=>dump.tasks.find(t=>t.name===name);

test('化学品第一阶段四个必做和一个可选，取件、交付都无需开 220 房', () => {
  const task=byName('化学品 - 1');
  const required=task.objectives.filter(o=>!o.optional);
  assert.deepEqual(required.map(o=>o.type).sort(),['findItem','findQuestItem','giveItem','giveQuestItem']);
  assert.deepEqual(task.objectives.filter(o=>o.optional).map(o=>o.type),['visit']);
  for (const o of required) {
    assert.match(o.text,o.type.includes('QuestItem')?/0013/:/220/);
    assert.equal(o.requiredKeys?.length||0,0);
  }
  const folder=required.find(o=>o.type==='findQuestItem');
  assert.match(folder.text,/三处随机刷新一处/);
  assert.deepEqual(folder.spots.map(p=>[p.label,p.x,p.y,p.z,p.imageUrl.split('/').pop()]),[
    ['左侧打包石料下方',498.55,5.64,-141.5,'202609140556193427.webp'],
    ['右侧箱子下方',487.27,5.64,-138.62,'202609140556221052.webp'],
    ['右侧箱子与车厢的缝隙',485.9,5.64,-140.59,'202609140556247390.webp'],
  ]);
  assert.ok(folder.spots.every(p=>p.locationHint===p.label && !p.entrancePoint?.keyId));
  const bring=t=>mapBringList([t],folder.spots[0].map,{itemName:id=>id,includeObjectives:true}).keys;
  assert.deepEqual(bring(task),[]);
  assert.deepEqual(bring(byName('化学品 - 2')).flatMap(k=>k.ids),required.find(o=>o.type==='giveItem').itemIds);
});

test('金色失物两项目标共用 303 钥匙，室内放置目标命中 303 室门锁', () => {
  const task=byName('金色失物');
  const plant=task.objectives.find(o=>o.type==='plantItem');
  assert.deepEqual(plant.requiredKeys,[['593aa4be86f77457f56379f8']]);
  assert.deepEqual(plant.requiredKeys,task.objectives.find(o=>o.type==='findQuestItem').requiredKeys);
  assert.equal(plant.zones[0].entrancePoint.keyId,plant.requiredKeys[0][0]);
});

test('光之暗面按场景判定区补齐六间符号房，同图任意一间只需一份材料和一把对应钥匙', () => {
  const t=byName('逐光而行 - 光之暗面');
  assert.deepEqual(t.objectives.map(o=>o.zones.length),[3,2,1]);
  for (const o of t.objectives) {
    assert.equal(o.type,'plantItem');
    assert.deepEqual(new Set(o.zones.map(p=>p.entrancePoint?.keyId)),new Set(o.requiredKeys[0]));
    assert.ok(o.zones.every(p=>p.top>p.y && p.bottom<p.y && p.y>-20 && p.outline.length===4));
    const pack=mapBringList([t],o.maps[0],{itemName:id=>id});
    assert.deepEqual(pack.keys.map(k=>k.ids),o.requiredKeys);
    assert.deepEqual(pack.items.map(i=>[i.id,i.count]),[['6389c8c5dbfd5e4b95197e6b',1]]);
  }
  const changed=structuredClone(require('../data/quests-overlay.json').tasks.find(q=>q.id===t.id));
  changed.objectives[0].zones[0].y=-8;
  require('../src/quest-overlay-fixes').correctQuestObjectives(changed);
  assert.deepEqual(changed.objectives[0].zones.map(p=>p.y),[-8]);
});

test('全任务比对门锁、携带、钥匙用途和估价，区分单纯上交与兼需开门', () => {
  const {summary,problems,rows,exceptions}=auditTaskKeys(dump,maps);
  assert.deepEqual(problems,[]);
  assert.ok(summary.openingTasks>60 && summary.inferred>10);
  assert.ok(rows.some(r=>r.name==='背景调查' && r.also.includes('findItem') && r.carried));
  assert.ok(!rows.some(r=>r.name==='化学品 - 1'));
  assert.ok(rows.some(r=>r.name==='化学品 - 2'));
  assert.deepEqual(exceptions,[]);
});
