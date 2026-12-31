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

test('三项单件上交各留一行，不猜数量。同商人同标题保留不同目标，重复截图只更新进度', () => {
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
  assert.deepEqual(needs.map(n => [n.itemId,n.remaining]), [['pack',6]]);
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
    assert.equal(result.operations.length, 1);
    assert.equal(result.operationIncomplete, 2);
    assert.deepEqual(Array.from(result.operationSources, source => source.number), [1,2,3]);
    assert.equal(result.operationSources[0].operationIndex,0);
    assert.match(result.operationSources[1].reason,/目标/);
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
