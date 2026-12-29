'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuestIndex } = require('../src/quest-shot');
const { parseSubmissions, traderSubmissions, mergeSubmissions } = require('../src/quest-shot-submissions');
const { dinner } = require('../data/holiday-2026.json');
const dump = require('../data/quests-dump.json');
require('../src/quests-data').applyQuestsOverlay(dump,require('node:path').resolve(__dirname,'../data'));
const task = dump.tasks.find(t => t.id === dinner.id);
const index = buildQuestIndex([task]);
const frag = (text,x,y,confidence=.97)=>({text,confidence,box:[[x,y],[x+80,y],[x+80,y+24],[x,y+24]]});
const lines = [
  frag('1/5',1620,100),frag('上交在战局中找到的咸狗牛肉肠',100,103),
  frag('上交',100,151),frag('豌豆罐头',500,151),frag('３ ／ ５',1620,149),
  frag('上交在战局中找到的Dan Jackiel瓶装威士忌 (1/1)',100,192),
  frag('在战局中找到一罐酸黄瓜 3/3',100,240),
  frag('上交一罐酸黄瓜 2/5',100,285),
  frag('上交一罐酸黄瓜 4/3',100,315),
  frag('上交一罐酸黄瓜 2/3',100,350,.12),
  frag('奖励',100,420),frag('上交一罐酸黄瓜 2/3',100,485),
];
const selected = [{line:task.name,status:'active'}];
const matched = [{ id:task.id, status:'active' }];
const scan = ()=>traderSubmissions({index,selected,width:2560,height:1440,itemNames:dump.items,read:async()=>lines});

test('商人右栏按坐标对齐、核对分母、排除找到行和奖励，不串给未选中任务',async()=>{
  const results = await scan();
  assert.deepEqual(results.map(r=>[r.name,r.count,r.total]),[
    ['咸狗牛肉肠',1,5],['豌豆罐头',3,5],['Dan Jackiel瓶装威士忌',1,1]]);
  for (const status of ['done','failed','']) {
    assert.deepEqual(await traderSubmissions({index,selected:[{line:task.name,status}],read:assert.fail}),[]);
  }
  assert.deepEqual(parseSubmissions(task,[frag('上交咸狗牛肉肠和豌豆罐头 2/5',100,150)],dump.items),[]);
  assert.deepEqual(mergeSubmissions([],results),[]);
  assert.equal(mergeSubmissions(matched,[...results,...results]).length,3);
});

test('已接任务截图支持部分上交、整项完成、取消一行、撤销、较旧进度不倒退',async()=>{
  const {progressOf,objectiveCount,changeSubmissions,submissionUpdates,serializeByMode,loadProgressByMode} =
    await import('../renderer/common/quest-progress.js');
  const rows = await scan(), tasks = new Map([[task.id,task]]);
  const byMode = loadProgressByMode({byMode:{pve:{checked:[task.id]}}});
  const p = byMode.pve;
  const plan = () => submissionUpdates(p,tasks,matched,rows);
  const updates = plan();
  assert.equal(updates.length,3);
  rows[0].skip=true;
  const restore=changeSubmissions(p,updates);
  const values = ()=>updates.map(u=>objectiveCount(p,u.objective));
  assert.deepEqual(values(),[0,3,1]);
  assert.ok(!p.done.has(task.id));
  const saved=progressOf({byMode:serializeByMode(byMode)},'pve');
  assert.deepEqual(updates.map(u=>objectiveCount(saved,u.objective)),[0,3,1]);
  assert.equal(plan().length,1);
  restore();
  assert.deepEqual(values(),[0,0,0]);
  rows[0].skip=false;
  changeSubmissions(p,updates);
  p.objectiveSubmittedCounts.set(rows[1].objectiveId,4);
  assert.equal(plan().length,0);
  changeSubmissions(p,updates,true);
  assert.deepEqual(values(),[0,4,0]);
  assert.equal(byMode.regular.completedObjectives.size,0);
});

test('大额上交接受千位分隔，拒绝错误分母、找到数量和缺少置信度的读数',()=>{
  const money = { objectives:[{id:'cash',type:'giveItem',text:'上交卢布',count:1000000}] };
  const rows = [frag('上交卢布 30 000 / 1,000,000',100,100),frag('上交卢布 3000/10000',100,160),
    frag('在战局中找到卢布 30000/1000000 上交',100,240),
    {...frag('上交卢布 300000/1000000',100,310),confidence:undefined}];
  assert.deepEqual(parseSubmissions(money,rows).map(r=>r.count),[30000]);
});
