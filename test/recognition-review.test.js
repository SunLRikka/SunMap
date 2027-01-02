'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const shell = require('../renderer/common/recognition-shell');

// 只执行对应入口，IPC、窗口和 OCR 全由合成批次代替。
function functions(file, names) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  return new vm.Script(names.map(name => {
    const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n'), { filename: file });
}

const main = functions('main.js', ['questShotRecognize', 'finishSingleShots', 'previewStashShot']);
const map = functions('renderer/map.js', ['qsConfirm', 'qsOptions', 'qsReviewIssue', 'qsUpdateActions',
  'qsEntryMode', 'qsEntryPending', 'qsJobEntry', 'qsTabStatus', 'qsSetStatus', 'qsApplyHideout']);

test('转后台后，前一批完成不能自动打开核对、解锁新批次或重复提交', async () => {
  const script = functions('renderer/map.js', ['qsSubmitted', 'qsMinimize', 'qsDispatch', 'qsGuard']);
  for (const tab of ['story', 'task', 'hideout', 'stash']) {
    const { context, questShot } = reviewHarness(tab);
    const gate = Promise.withResolvers();
    const entry = shell.RECOGNITION_TABS[tab].queue;
    const job = { phase:'running', finished:gate.promise };
    Object.assign(questShot, { stage:'recognizing', live:{}, captureId:'first', jobs:{get:()=>job} });
    let closes = 0;
    context.qsClose = () => { closes++; };
    context.qsOpenReview = () => assert.fail('旧任务不应弹出核对');
    script.runInNewContext(context);
    const running = context.qsSubmitted(entry);
    assert.equal(questShot.busy, true);
    await context.qsDispatch('background');
    assert.equal(closes, 1);
    assert.equal(questShot.busy, false);
    Object.assign(questShot, {busy:true, captureId:'second', waiting:{}, stage:'recognizing'});
    job.phase = 'ready';
    gate.resolve();
    await running;
    assert.equal(questShot.busy, true);
    assert.equal(questShot.captureId, 'second');
    assert.equal(closes, 1);
  }
});

test('自动分类、角色和上交估价收起与恢复沿用原批次，核对中禁止收起', async () => {
  const script = functions('renderer/map.js', ['qsOpen', 'qsMinimize', 'qsGuard', 'qsDispatch']);
  for (const tab of ['auto', 'traders', 'handover']) {
    const { context, questShot } = reviewHarness(tab);
    const dlg = { open:true, close() { this.open = false; }, show() { this.open = true; } };
    context.$ = () => dlg;
    context.qsOpeningTab = () => 'task';
    Object.assign(questShot, { stage:'recognizing', busy:true, captureId:'same' });
    script.runInNewContext(context);
    await context.qsDispatch('background');
    assert.equal(dlg.open, false);
    assert.equal(questShot.background, true);
    assert.equal(questShot.busy, true);
    Object.assign(questShot, { stage:'review', busy:false });
    context.qsUpdateActions();
    assert.equal(dlg.open, false);
    await context.qsDispatch('restore');
    assert.equal(questShot.tab, tab);
    assert.equal(questShot.stage, 'review');
    assert.equal(questShot.captureId, 'same');
    await context.qsDispatch('background');
    assert.equal(dlg.open, true);
    assert.equal(questShot.background, false);
  }
});

test('采集后切换模式，实时和普通批次均在 OCR 前释放，不生成新模式预览', async () => {
  for (const entry of ['task', 'hideout', 'stash']) for (const live of [false, true]) {
    const sender = {}, event = { sender };
    let releases = 0;
    const context = {
      questShot: { id: 'batch', mode: entry === 'task' ? 'character' : entry,
        gameMode: 'pve', files: [{ name: 'old.png' }], live },
      stashShotOwner: sender, stashPreviews: new Map(), stashResetEpochs: {}, ocrScanEntries: new Set(),
      scanProgressReporter() {}, verifyStashShotSender() {}, inventoryRequest: (_, request) => request,
      currentGameMode: () => 'regular',
      questShotStop() { context.questShot = null; releases++; },
      detachQuestShot() { const shot = context.questShot; context.questShot = null; return { shot }; },
      disposeScanCapture() { releases++; },
      recognizeShotGroup() { assert.fail('不应识别旧模式截图'); },
      stashScanTable() { assert.fail('不应生成新模式库存表'); },
    };
    main.runInNewContext(context);
    const request = { entry, mode: 'regular', captureId: 'batch', screenshotIds: ['old.png'] };
    if (entry === 'stash') await assert.rejects(context.previewStashShot(event, request), /游戏模式已切换/);
    else await assert.rejects(context.questShotRecognize(event, request), /游戏模式已切换/);
    assert.equal(releases, 1);
    assert.equal(context.questShot, null);
    assert.equal(context.ocrScanEntries.size, 0);
    assert.equal(context.stashPreviews.size, 0);
  }
});

function reviewHarness(tab) {
  const status = { textContent: '手动核对项', appendChild() {} }, banner = {};
  const state = { gameMode: 'pve', cfg: {} };
  const result = { mode: tab === 'task' ? 'character' : tab };
  const questShot = {
    tab, stage: 'review', files: [], busy: false, storyMode: 'pve', prestigeEpoch: 1,
    review: { entry: shell.RECOGNITION_TABS[tab].queue, result, mode: 'pve', prestigeEpoch: 1 },
    hideoutPreview: new Map([['workbench', 2]]), hideoutMode: 'pve',
    storyPreview: { selected: new Set(['step']) }, stashState: { canApply: true },
  };
  const context = {
    ...shell, questShot, state, prestigeEpochs: { pve: 1 }, normMode: mode => mode,
    hideoutMode: () => state.gameMode, canApplyTasks: () => true,
    $: id => id === '#qs-tab-status' ? banner : status,
    document: { createElement: () => ({}) },
    qsRenderMode: () => context.qsUpdateActions(), qsRenderResult() {},
    api: { getHideoutLevels: async () => ({ pve: { workbench: 1 } }) },
  };
  map.runInNewContext(context);
  const disabled = () => shell.footerActions(tab, 'review', context.qsOptions()).find(a => a.id === 'apply').disabled;
  return { context, questShot, state, status, banner, disabled };
}

test('藏身处采集后切换模式保留原批次，切回后才提交', async () => {
  const { context, questShot, state } = reviewHarness('hideout');
  Object.assign(questShot, { stage: 'collecting', capturing: true, files: ['first'] });
  const submitted = [];
  questShot.jobs = { get() {}, start(entry, mode) { submitted.push([entry, mode]); } };
  state.gameMode = 'regular';
  await context.qsConfirm();
  assert.deepEqual(submitted, []);
  assert.equal(questShot.capturing, true);
  assert.deepEqual(questShot.files, ['first']);
  state.gameMode = 'pve';
  await context.qsConfirm();
  assert.deepEqual(submitted, [['hideout', 'pve']]);
});

test('核对中模式变化禁用确认，切回后重验转生切点，保留选择和核对内容', async () => {
  for (const tab of ['task', 'story', 'hideout', 'stash', 'auto']) {
    const { context, state, status, disabled, questShot } = reviewHarness(tab);
    if (tab === 'auto') {
      questShot.review = null;
      questShot.mixed = { options: () => ({ canApply: true, canLocate: true }) };
    }
    assert.equal(disabled(), false, tab);
    state.gameMode = 'regular';
    assert.equal(disabled(), true, tab);
    assert.match(context.qsOptions().reviewHint, /切回/);
    await context.qsConfirm();
    state.gameMode = 'pve';
    assert.equal(disabled(), false, tab);
    if (['task', 'story', 'auto'].includes(tab)) {
      context.prestigeEpochs.pve++;
      assert.equal(disabled(), true, tab);
      assert.match(context.qsOptions().reviewHint, /转生/);
      await context.qsConfirm();
    }
    assert.equal(status.textContent, '手动核对项');
    assert.equal(questShot.stage, 'review');
  }
});

test('读取藏身处旧值期间切换模式，停止更新且不丢弃草稿', async () => {
  const { context, questShot, state, disabled } = reviewHarness('hideout');
  const pending = Promise.withResolvers();
  const writes = [];
  context.api.getHideoutLevels = () => pending.promise;
  context.api.updateHideoutLevels = mode => writes.push(mode);
  const saving = context.qsConfirm();
  state.gameMode = 'regular';
  pending.resolve({ pve: { workbench: 1 } });
  await saving;
  assert.deepEqual(writes, []);
  assert.equal(questShot.stage, 'review');
  assert.equal(questShot.hideoutPreview.get('workbench'), 2);
  assert.equal(disabled(), true);
});

test('任务和藏身处同步失败时保留手动核对内容，且允许原地更正、重试', async () => {
  for (const tab of ['task', 'hideout']) {
    const { context, questShot, status, banner, disabled } = reviewHarness(tab);
    const draft = questShot.hideoutPreview;
    const reject = async () => { throw Error('模拟写入失败'); };
    context.qsApplyMatched = context.api.updateHideoutLevels = reject;
    await context.qsConfirm();
    assert.match(banner.textContent, /模拟写入失败/);
    assert.equal(status.textContent, '手动核对项');
    assert.equal(questShot.stage, 'review');
    assert.equal(questShot.busy, false);
    if (tab === 'hideout') {
      draft.set('workbench', null);
      assert.equal(disabled(), true);
      await context.qsConfirm();
      assert.equal(questShot.stage, 'review');
      draft.set('workbench', 0);
    }
    assert.equal(disabled(), false);
    context.qsApplyMatched = async () => ({});
    context.api.updateHideoutLevels = async (mode, levels) => {
      assert.equal(mode, 'pve');
      assert.equal(levels.workbench, 0);
    };
    await context.qsConfirm();
    assert.equal(questShot.stage, 'applied');
    assert.equal(banner.hidden, true);
  }
});

const tasks = functions('renderer/map.js', ['qsApplyMatched', 'qsMatchTasks',
  'qsWriteTasks', 'qsUndo', 'qlSyncFromActive', 'qlSetTaskDone', 'setQuestChecked']);

function taskHarness() {
  const helpers = require('../renderer/common/quest-progress');
  const byMode = helpers.loadProgressByMode({ byMode: {
    pve: { checked: ['complete', 'lost'], doneSkip: ['complete'], ignored: ['active'], failed: ['resume'],
      objectiveSubmittedCounts: { item: 1 } },
    regular: { checked: ['other'], done: ['kept'] },
  } });
  const operations = [];
  const saved = [];
  const quest = { byMode, operations: {
    apply() { operations.push('apply'); return { mode: 'pve' }; },
    undo() { operations.push('undo'); },
  }, tasksById: new Map([['active', { objectives: [{ id: 'item', count: 3 }] }]]) };
  const questLine = {};
  function switchMode(mode) {
    const p = byMode[mode];
    quest.progressMode = mode;
    quest.checked = p.checked;
    Object.assign(questLine, { done: p.done, skip: p.doneSkip, ignored: p.ignored, failed: p.failed });
  }
  switchMode('pve');
  const context = {
    operationSelected:require('../renderer/common/operation-tasks').operationSelected,
    ...helpers, quest, questLine, questItemSubmission: Promise.resolve(), prestigeEpochs: {}, prestigeDone: new Set(),
    saveQuestCfg: async () => { saved.push(structuredClone(byMode)); },
    blockPrestigeTask: () => false, qgHoldFresh() {}, qlStepOf() {}, qlMarkPrereqs() {}, qlRepaintSoon() {},
    qlEnsureLines: () => [{}], inferDoneFromActive: () => new Set(['inferred']), qlEnsureGraph: () => null,
    refreshQuests() {}, questInventory: { refresh() {} }, $: () => null,
  };
  tasks.runInNewContext(context);
  const result = {
    gameMode: 'pve', mode: 'trader', operations: [{ goal: 'daily' }],
    matched: [{ id: 'complete', status: 'done' }, { id: 'lost', status: 'failed' },
      { id: 'active', status: 'active' }, { id: 'resume', status: 'active' }],
    submissions: [{ questId: 'active', objectiveId: 'item', count: 3, total: 3 }],
  };
  return { context, byMode, operations, result, saved, switchMode };
}

test('角色页只按明确任务状态写整项完成，目标满数仍保持进行中，旧图不挂回已完成任务', async () => {
  const { context, result, byMode } = taskHarness();
  const p = byMode.pve;
  p.done.add('history');
  const before = structuredClone(byMode);
  const changes = await context.qsApplyMatched({ ...result, mode:'character', operations:[],
    matched:[{ id:'history', status:'active' }, { id:'active', status:'active' }, { id:'complete', status:'done' }] });
  assert.equal(changes.doneMarked,1);
  assert.ok(p.done.has('complete') && p.done.has('history'));
  assert.ok(!p.checked.has('history'));
  assert.ok(p.checked.has('active') && !p.done.has('active') && p.completedObjectives.has('item'));
  await context.qsUndo(changes);
  assert.deepEqual(byMode,before);
});

test('任务同步和撤销各只保存一次，失败后能按原批次重试，恢复跳过、失败与上交数量', async () => {
  const { context, byMode, operations, result, saved } = taskHarness();
  const before = structuredClone(byMode);
  const persist = context.saveQuestCfg;
  let attempts = 0;
  const reject = async () => { attempts++; throw Error('保存失败'); };
  context.saveQuestCfg = reject;
  await assert.rejects(context.qsApplyMatched(result), /保存失败/);
  assert.equal(attempts, 1);
  assert.deepEqual(byMode, before);
  assert.deepEqual(operations, []);
  assert.equal(context.quest.checked, byMode.pve.checked);
  context.saveQuestCfg = persist;
  const changes = await context.qsApplyMatched(result);
  assert.equal(saved.length, 1);
  assert.equal(changes.doneMarked, 1);
  assert.equal(changes.doneAdded, 1);
  assert.equal(changes.failedMarked, 1);
  assert.deepEqual(byMode.pve.done, new Set(['complete', 'inferred']));
  assert.deepEqual(byMode.pve.failed, new Set(['lost']));
  assert.deepEqual(byMode.pve.checked, new Set(['active', 'resume']));
  assert.deepEqual(byMode.pve.completedObjectives, new Set(['item']));
  assert.equal(byMode.pve.objectiveSubmittedCounts.size, 0);
  context.saveQuestCfg = reject;
  await assert.rejects(context.qsUndo(changes), /保存失败/);
  assert.deepEqual(byMode, saved[0]);
  assert.deepEqual(operations, ['apply']);
  context.saveQuestCfg = persist;
  await context.qsUndo(changes);
  assert.equal(saved.length, 2);
  assert.deepEqual(byMode, before);
  assert.deepEqual(operations, ['apply', 'undo']);
});

test('排队期间切换游戏模式拒绝提交，保存期间切换仅恢复原模式且保留并行改动', async () => {
  for (const undo of [false, true]) {
    const { context, byMode, result, switchMode, operations } = taskHarness();
    const changes = undo && await context.qsApplyMatched(result);
    const run = () => undo ? context.qsUndo(changes) : context.qsApplyMatched(result);
    const before = structuredClone(byMode);
    const queued = run();
    switchMode('regular');
    await assert.rejects(queued, /游戏模式/);
    assert.deepEqual(byMode, before);
    switchMode('pve');
    const saving = Promise.withResolvers();
    context.saveQuestCfg = () => saving.promise;
    const writing = run();
    await Promise.resolve();
    assert.notDeepEqual(byMode, before);
    switchMode('regular');
    byMode.pve.checked.add('manual');
    before.pve.checked.add('manual');
    saving.reject(Error('保存失败'));
    await assert.rejects(writing, /保存失败/);
    assert.deepEqual(byMode, before);
    assert.deepEqual(operations, undo ? ['apply'] : []);
  }
});

test('截图完成任务时同步保存互斥任务，撤销恢复原来的勾选', async () => {
  const { context, result, byMode, saved } = taskHarness();
  context.quest.tasksById.set('peer', {});
  context.quest.tasksById.set('complete', {});
  context.quest.conflicts = { complete: ['peer'] };
  byMode.pve.checked.add('peer');
  const before = structuredClone(byMode);
  const changes = await context.qsApplyMatched(result);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].pve.checked.has('peer'), false);
  assert.equal(saved[0].pve.conflictFailed.has('peer'), true);
  await context.qsUndo(changes);
  assert.deepEqual(byMode, before);
});

