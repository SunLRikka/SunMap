'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { shotTime, segmentBlocker, buildWalkEvidence, candidatePaths } = require('../src/walk-evidence');
const { collect } = require('../tools/walk-evidence');

test('原始截图时间只在文件名所在分钟附近可信，连续观察也必须通过速度和高度约束', () => {
  const t = new Date(2026,0,1,12).getTime();
  assert.equal(shotTime('2026-01-01[12-00]_x.png', t+44000), t+44000);
  for (const seconds of [-10,63,86400]) assert.equal(shotTime('2026-01-01[12-00]_x.png',t+seconds*1000),null);
  const a = {x:0,z:0,y:1,ts:0,floor:'f1'}, b = {...a,x:4,ts:2000};
  assert.equal(segmentBlocker(a,b),null);
  for (const [override,why] of [[{ts:6000},'gap'],[{ts:0},'gap'],[{floor:'f2'},'layer'],
    [{y:4},'layer'],[{x:10},'jump'],[{ts:300},'jump'],[{x:0},'still']]) {
    assert.equal(segmentBlocker(a,{...b,...override}),why);
  }
});

test('重连与换层不能拼接，保留真实端点，断路和超时绕路不能补直线', () => {
  const detail = {id:'map',key:'m',layers:[{name:'upper',extents:[{height:[4,10]}]}]};
  const points = [0,1,2,3,4,5,6,7].map(x=>({x,z:0,y:x===2 ? 6 : 1,ts:1000*x}));
  const first = { identity:'private', map:'m', start:0, points };
  const second = { ...first, start:8000, points:[{...points[0],ts:9000}] };
  const report = buildWalkEvidence([first,second],()=>detail,()=>(a,b)=>
    a.x===4 ? null : [a,{x:a.x+.5,z:a.x===6 ? 20 : .4,y:1},b]);
  assert.equal(report.stats.raids,1);
  assert.equal(report.stats.parts,2);
  assert.equal(report.stats.unverified,2);
  assert.equal(report.stats.layer,2);
  const list = Array.from(candidatePaths(report,{mapId:'map'}));
  assert.deepEqual(list.map(p=>p.points[0].x),[0,3,5]);
  assert.ok(list.every(p=>p.inferred && p.points.length===3));
  assert.equal(Array.from(candidatePaths(report,{mapId:'other'})).length,0);
  assert.doesNotMatch(JSON.stringify(report),/private|\.png/);
});

test('增量采集只读文件名和日志，游戏清理旧截图后仍可续采，二次运行无重复', t => {
  const root = fs.mkdtempSync(path.resolve(__dirname,'../tmp-walk-test-'));
  const logs = path.join(root,'logs'), shots = path.join(root,'shots'), out = path.join(root,'out');
  const folder = path.join(logs,'log_2026.01.01_9-59-01_1.0');
  fs.mkdirSync(folder,{recursive:true});
  fs.mkdirSync(shots);
  const log = path.join(folder,'test application_000.log');
  t.after(() => {
    for (const dir of [out,shots,folder,logs,root]) {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir,name));
      fs.rmdirSync(dir);
    }
  });
  const event = (second,msg) => '2026-01-01 10:00:'+String(second).padStart(2,'0')+'.000|application|'+msg+'\n';
  fs.writeFileSync(log,event(1,'scene preset path:maps/factory_day_preset.bundle')+
    event(2,'TRACE-NetworkGameCreate Location: factory4_day Sid: private_session_100')+event(3,'GameStarted:'));
  function shot(seconds) {
    const file=path.join(shots,'2026-01-01[10-00]_'+seconds+'.02, 1.75, 49.47_0.01518, 0.90924, -0.03197, 0.41476_15.47.png');
    fs.writeFileSync(file,'private-no-image');
    const date = new Date(2026,0,1,10,0,seconds);
    fs.utimesSync(file,date,date);
    return file;
  }
  const old = shot(4);
  const run = () => collect({logs,shots,out});
  assert.equal(run().points,1);
  assert.equal(fs.readFileSync(old,'utf8'),'private-no-image');
  fs.unlinkSync(old);
  shot(7);
  shot(11);
  fs.appendFileSync(log,event(10,'GameEnded'));
  const next = run();
  assert.deepEqual([next.changedLogs,next.newShots,next.points,next.unassigned],[1,2,2,1]);
  assert.deepEqual(run(),{...next,changedLogs:0,newShots:0});
  for (const file of ['walks.json','cache.json']) {
    assert.doesNotMatch(fs.readFileSync(path.join(out,file),'utf8'),/private|\.png|application_|\.log/);
  }
});
