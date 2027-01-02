'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyShot, classifyImage, routeShots } = require('../src/shot-classifier');

test('支线任务高亮时只读页签，无法确认时继续整屏分类', async () => {
  const width=2560, height=1440, pixels=Buffer.alloc(width*height*4);
  for (let x=210;x<=385;x+=25) pixels[(75*width+x)*4+1]=240;
  const boxes=[];
  assert.equal(await classifyImage({width,height,pixels}, box => {boxes.push(box);return '支线任务';}),'character');
  assert.equal(boxes.length,1);
  assert.ok(boxes[0].w<180 && boxes[0].h<65);
  assert.equal(await classifyImage({width,height,pixels}, box => box ? '' : JSON.stringify({text:'商人总览',lines:[]})),'traders');
});

test('角色任务页的完整表头优先于商人名计数，商人任务及商人总览仍然分开', () => {
  const header = '支线任务 行动任务 任务物品栏 商人 类型类别 任务\n地点\n状态\n进度';
  for (const names of ['医生 PRAPOR 枪匠', 'Mechanic SKIER 猎人']) {
    assert.equal(classifyShot(header + ' 进行中！' + names), 'character');
    assert.equal(classifyShot('商人 ' + names + ' 声望'), 'traders');
    assert.equal(classifyShot('商人 ' + names + ' 显示已完成 行动任务 进行中'), 'trader');
  }
});

test('藏身处只露出锁定设施时仍能自动分类，单个导航词不算', () => {
  assert.equal(classifyShot('进入 藏身处 Scav宝箱 健身区 图书馆 空气过滤单元 锁定中'), 'hideout');
  assert.equal(classifyShot('藏身处 图书馆 锁定中'), null);
});
const { directoryError, tutorialProgress, lessons } = require('../renderer/common/tutorials.js');

test('自动分类先读底栏，证据不足再读整图，没有网格不接受仓库', async () => {
  const img = { width: 1280, height: 720, pixels: Buffer.alloc(1280 * 720 * 4) };
  const calls = [];
  const type = await classifyImage(img, box => { calls.push(box); return '藏身处 工作台 医疗站'; });
  assert.equal(type, 'hideout');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].h < img.height / 5);
  assert.equal(await classifyImage(img, box => box ? '' : '任务列表'), 'character');
  assert.equal(await classifyImage(img, () => '仓库 背包'), null);
  const crop = { width: 512, height: 384 };
  assert.equal(await classifyImage(crop, () => '仓库 背包'), null);
  assert.equal(await classifyImage(crop, () => '任务列表'), 'character');
});

test('自动分类按类型保序分流，单张失败或类型不明不写入其他组', async () => {
  const files = ['商人 俄商 治疗师 机械师 声望', '仓库 口袋', '章节 主要目标', '容器', '角色 交易 藏身处', '任务名称', '任务 任务奖励', '工作台 医疗站']
    .map((text, i) => ({ name: String(i), text }));
  const batch = await routeShots(files, f => classifyShot(f.text, f.name === '3'), async (type, images) => {
    if (type === 'hideout') throw new Error('失败');
    return { mode: type, count: images.length };
  });
  assert.deepEqual(batch.results.map(r => [r.type, r.names, r.result.count]), [
    ['traders', ['0'], 1], ['stash', ['1', '3'], 2], ['story', ['2'], 1],
    ['character', ['5'], 1], ['trader', ['6'], 1],
  ]);
  assert.deepEqual(batch.skipped, ['4', '7（失败）']);
  assert.deepEqual(batch.skippedGroups, [{ names: ['4'], reason: '未识别出截图类型' }, { names: ['7'], reason: '失败' }]);
});

test('目录校验接受斜杠与大小写差异，拒绝父级、相似名与会话子目录', () => {
  assert.equal(directoryError('logs', 'D:\\Escape from Tarkov\\build\\Logs\\'), '');
  assert.equal(directoryError('shots', 'D:/文档/Escape from Tarkov/screenshots/'), '');
  assert.match(directoryError('shots', 'D:\\Escape from Tarkov\\'), /Screenshots/);
  assert.match(directoryError('shots', 'D:/OtherScreenshots'), /Screenshots/);
  assert.match(directoryError('logs', 'D:/Logs/log_2026.01.01_7-02-03'), /build\\Logs/);
});