test('同步后日志把重接的任务标为完成，撤销和写入失败都不能再挂回失败或忽略', async () => {
  for (const undo of [true, false]) {
    const { context, result, byMode } = taskHarness();
    const p = byMode.pve;
    function finish() {
      for (const id of ['active', 'resume']) {
        p.checked.delete(id);
        p.done.add(id);
      }
    }
    if (undo) {
      const changes = await context.qsApplyMatched(result);
      finish();
      await context.qsUndo(changes);
    } else {
      context.saveQuestCfg = async () => { finish(); throw Error('保存失败'); };
      await assert.rejects(context.qsApplyMatched(result), /保存失败/);
    }
    assert.deepEqual(p.done, new Set(['active', 'resume']));
    assert.deepEqual(p.checked, new Set(['complete', 'lost']));
    assert.deepEqual(p.completedObjectives, new Set(['item']));
    assert.equal(p.failed.size, 0);
    assert.equal(p.ignored.size, 0);
  }
});

test('保存期间转生，失败回调不把旧进度写回新角色', async () => {
  const { context, result, byMode } = taskHarness();
  context.saveQuestCfg = async () => {
    context.prestigeEpochs.pve = 1;
    for (const collection of Object.values(byMode.pve)) collection.clear?.();
    throw Error('已转生');
  };
  await assert.rejects(context.qsApplyMatched(result), /已转生/);
  for (const collection of Object.values(byMode.pve)) if (collection?.clear) assert.equal(collection.size, 0);
});

