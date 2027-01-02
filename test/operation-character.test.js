'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ops = require('../src/operation-shot');
const { classifyImage } = require('../src/shot-classifier');
const { mergeOperations, operationNeeds, canApplyTasks } = require('../renderer/common/operation-tasks');
const portraits = require('../src/operation-portraits.json');
const takenAt = Date.UTC(2026, 11, 30, 15);

function frame(scale = 1, selected = true) {
  const width = 2560 * scale, height = 1440 * scale;
  const pixels = Buffer.alloc(width * height * 4);
  function fill(x, y, w, h, color) {
    const i = (x, y) => 4 * (Math.floor(y * scale) * width + Math.floor(x * scale));
    for (let yy = y; yy < y + h; yy++) pixels.fill(color, i(x, yy), i(x + w, yy));
  }
  fill(selected ? 430 : 206, 69, 200, 40, 210);
  portraits.skier.forEach((gray, i) => fill(66 + i % 8 * 15, 605 + Math.floor(i / 8) * 15, 15, 15, gray));
  return { width, height, pixels };
}

// 角色页滚动后展开行可能无高亮，上一条也可能同名且倒计时不同。
function expanded(scale = 1, clock = '3天00:38:13', badge = '进行中！') {
  const at = (text, x, y, confidence = .97) => ({
    text, confidence, box: [[-30,-12],[30,-12],[30,12],[-30,12]].map(([a,b]) => [(x+a)*scale,(y+b)*scale]),
  });
  return [
    at('支线任务',310,88), at('行动任务',538,88), at('寻物上交',410,528), at('进行中',1314,507),
    at('23:07:01',1320,550), at('寻物上交',410,665), at('任意地点',1120,665), at(badge,1314,644),
    at(clock,1320,688), at('描述里也有 普通任务',850,801), at('目标',125,1017), at('W',435,1067,.41),
    at('4/11',1302,1066), at('上交在战局中找到或合成的物品："马宝路香烟"',741,1068),
    at('奖励',123,1133), at('经验',320,1188), at('寻物上交',410,1300), at('23:07:01',1320,1322),
  ];
}

test('列表能同时读取多条已接任务，不用邻行时钟和模糊头像补卡', () => {
  for (const scale of [1, .75, .5]) {
    const img = frame(scale);
    const lines = expanded(scale);
    const shift = (line, text, dy) => ({...line, text, box:line.box.map(([x,y])=>[x,y+dy*scale])});
    lines.push(shift(lines[6], '海关', -137));
    // 第一行只有文字没有头像，不得按下方商人补录。
    assert.equal(ops.parseOperationPage({ ...img, lines, takenAt }).length, 1);
    const stride = img.width * 4;
    img.pixels.copy(img.pixels, stride * Math.floor(468*scale), stride * Math.floor(605*scale), stride * Math.floor(725*scale));
    const read = values => ops.parseOperationPage({ ...img, lines:values, takenAt });
    const result = read(lines);
    assert.equal(result.length, 2);
    assert.equal(result[0].goal.endsWith('4/11'), true);
    assert.deepEqual(result[1], {title:'寻物上交', location:'海关', goal:'', trader:'滑雪者', summaryOnly:true,
      kind:'daily', takenAt, expiresAt:takenAt+83221000});
    assert.equal(read(lines.filter(r=>r.text !== '进行中')).length, 1);
    assert.equal(read(lines.filter(r=>r.text !== '行动任务'))[0].incomplete, true);
    const collapsed = read(lines.filter(r=>r.text !== '目标'));
    assert.equal(collapsed.filter(r=>r.summaryOnly).length, 2);
    assert.equal(canApplyTasks({operations:collapsed}), true);
    const collision = lines.map(r=>r.text === '海关' ? {...r,text:'任意地点'} :
      r.text === '3天00:38:13' ? {...r,text:'23:07:01'} : r);
    assert.match(read(collision).find(r=>r.incomplete).reason, /分别展开/);
  }
});

test('简卡可由商人详情补齐，先后顺序不覆盖进度、周期或小队共享', () => {
  const card = ops.parseOperationPage({...frame(), lines:expanded().slice(0,9), takenAt})[0];
  const full = {...card, goal:'上交香烟 2/11', summaryOnly:false, squadShared:true, takenAt:takenAt+1000};
  const stored = {...card, done:true, checked:false, paused:true};
  const [joined] = mergeOperations([stored], [full], takenAt+1000);
  assert.equal(joined.summaryOnly, undefined);
  assert.deepEqual([joined.done, joined.checked, joined.paused, joined.squadShared], [true,false,true,true]);
  assert.deepEqual(mergeOperations([joined],[{...card,takenAt:takenAt+2000}],takenAt+2000),[joined]);
  assert.equal(mergeOperations([], [full,card], takenAt+1000).length,1);
  assert.equal(mergeOperations([], [{...card,trader:''},{...card,location:''},{...card,skip:true}],takenAt).length,0);
  for (const diff of [{location:'海关'}, {trader:'医生'}, {expiresAt:card.expiresAt + 120000}]) {
    assert.equal(mergeOperations([card], [{...full,...diff}], takenAt+1000).length,2);
  }
  const another = {...full,goal:'上交绷带 1/3'};
  const two = mergeOperations([stored],[full,another],takenAt+1000);
  assert.deepEqual(two.map(r=>!!r.done),[true,false,false]);
  assert.equal(mergeOperations([full,another], [card], takenAt+1000).length,2);
});

