'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { travelSeconds, travelProfile } = require('../renderer/common/travel-time');
const { evacuationETA } = require('../src/raid-clock');

function raid(segments,speed,step=10) {
  return { shots:Array.from({length:1+segments*6}, (_,i)=>({x:i*step*speed,z:0,at:i*step*1000})) };
}
const sample = [raid(2,2),raid(1,3),raid(2,4)];

test('连续一分钟的独立赶路段跨局取中位数和分位数，同一局或不足五段不学习',()=>{
  assert.equal(travelProfile([raid(12,4)]),null);
  assert.equal(travelProfile([raid(2,4),raid(2,3)]),null);
  assert.deepEqual(travelProfile(sample),{samples:5,games:3,speed:3,slow:2,fast:4});
});

test('离散定位、反向折返、停止和异常速度不拼成赶路样本',()=>{
  const reverse=raid(4,3);
  reverse.shots.forEach((p,i)=>p.x=i%2?30:0);
  const pause=raid(1,3);
  pause.shots[3].x=pause.shots[2].x;
  assert.equal(travelProfile([raid(4,3),reverse,pause,raid(2,3,40),raid(3,7),raid(5,.5)]),null);
});

test('地图显示个人快慢区间，样本不足回退，提醒按慢侧预留时间，不能跨模式或借用到 Scav',async()=>{
  const {travelText}=await import('../renderer/common/navigation-metrics.js');
  const profile={...travelProfile(sample),mode:'pve'};
  assert.match(travelText(0,600,profile),/个人 ETA 2:30–5:00/);
  assert.match(travelText(null,600),/ETA 3:20/);
  assert.equal(travelSeconds(600,10,{speed:4,samples:2}),200);
  const map={id:'a',extracts:['pmc','scav'].map(faction=>({id:faction,faction,position:{x:600,z:0}}))};
  const s={mapId:'a',position:{x:0,z:0},gameMode:'pve',travelProfile:profile};
  assert.equal(evacuationETA(s,map,0),300);
  assert.equal(evacuationETA({...s,gameMode:'regular'},map,0),200);
  assert.equal(evacuationETA({...s,raidRole:'scav'},map,0),200);
});

test('撤离提醒采用当前地图慢侧速度，其他地图回退同模式个人估时', () => {
  const map = {id:'woods',extracts:[{id:'exit',faction:'pmc',position:{x:600,z:0}}]};
  const state = {mapId:map.id,position:{x:0,z:0},gameMode:'pve',
    travelProfile:{mode:'pve',samples:9,slow:2,byMap:{woods:{samples:6,slow:3}}}};
  assert.equal(evacuationETA(state,map,0),200);
  state.mapId = map.id = 'shoreline';
  assert.equal(evacuationETA(state,map,0),300);
});
