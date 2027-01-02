'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuestIndex, matchQuestLines, pickStatus } = require('../src/quest-shot');
const { characterQuestBox, characterQuests, characterTextAreas } = require('../src/quest-shot-character');
const { statusFromBadge } = require('../src/quest-shot-rows');
const { mergeSubmissions } = require('../src/quest-shot-submissions');

const task = { id: 'grenadier', name: '掷弹兵', objectives: [
  { id: 'kill', text: '使用手榴弹或者榴弹发射器消灭任意目标', type: 'shoot', count: 5 },
  { id: 'sell', text: '上交物品', type: 'giveItem', count: 3 },
] };
const line = (text, x, y) => ({ text, confidence: .98, box: [[x,y-6], [x+44,y-6], [x+44,y+6], [x,y+6]] });
const header = (name, y, status = '进行中！') => [line(name, 180, y), line(status, 634, y), line('100%', 760, y)];
function page(quest = task, status) {
  const width = 1280, height = 720, pixels = Buffer.alloc(width * height * 4);
  const lines = header(quest.name, 126, status);
  const paint = (y, color, check = false) => {
    const start = y * width * 4;
    pixels.fill(Buffer.from([...color, 255]), start, start + width * 4);
    if (check) pixels.fill(Buffer.from([235, 210, 95, 255]), start + 2000, start + 2040);
  };
  paint(126, [125,136,138]);
  const input = { width, height, pixels, lines, index: buildQuestIndex([quest]) };
  return { input, lines, paint, read: () => characterQuests(input) };
}
const gray = [46,44,42], blue = [36,30,17];

test('支线页仅保留标题、状态及整条目标色带，缺少色带时不裁剪', () => {
  const {input,paint}=page();
  const regions=()=>characterTextAreas(input.width,input.height,input.pixels);
  assert.equal(regions(),undefined);
  paint(328,gray);
  paint(399,blue,true);
  const inside=(start,end,y)=>regions().some(([x,t,w,h])=>start>=x && end<=x+w && y>=t && y<=t+h);
  assert.ok(inside(151,300,127) && inside(492,540,127));
  assert.ok(inside(186,620,328) && inside(187,590,399));
  assert.equal(inside(211,625,220),false);
});

test('角色页从同一行读状态，展开项保留击杀分数和上交蓝勾，核对后可撤销', async () => {
  assert.deepEqual(characterQuestBox(2560, 1440), { x:346, y:181, w:1326, h:1204 });
  const { input, lines, paint, read } = page();
  lines.push(line(task.objectives[0].text, 220, 328), line('４／５', 625, 330),
    line('上交物品', 360, 365), line('3/3', 620, 365));
  paint(328, gray);
  paint(365, blue, true);
  const { rows, submissions } = await read();
  const { matched } = matchQuestLines(rows, input.index);
  assert.deepEqual(rows, [{ line:task.name, status:'active' }]);
  assert.deepEqual(submissions.map(r => [r.objectiveId,r.count]), [['kill',4],['sell',3]]);
  const { loadProgressByMode, submissionUpdates, changeSubmissions, objectiveCount } = require('../renderer/common/quest-progress');
  const progress = loadProgressByMode({ byMode:{ pve:{ checked:[task.id] } } }).pve;
  const plan = () => submissionUpdates(progress,new Map([[task.id,task]]),matched,
    mergeSubmissions(matched,[...submissions,...submissions]));
  const updates = plan();
  changeSubmissions(progress,updates);
  assert.equal(plan().length,0);
  assert.deepEqual(task.objectives.map(o => objectiveCount(progress,o)),[4,3]);
  assert.equal(progress.done.size,0);
  changeSubmissions(progress,updates,true);
  assert.deepEqual(task.objectives.map(o => objectiveCount(progress,o)),[0,0]);
});