test('教程可独立完成、去重、跳过全部，重看不会丢失进度', () => {
  let p = tutorialProgress([], 'setup');
  assert.equal(p.label, '教程 1/6');
  p = tutorialProgress([...p.done, '旧课程'], 'scan');
  assert.deepEqual(tutorialProgress(p.done, 'scan'), p);
  assert.equal(p.complete, false);
  const skipped = tutorialProgress(p.done, 'skip-all');
  for (const [id] of lessons) p = tutorialProgress(p.done, id);
  assert.equal(p.complete, true);
  assert.deepEqual(p, skipped);
  assert.deepEqual(tutorialProgress(p.done, 'tasks'), p);
});

test('搜索全部仅在有关键词时绕过状态、等级、地图、商人和小队筛选', async () => {
  const { filterTasks } = await import('../renderer/common/quest-filter.js');
  const tasks = [{ id: '1', name: '旧任务', level: 52 }, { id: '2', name: '其他' }];
  const opts = { query: '旧任务', doneIds: new Set(['1']), traderId: 'other', mapId: 'customs',
    checkedOnly: true, levelMax: 2, squadOnly: true, peerCheckedOnly: true, showFailed: true };
  const run = patch => filterTasks(tasks, new Map(), { ...opts, ...patch });
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ searchAll: true }), [tasks[0]]);
  assert.deepEqual(run({ searchAll: true, query: '  ' }), []);
});

test('钥匙沿用 F3 的最低购买等级与不可交易标识', async () => {
  const { keyFleaHint } = await import('../renderer/common/quest-carry-view.js');
  const { fleaAccess } = require('../src/item-demand');
  const hint = (level, item = { minFlea: 0 }) => keyFleaHint(fleaAccess(item, level, true), level);
  assert.match(hint(14), /未解锁.*15/);
  assert.equal(hint(15), '跳蚤可买');
  assert.match(hint(null), /等级未知/);
  assert.match(hint(25, { types: ['noFlea'] }), /不可交易/);
});


test('主进程混合采集仅使用已收集的文件，复用原识别器并在整批结束后释放一次', async () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const source = fs.readFileSync('main.js', 'utf8');
  new vm.Script(source);
  const start = source.indexOf('async function recognizeMixedShots(');
  const end = source.indexOf('async function recognizeShotGroup(', start);
  const seen = [];
  const context = {
    classifyImage: async (_img, read) => { const text = await read(); return classifyShot(text, text === '容器'); },
    routeShots, createTextReader: require('../src/ocr-crop-cache').createTextReader,
    currentGameMode: () => 'pve', ocrScanEntries: new Set(),
    scanProgressReporter: () => () => {}, appLog() {},
    runOcrFile: async file => file, readScanImage: async () => ({ isEmpty: () => false, getSize: () => ({}), toBitmap: () => [] }),
    previewStashShot: (_event, { mode }, batch) => seen.push(['stash', mode, batch.length]),
    scanTraderStatus: async (_event, token, file) => {
      seen.push(['traders', file.name]); return { screenshots: [file] };
    },
    recognizeShotGroup: (_event, { entry }, { shot }) => seen.push([entry, shot.mode]),
    disposeScanCapture: capture => seen.push(['released', capture.shot.files.length]),
  };
  const run = vm.runInNewContext('(' + source.slice(start, end).trim() + ')', context);
  const files = ['商人总览', '仓库 背包', '章节 主要目标', '容器', '已建造', '任务 进度', '任务奖励'].map(path => ({ name: path, path }));
  const result = await run({}, { shot: { gameMode: 'pve', files } });
  assert.deepEqual(result.skipped, []);
  assert.deepEqual(seen, [['traders', '商人总览'], ['stash', 'pve', 2], ['task', 'story'],
    ['hideout', 'hideout'], ['task', 'character'], ['task', 'trader'], ['released', 7]]);
  seen.length = 0;
  const first = { name: '已预读', path: '不可再读' }, retry = { name: '重试', path: '仓库 背包' };
  const live = { finish: async () => new Map([[first, { type: 'traders', data: { screenshots: ['cached'] } }], [retry, undefined]]) };
  const reused = await run({}, { shot: { gameMode: 'pve', files: [first, retry], live } });
  assert.deepEqual(reused.skipped, []);
  assert.equal(reused.results[0].result.screenshots[0], 'cached');
  assert.deepEqual(seen, [['stash', 'pve', 1], ['released', 2]]);
});