test('角色行动任务按展开行取商人、状态、倒计时和目标，不借相邻行，不收奖励', () => {
  for (const scale of [1, .75, .5]) {
    const img = frame(scale);
    const parse = lines => ops.parseCharacterOperation({ ...img, lines, takenAt });
    const hit = parse(expanded(scale));
    assert.deepEqual(hit, { title:'寻物上交', location:'任意地点', trader:'滑雪者', kind:'weekly',
      goal:'上交在战局中找到或合成的物品:马宝路香烟 4/11', takenAt, expiresAt:takenAt + 261493000 });
    assert.match(parse(expanded(scale, '')).reason, /倒计时/);
    assert.deepEqual(parse(expanded(scale, '22:00:00', '准备就绪')), { skip:true });
    for (const exclude of ['目标','奖励','寻物上交']) {
      const missing = parse(expanded(scale).filter(r => r.text !== exclude));
      assert.equal(missing.incomplete, true);
      assert.ok(missing.reason.includes(exclude === '寻物上交' ? '任务名' : exclude));
    }
    assert.equal(parse(expanded(scale).filter(r => r.text !== '行动任务')), null);
  }
});

test('三项单件上交各留一行，已匹配物品默认一件。同商人同标题保留不同目标，重复截图只更新进度', () => {
  const img = frame();
  const parse = lines => ops.parseCharacterOperation({ ...img, lines, takenAt });
  const regular = parse(expanded());
  const lines = expanded(1, '23:08:12');
  const body = lines.find(l => l.text.startsWith('上交'));
  const names = ['AI-2急救组合', 'Salewa急救包', '军用绷带'];
  lines.splice(lines.indexOf(body) - 1, 2, ...names.map((name, i) => ({
    ...body, text:'上交物品：' + name, box:body.box.map(([x,y]) => [x,y+i*74]),
  })));
  const reward = lines.find(l => l.text === '奖励');
  reward.box = reward.box.map(([x,y]) => [x,y+148]);
  const daily = parse(lines.filter(l => l.text !== '经验'));
  assert.deepEqual(daily.goal.split('\n'), names.map(n => '上交物品:' + n));
  const changed = { ...regular, goal:regular.goal.replace('4/11','5/11') };
  const rows = mergeOperations([], [regular, daily, changed], takenAt);
  const fields = row => [row.trader, row.kind, row.goal, row.expiresAt];
  assert.deepEqual(rows.map(fields), [changed, daily].map(fields));
  const needs = operationNeeds(rows,{ items:{ pack:'马宝路香烟', bandage:names[2] } },takenAt);
  assert.deepEqual(needs.map(n => [n.itemId,n.remaining]), [['pack',6],['bandage',1]]);
});

test('行动任务要有选中页签和文字两项证据，支线页及仅有相似颜色的画面走常规分类', async () => {
  assert.equal(ops.operationTabSelected(frame(480 / 2560)), true);
  const hints = {};
  assert.equal(await classifyImage(frame(), () => '行动 任务', hints), 'character');
  assert.equal(hints.operationTab, true);
  const ordinary = {};
  assert.equal(await classifyImage(frame(1,false), () => '支线任务 行动任务 地点 进度', ordinary), 'character');
  assert.equal(ordinary.operationTab, undefined);
  assert.equal(await classifyImage(frame(), () => '非任务页面'), null);
});

