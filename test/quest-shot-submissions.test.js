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

test('商人右栏按原目标匹配击杀数量，完成行必须同时有蓝底和对勾，不拼同局进度', async () => {
  const width=1280, height=720, pixels=Buffer.alloc(width*height*4);
  const image={width,height,pixels};
  const q={objectives:[{id:'kill',type:'shoot',text:'在海关宿舍楼区域击杀PMC',count:3},
    {id:'first',type:'mark',text:'在海岸线标记第一处交易点'},{id:'other',type:'mark',text:'在海岸线标记第二处交易点'}]};
  const lines=[frag(q.objectives[0].text,720,410),frag('2/3',1000,410),frag(q.objectives[1].text,650,450),frag(q.objectives[2].text,650,490)];
  const scan=()=>parseSubmissions(q,lines,{},image).map(r=>[r.objectiveId,r.count]);
  pixels.set([35,29,16,255],(462*width+448)*4);
  assert.deepEqual(scan(),[['kill',2]]);
  for (const y of [462,502]) for(let x=800;x<810;x++)pixels.set([255,206,72,255],(y*width+x)*4);
  assert.deepEqual(scan(),[['kill',2],['first',1]]);
  q.sameRaid=true;
  assert.deepEqual(scan(),[]);
  const { submissionUpdates,progressOf }=await import('../renderer/common/quest-progress.js');
  const update=()=>submissionUpdates(progressOf({},'pve'),new Map([['q',q]]),[{id:'q',status:'active'}],
    [{questId:'q',objectiveId:'kill',count:2,total:3}]);
  assert.equal(update().length,0);
  q.sameRaid=false;
  assert.equal(update().length,1);
});

test('无名上交行不依赖相邻顺序，齐全的钥匙按已找到的物品 ID 对齐，缺一行不推断', () => {
  const q=dump.tasks.find(t=>t.name==='救助站点');
  const width=1280,height=720,pixels=Buffer.alloc(width*height*4);
  const rows=q.objectives.slice(0,6).map((o,i)=>frag(o.text,640,400+i*35));
  for(const i of [0,2,4,5]){
    const y=412+i*35;
    pixels.set([35,29,16,255],(y*width+448)*4);
    for(let x=800;x<810;x++)pixels.set([255,206,72,255],(y*width+x)*4);
  }
  const ids=lines=>parseSubmissions(q,lines,dump.items,{width,height,pixels}).map(r=>r.objectiveId);
  assert.deepEqual(ids(rows),[0,2,4,6].map(i=>q.objectives[i].id));
  assert.deepEqual(ids(rows.slice(0,-1)),[0,2].map(i=>q.objectives[i].id));
});

test('交替显示多组找到和上交数量时，用整组物品 ID 配对', () => {
  const q=dump.tasks.find(t=>t.name==='盛装杀戮');
  const rows=q.objectives.map((o,i)=>frag(o.text+(i<2?' 0/2':' 2/2'),100,100+i*50));
  assert.deepEqual(parseSubmissions(q,rows,dump.items).map(x=>x.objectiveId),q.objectives.slice(2).map(o=>o.id));
});

test('低分短任务须独立核对右栏标题，街道 OCR 纠错仍区分第一和第二家药店', async () => {
  const eagle = dump.tasks.find(t=>t.name==='鹰眼');
  const input = {index:buildQuestIndex([eagle]),selected:[{line:'业鹰眼',status:'active'}],width:2560,height:1440};
  const read = title => async box => box[1] < 400 ? [frag(title,810,350)] : [frag(eagle.objectives[0].text+' 1/1',1130,830)];
  assert.deepEqual(await traderSubmissions({...input,read:read('其他任务')}),[]);
  assert.equal((await traderSubmissions({...input,read:read('鹰眼')}))[0].objectiveId,eagle.objectives[0].id);
  const vet = dump.tasks.find(t=>t.name==='兽医也是医');
  const street = frag('在塔科夫街区Primorskv大街找到第一家药店 1/1',100,120);
  assert.deepEqual(parseSubmissions(vet,[street]).map(r=>r.objectiveId),[vet.objectives[2].id]);
});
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
  const rollback=changeSubmissions(p,updates);
  p.objectiveSubmittedCounts.set(rows[1].objectiveId,4);
  assert.equal(plan().length,0);
  rollback();
  assert.deepEqual(values(),[0,4,0]);
  changeSubmissions(p,updates);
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