test('行动任务写入失败时还原普通任务，非截图入口的任务线推断仍会保存', async () => {
  const { context, result, byMode, saved } = taskHarness();
  const before = structuredClone(byMode);
  context.quest.operations.apply = () => { throw Error('行动任务保存失败'); };
  await assert.rejects(context.qsApplyMatched(result), /行动任务保存失败/);
  assert.equal(saved.length, 2);
  assert.deepEqual(saved.at(-1), before);
  assert.deepEqual(byMode, before);
  assert.equal(context.qlSyncFromActive(), true);
  assert.equal(saved.length, 3);
});

test('普通任务保存后切模式，不向当前角色写行动任务，原模式可重试', async () => {
  const { context, result, byMode, saved, switchMode, operations } = taskHarness();
  const before = structuredClone(byMode);
  const persist = context.saveQuestCfg;
  context.saveQuestCfg = async () => { await persist(); switchMode('regular'); };
  await assert.rejects(context.qsApplyMatched(result), /切回/);
  assert.deepEqual(saved.at(-1), before);
  assert.deepEqual(byMode, before);
  assert.deepEqual(operations, []);
  switchMode('pve');
  context.saveQuestCfg = persist;
  await context.qsApplyMatched(result);
  assert.deepEqual(operations, ['apply']);
});