test('自动、角色和商人入口复用行动核对，预读后关开关、跨模式、未展开均不勾普通任务', async () => {
  const source = fs.readFileSync('main.js', 'utf8').replace(/\r\n/g, '\n');
  const body = ['scanQuestFile', 'recognizeShotGroup'].map(name => {
    const start = source.indexOf('async function ' + name + '(');
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
  const img = frame(), settings = { showOperations:true };
  const ctx = { ...ops, ...require('../src/quest-shot'), ...require('../src/quest-shot-submissions'), ...require('../src/quest-shot-evidence'),
    settings, paddleReady:true, paddleProc:true, ocrScanEntries:new Set(), appLog() {}, createTextReader() {},
    scanProgressReporter: () => () => {}, ensureQuestTasks: () => [{ id:'ordinary', name:'寻物上交' }],
    readScanImage: () => ({ toBitmap: () => img.pixels }), runOcrFile: () => '行动任务',
    paddleRequest: payload => {
      const { box, file } = JSON.parse(payload);
      assert.deepEqual(box, [65,55,1610,1320]);
      return JSON.stringify({ lines:file === 'closed' ? expanded().slice(0,9) : expanded() });
    },
  };
  vm.runInNewContext(body, ctx);
  for (const type of ['auto','character','trader']) {
    const mode = type === 'auto' ? 'character' : type;
    const file = { path:'selected', w:img.width, h:img.height, takenAt, gameMode:'pve', operationTab:type !== 'auto' };
    if (type === 'auto') await classifyImage(img, () => '行动任务', file.hints = {});
    const run = (...files) => ctx.recognizeShotGroup({}, {entry:'task', mixed:type === 'auto'},
      { shot:{ mode, files, gameMode:'pve' } });
    settings.showOperations = true;
    const result = await run(file, { ...file, path:'closed' }, { ...file, gameMode:'pvp' });
    assert.equal(result.operations.length, 2);
    assert.equal(result.operations[1].summaryOnly, true);
    assert.equal(mergeOperations([], result.operations, takenAt).length, 1);
    assert.equal(result.operationIncomplete, 1);
    assert.deepEqual(Array.from(result.operationSources, source => source.number), [1,2,3]);
    assert.equal(result.operationSources[0].operationIndex,0);
    assert.equal(result.operationSources[1].operationIndex, 1);
    assert.match(result.operationSources[2].reason,/模式/);
    assert.equal(result.matched.length, 0);
    assert.equal(result.gameMode, 'pve');
    assert.equal(canApplyTasks(result), true);
    settings.showOperations = false;
    const blocked = await run({ ...file, prepared:{ type:mode, operations:true, data:{ operation:result.operations[0] } } });
    assert.equal(blocked.operationDisabled, 1);
    assert.equal(canApplyTasks(blocked), false);
  }
});

test('前台局外手动截图自动进入核对，跨档、跨转生、已打开的批次与无关画面不写入', async () => {
  const { createOperationWatch, readOperationScreen } = require('../src/operation-watch');
  const { dispatchShot } = require('../src/shot-pipeline');
  const { createScanJobs } = require('../renderer/common/ocr-scan-jobs');
  const { queueOperationReview } = require('../renderer/common/operation-tasks');
  const path = require('node:path');
  const img = frame(.5);
  const jobs = createScanJobs({ makeId:()=> 'operations' });
  const opts = { mode:'pve', foreground:true, directory:'shots', prestigeEpoch:7, isInRaid:false };
  const info = { file:'new.png', path:path.join(opts.directory,'new.png'), fileCreatedAt:Date.now() };
  const found = [];
  let valid=true, reads=0, deleted=0, run=0;
  const watch = createOperationWatch({
    eligible:()=>valid,
    readImage:async () => {
      reads++;
      return { isEmpty:()=>false, getSize:()=>img, toBitmap:()=>img.pixels, resize:()=>({toJPEG:()=>Buffer.from('jpeg')}) };
    },
    readText:async ()=>'行动任务', readLines:async ()=>expanded(.5).slice(0,9),
    log:assert.fail, publish:packet=>found.push(packet),
  });
  const dispatch = change => dispatchShot({...opts,...change}, { operations:s=>{run++;return watch(info,s);} },()=>deleted++);
  for(const change of [{popup:true},{isInRaid:true},{isAutoScreenshot:true},{foreground:false},{foreground:null}]) await dispatch(change);
  await watch({...info,file:'../new.png'},opts);
  assert.deepEqual([reads,run,deleted],[0,0,0]);
  await dispatch({});
  assert.equal(found.length,1);
  assert.equal(found[0].operations[0].summaryOnly,true);
  assert.equal(deleted,0);
  const stale = watch(info,opts);
  valid=false;
  await stale;
  assert.equal(found.length,1);
  assert.deepEqual(await readOperationScreen(frame(.5,false),assert.fail,assert.fail),[]);
  const packet=found[0];
  assert.equal(queueOperationReview(jobs,packet),true);
  await jobs.get('task').finished;
  for (const diff of [{mode:'regular'},{prestigeEpoch:8}]) assert.equal(queueOperationReview(jobs,{...packet,...diff}),false);
  assert.equal(queueOperationReview(jobs,packet),true);
  const result=jobs.get('task').result;
  assert.equal(result.images,2);
  assert.deepEqual(result.operationSources.map(s=>s.operationIndex),[0,1]);
  assert.equal(mergeOperations([],result.operations,Date.now()).length,1);
  jobs.clear('task');
  jobs.start('task','pve',()=>({mode:'story'}),'story');
  await jobs.get('task').finished;
  assert.equal(queueOperationReview(jobs,packet),false);
  assert.equal(jobs.get('task').result.mode,'story');
});
