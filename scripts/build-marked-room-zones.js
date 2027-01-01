'use strict';

// node scripts/build-marked-room-zones.js ../SPT output/quest-check/scenes.json [--check]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const id='6a88255e8636c03a2d09ba37';
const task=require('../data/quests-overlay.json').tasks.find(t=>t.id===id);
const maps=require('../data/quests-dump.json').maps;
const options=require('../data/task-briefs.json').keyOptions[id];
const locations={reserve:'rezervbase','streets-of-tarkov':'tarkovstreets',customs:'bigmap'};
const conditions=read(path.join(process.argv[2],'SPT_Runtime/SPT_Data/database/templates/quests.json'))[id].conditions.AvailableForFinish;
const scenes=read(process.argv[3]);
const output={};
// 补录目标编号和场景条件编号不同。以任务条件的 zoneIds、地图和放置触发盒同时命中为准。
for (const o of task.objectives) {
  const [map]=o.maps;
  const area=locations[maps[map].key];
  const boxes=c=>scenes.filter(s=>s.map===area && s.kind==='PlaceItemTrigger' && c.zoneIds?.includes(s.tag));
  const matches=conditions.filter(c=>c.conditionType==='LeaveItemAtLocation' && boxes(c).length);
  assert.equal(matches.length,1);
  const [c]=matches;
  assert.equal(c.target.length,1);
  assert.equal(c.value,1);
  const zones=boxes(c);
  assert.equal(zones.length,options[map].length);
  output[o.id]={map,condition:c.id,item:c.target[0],original:o.zones.map(p=>[p.x,p.y,p.z]),
    zones:zones.map(({point,corners,gameObject,level,tag})=>{
      assert.equal(corners.length,8);
      const [bottom,top]=[...new Set(corners.map(p=>p.y))].sort((a,b)=>a-b);
      assert.ok(Math.abs((bottom+top)/2-point.y)<.001 && top>bottom);
      return {...point,top,bottom,outline:corners.slice(0,4).map(p=>[p.x,p.z]),gameObject,level,tag};
    })};
}
assert.equal(Object.keys(output).length,3);
const file=path.join(__dirname,'../src/marked-room-zones.json');
if (process.argv.includes('--check')) assert.deepEqual(read(file),output);
else fs.writeFileSync(file,JSON.stringify(output,null,2)+'\n');
console.log(Object.values(output).map(o=>o.zones.length));