test('行动任务撤销失败时保留已同步的整批进度，再次撤销能恢复原档', async () => {
  const { context, result, byMode, saved } = taskHarness();
  const before = structuredClone(byMode);
  const changes = await context.qsApplyMatched(result);
  const undo = context.quest.operations.undo;
  context.quest.operations.undo = () => { throw Error('行动任务撤销失败'); };
  await assert.rejects(context.qsUndo(changes), /行动任务撤销失败/);
  assert.deepEqual(saved.at(-1), saved[0]);
  assert.deepEqual(byMode, saved[0]);
  context.quest.operations.undo = undo;
  await context.qsUndo(changes);
  assert.deepEqual(byMode, before);
});

test('任务核对可只同步勾选行，取消的目标数量和自动推断的前置不变，撤销只覆盖本次', async () => {
  const { context, byMode, result } = taskHarness();
  const before = structuredClone(byMode);
  result.matched.find(m => m.id === 'active').skip = true;
  result.matched.push({ id:'inferred', status:'done', skip:true });
  const edits = await context.qsApplyMatched(result);
  assert.equal(byMode.pve.ignored.has('active'),true);
  assert.equal(byMode.pve.checked.has('active'),false);
  assert.equal(byMode.pve.done.has('inferred'),false);
  assert.equal(byMode.pve.done.has('complete'),true);
  assert.equal(edits.submissions.length,0);
  await context.qsUndo(edits);
  assert.deepEqual(byMode,before);
});