test('自动分类截图按时间缩写坐标名，导入的自定义名称保留', () => {
  const { shortShotName } = require('../renderer/common/mixed-review.js');
  assert.equal(shortShotName('2026-12-28[18-05]_2.91,-12.4,38.1 (9).png'), '12-28 18:05');
  assert.equal(shortShotName('仓库第一层.png'), '仓库第一层.png');
});

function mockMixedReview() {
  const { mixedReview } = require('../renderer/common/mixed-review.js');
  const doc = { createElement() {
    return { ownerDocument: doc, addEventListener(type, fn) {this[type] = fn;}, setAttribute() {}, focus() {}, scrollIntoView() {},
      classList: { add() {}, remove() {} }, append(...nodes) {
      for (const n of nodes) if (typeof n === 'object') n.parentElement = this;
    } };
  } };
  return mixedReview(doc.createElement(), () => {});
}

test('混合分类默认折叠，勾选和取消分别联动全部可选子项', () => {
  const review=mockMixedReview(), group=review.add('角色与商人',['等级','技能']);
  assert.equal(group.body.parentElement.open,false);
  const selected=[];
  group.selectAll=value=>selected.push(value);
  for(const on of [true,false]) { group.check.checked=on;group.check.change(); }
  assert.deepEqual(selected,[true,false]);
});

test('剧情没有新增时折叠且不阻塞其他组，手动补记可选，清除后不再写入', async () => {
  const review = mockMixedReview();
  const xp = review.add('角色', ['1']), story = review.add('剧情', ['2']);
  xp.check.checked = true;
  const calls = [];
  xp.apply = () => calls.push('角色');
  story.apply = () => calls.push('剧情');
  story.check.checked = true;
  story.selection(0, '无变化');
  const section = story.body.parentElement;
  assert.equal(section.open, false);
  assert.equal(story.check.disabled, true);
  assert.equal(story.check.checked, false);
  assert.equal(review.canApply(), true);
  xp.check.checked = false;
  assert.equal(review.canApply(), false);
  section.open = true;
  story.selection(1, '', true);
  assert.equal(story.check.checked, true);
  assert.equal(story.check.disabled, false);
  assert.equal(review.canApply(), true);
  section.open = false;
  assert.equal(review.canApply(), true);
  section.open = true;
  story.selection(0, '无变化', true);
  assert.equal(section.open, true);
  assert.equal(review.canApply(), false);
  xp.check.checked = true;
  await review.apply(() => {});
  assert.deepEqual(calls, ['角色']);
});

test('混合核对整批预检，部分失败后不重复应用已成功的组', async () => {
  const review = mockMixedReview();
  const first = review.add('任务', ['1']), retry = review.add('仓库', ['2']), skip = review.add('剧情', ['3']);
  let calls = 0;
  first.apply = () => { calls++; };
  retry.apply = () => false;
  skip.apply = () => assert.fail('未选择的组不应保存');
  assert.equal(review.canApply(), false);
  assert.match(review.reason(), /勾选/);
  first.check.checked = retry.check.checked = true;
  retry.valid = () => false;
  assert.match(review.reason(), /仓库/);
  assert.equal(review.options().canLocate, true);
  await assert.rejects(review.apply(() => {}), /仓库/);
  assert.equal(calls, 0);
  assert.equal(review.revealIssue(), true);
  assert.equal(retry.alert.hidden, false);
  retry.valid = () => true;
  assert.equal(review.canApply(), true);
  assert.equal(review.options().canLocate, false);
  assert.equal(retry.alert.hidden, true);
  await assert.rejects(review.apply(() => {}), /仓库/);
  retry.apply = () => true;
  await review.apply(() => {});
  assert.equal(calls, 1);
  assert.equal(review.canApply(), false);
});
