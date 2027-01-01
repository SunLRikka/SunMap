'use strict';

// 本地校验只报告差异，不把最近的物资点或出生点当成替换坐标。
const path = require('node:path');
const fs = require('node:fs');
const { trustLockKey } = require('../src/key-usage');
const { matchDoor } = require('../src/lock-rooms');
const { maps: snapshot } = require('../data/lock-rooms.json');
const { roomData } = require('../src/key-economy-data.json');
const { maps } = require('../src/maps-data').load(path.resolve(__dirname, '../data/maps-dump.json'));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/,''));
const distance = (p,q) => Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);

function audit(db) {
  const results = [], differences = [];
  for (const folder of fs.readdirSync(path.join(db,'locations'))) {
    const dir = path.join(db,'locations',folder);
    if (!fs.existsSync(path.join(dir,'base.json'))) continue;
    const base = read(path.join(dir,'base.json'));
    const data = snapshot[base._Id];
    if (!data) continue;
    const m = maps.find(m=>m.id===base._Id).detail;
    const {doors} = data;
    const locks = m.locks.filter(l=>trustLockKey(l.lockType,l.key?.name,m.key));
    const verified = new Set(doors.map(d=>matchDoor(m,d)));
    if (doors.length!==locks.length || !locks.every(l=>verified.has(l))) throw Error('需要重新核对锁点 '+m.key);
    const spawns = base.SpawnPointParams.map(s=>s.Position).filter(Boolean);
    const original = require('../data/maps-dump.json').maps.find(v=>v.id===m.id).detail;
    const loose = read(path.join(dir,'looseLoot.json'));
    const byItem = new Map(), poolPositions = [];
    for (const {template:t} of [...loose.spawnpoints,...loose.spawnpointsForced]) {
      const positions = t.IsGroupPosition ? t.GroupPositions.map(row=>row.Position) : [t.Position];
      poolPositions.push(...positions);
      for (const item of t.Items) {
        if (item.parentId) continue;
        if (!byItem.has(item._tpl)) byItem.set(item._tpl,[]);
        byItem.get(item._tpl).push(...positions);
      }
    }
    const count = predicate=>doors.filter(predicate).length;
    const boxes = new Set(doors.flatMap(d=>d.containers||[]).map(a=>a.join()));
    const distinct = new Set(doors.filter(d=>d.containers).map(d=>d.key));
    const row = {map:m.key, locks:locks.length, portal:count(d=>d.portal),trigger:count(d=>d.trigger),
      special:count(d=>d.special),original:count(d=>!d.special&&!d.centre),
      wiki:locks.filter(l=>l.wikiDetails).length, rooms:Object.keys(data.plans).length,
      withBoxes:count(d=>d.containers),keys:distinct.size,boxes:boxes.size,
      containers:original.lootContainers.length,spawns:original.spawns.length,spawnsDifferent:0,
      spawnsFar:0,dailyBossFar:0,loose:original.lootLoose.length,withoutPool:0,looseFar:0};
    for (const {position:p,zoneName,categories} of original.spawns) {
      const nearest = Math.min(...spawns.map(q=>distance(p,q)));
      if (nearest>=.02) row.spawnsDifferent++;
      if (nearest>5) {
        row.spawnsFar++;
        if (zoneName?.startsWith('daily-boss:')) row.dailyBossFar++;
        differences.push({map:m.key,field:'spawns',zoneName,categories,p,nearest});
      }
    }
    for (const {items,position:p} of original.lootLoose) {
      const common = items.map(i=>byItem.get(i.id)).filter(Boolean);
      if (!common.length) row.withoutPool++;
      else if (!common.some(pool=>pool.some(q=>distance(p,q)<=5))) {
        row.looseFar++;
        differences.push({map:m.key,field:'lootLoose',p,items:items.map(i=>i.id),
          nearestPool:Math.min(...poolPositions.map(q=>distance(p,q))),
          nearest:Math.min(...common.map(pool=>Math.min(...pool.map(q=>distance(p,q)))))});
      }
    }
    results.push(row);
  }
  if (results.length!==Object.keys(snapshot).length) throw Error('SPT 主图不完整');
  const total = {map:'全部'};
  for (const row of results) for (const [k,v] of Object.entries(row)) if (k!=='map') total[k]=(total[k]||0)+v;
  return {results,differences,total,uniqueKeys:Object.keys(roomData.rooms).length,
    single:Object.values(roomData.rooms).filter(ds=>ds[0].single).length,pools:Object.keys(roomData.tables).length};
}

if (require.main === module) console.log(JSON.stringify(audit(path.resolve(process.argv[2] ||
  path.join(__dirname,'../../SPT/SPT_Runtime/SPT_Data/database'))),null,2));
module.exports={audit};