test('未交付、百分比和目标满数都不代表任务完成，拒绝奖励、灰底满数、错分母及邻行勾', async () => {
  for (const label of ['可完成','可以完成','待提交','未完成']) {
    assert.equal(statusFromBadge('任意地点 '+label),'active');
    assert.equal(pickStatus(task.name+' '+label),'active');
    const { lines, paint, read } = page(task,label);
    const kill = task.objectives[0].text;
    lines.push(line(kill+' 3/4',235,260),line(kill+' 5/5',235,300),line('上交物品 3/3',355,340),
      line(kill+' 3/5',235,380),line('任务奖励',320,410),line(kill+' 4/5',235,460));
    paint(260,gray);
    paint(300,gray,true);
    paint(340,blue);
    paint(370,blue,true);
    paint(460,gray);
    assert.deepEqual(await read(), { rows:[{line:task.name,status:'active'}], submissions:[] });
  }
  assert.equal((await page(task,'已完成').read()).rows[0].status,'done');
  assert.deepEqual((await page(task,'完成').read()).rows,[]);
});

test('只用本行标题，不把目标识别成任务，也不在跨模式、收起、同局或未确认标题时同步进度', async () => {
  const { input, lines, paint, read } = page();
  lines[0].text = '掷弹兵（PVE）';
  lines.push(line(task.name,180,300),line('上交物品 1/3',310,360));
  paint(360,gray);
  assert.deepEqual(await read(), { rows:[], submissions:[] });
  lines[0].text = '掷弹';
  input.readNames = async () => [line(task.name,180,127)];
  assert.equal((await read()).submissions[0].count,1);
  input.index = buildQuestIndex([{ ...task, sameRaid:true }]);
  assert.deepEqual((await read()).submissions,[]);
  input.index = buildQuestIndex([task]);
  paint(126,[22,22,22]);
  assert.deepEqual((await read()).submissions,[]);
  paint(126,[125,136,138]);
  lines.push(...header('未收录的任务',245));
  assert.deepEqual((await read()).submissions,[]);
});

test('化学品 - 1 按原始游戏文案和同一目标 ID 对应 220 钥匙，不能顺便填满文件夹', async () => {
  const original = require('../data/quests-dump.json').tasks.find(t => t.name === '化学品 - 1');
  const quest = structuredClone(original);
  require('../src/quest-overlay-fixes').correctQuestObjectives(quest);
  const { lines, paint, read } = page(quest);
  lines.push(line('找到任何有助于调查的物品',360,380),line('上交物品',410,420));
  paint(380,blue,true);
  paint(420,blue,true);
  const result = await read();
  assert.deepEqual(result.submissions.map(r => r.objectiveId),
    original.objectives.filter(o => ['findItem','giveItem'].includes(o.type)).map(o => o.id));
});

test('批量识别复用实时结果，跳过其他模式，核对图优先用展开了目标的一张', async () => {
  const { input, lines, paint } = page();
  lines.push(line(task.objectives[0].text+' 4/5',275,320));
  paint(320,gray);
  const main = require('node:fs').readFileSync('main.js', 'utf8').replace(/\r\n/g,'\n');
  const source = ['scanQuestFile','recognizeShotGroup'].map(name => {
    const start = main.indexOf('async function '+name+'(');
    return main.slice(start,main.indexOf('\n}',start)+2);
  }).join('\n');
  const ctx = {
    ...require('../src/quest-shot'), characterQuests, characterQuestBox, characterTextAreas, mergeSubmissions,
    settings:{}, paddleReady:true, paddleProc:true, ocrScanEntries:new Set(), appLog() {},
    scanProgressReporter: () => () => {}, ensureQuestTasks: () => [task], questItemNames:{},
    readScanImage: () => ({ isEmpty:()=>false, getSize:()=>input, toBitmap:()=>input.pixels }),
    taskEvidence: async () => ({}),
    runOcrFile(path,box,positioned) {
      assert.equal(path,'expanded');
      assert.equal(positioned,true);
      assert.deepEqual(box,characterQuestBox(input.width,input.height));
      return JSON.stringify({ lines });
    },
  };
  require('node:vm').runInNewContext(source,ctx);
  const saved = (gameMode,status) => ({ gameMode, prepared: { type:'character', operations:false,
    data:{ rows:[{line:task.name,status}], submissions:[] } } });
  const result = await ctx.recognizeShotGroup({}, { entry:'task' }, { shot: {
    mode:'character',gameMode:'pve',files:[saved('regular','done'),saved('pve','active'),{ path:'expanded' }],
  } });
  assert.equal(result.matched.length,1);
  assert.equal(result.matched[0].status,'active');
  assert.equal(result.matched[0].sourceIndex,2);
  assert.equal(result.submissions[0].count,4);
});
