'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { raidShotCandidate, raidHudImage, routeShots, classifyImage } = require('../src/shot-classifier');
const { dispatchShot } = require('../src/shot-pipeline');
const { createLiveShotQueue } = require('../src/live-shot-queue');

const name = '2026-12-28[10-35]_58.02, 1.75, 49.47_0, 0, 0, 1_15.47 (0).png';
const at = Date.parse('2026-12-28T10:35:15');
function frame(leg = [102, 124, 31, 255]) {
  const width = 2560, height = 1440;
  const pixels = Buffer.alloc(width * height * 4);
  for (let x = 68; x < 263; x++) {
    pixels.set([127, 111, 32, 255], (1371 * width + x) * 4);
    if (x < 180) pixels.set(leg, (1383 * width + x) * 4);
  }
  return { isEmpty: () => false, getSize: () => ({ width, height }), toBitmap: () => pixels,
    resize: () => ({ toJPEG: () => Buffer.from('preview') }) };
}

test('只接受本局开始后、文件时间和文件名一致的新坐标截图', () => {
  const start = at - 10000;
  assert.ok(raidShotCandidate(name, at, at + 20, start));
  for (const args of [[name, at, at, 0], [name, at, at, at + 1], [name, at, at + 70000, start],
    [name, at, at - 8000, start], [name, undefined, at, start], ['2026-12-28[10-35].png', at, at, start],
    [name.replace('10-35', '09-35'), at, at, start], [name.replace('58.02', '58..2'), at, at, start]]) {
    assert.equal(raidShotCandidate(...args), false);
  }
});

test('按 BGRA 双条确认红绿体力，缩放、缺条、杂色和任务列表冲突全部回退', () => {
  const image = frame();
  assert.ok(raidHudImage(image));
  assert.ok(raidHudImage(frame([14, 14, 166, 255])));
  assert.equal(raidHudImage(frame([0, 0, 0, 255])), false);
  assert.equal(raidHudImage({ getSize: () => ({ width: 1920, height: 1080 }) }), false);
  assert.equal(raidHudImage({ ...image, toBitmap: () => Buffer.alloc(10) }), false);
  const pixels = image.toBitmap();
  const i = (1383 * 2560 + 123) * 4;
  pixels[i]++;
  assert.equal(raidHudImage(image), false);
  pixels[i]--;
  pixels.fill(0, 1371 * 2560 * 4, 1372 * 2560 * 4);
  assert.equal(raidHudImage(image), false);
  const tasks = frame();
  tasks.toBitmap().fill(120, 650 * 2560 * 4, 706 * 2560 * 4);
  assert.equal(raidHudImage(tasks), false);
});

const mainPath = require.resolve('../main.js');
const source = fs.readFileSync(mainPath, 'utf8').replace(/\r\n/g, '\n');
function load(name, context) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0);
  return vm.runInNewContext('(' + source.slice(start, source.indexOf('\n}\n', start) + 2) + ')', context);
}
function setup() {
  const settings = { screenshotsPath: 'game', autoDeleteScreenshots: true };
  const questShot = { originalDir: 'game', id: '1', mode: 'auto', gameMode: 'pve', dir: 'cache', files: [] };
  const img = frame();
  const context = {
    settings, questShot, state: { raidActive: true }, raidSession: 'a', raidSeenAt: at - 10000,
    path, require: createRequire(mainPath), Date: { now: () => at + 50 },
    fs: { promises: { stat: async () => ({ mtimeMs: at }), copyFile: async () => {} } },
    mainWin: null, appLog() {}, readScanImage: async () => img,
    scanProgressReporter: () => () => {}, createTextReader: () => async () => '任务列表',
    currentGameMode: () => 'pve', createLiveShotQueue, classifyImage, routeShots, ocrScanEntries: new Set(),
    disposeScanCapture() {}, recognizeShotGroup: async (_event, _request, capture) => ({ type: capture.shot.mode }),
  };
  return { context, questShot, settings, copy: load('copyQuestShot', context) };
}

test('仅自动监听的当前战局可分流，导入、手选类型、切局、关开关均正常复制', async () => {
  for (const key of ['manual', 'task', 'inactive', 'disabled', 'switched', 'directory', 'unknown']) {
    const { context, questShot, settings, copy } = setup();
    if (key === 'task') questShot.mode = 'character';
    if (key === 'inactive') context.state.raidActive = false;
    if (key === 'disabled') settings.raidShotRouting = false;
    if (key === 'directory') settings.screenshotsPath = 'other';
    if (key === 'unknown') context.raidSession = null;
    if (key === 'switched') context.fs.promises.copyFile = async () => { context.raidSeenAt++; };
    assert.equal(await copy(questShot, name, key === 'manual' ? path.join('game', name) : null), true, key);
    assert.equal(questShot.files[0].raidHud, false, key);
  }
});

test('局内画面保留原件，实时和批量均跳过 OCR 并解释原因，同批任务及关开关后的补识别仍有效', async () => {
  const { context, questShot, settings, copy } = setup();
  const event = { sender: { isDestroyed: () => false } };
  const recognize = load('recognizeMixedShots', context);
  const live = load('liveShotAnalysis', context);
  let removed = false;
  await dispatchShot({ popup: true, isInRaid: true, hasPosition: true },
    { popup: () => copy(questShot, name) }, () => { removed = true; });
  assert.equal(removed, false);
  const hud = questShot.files[0];
  assert.ok(hud.raidHud);
  const queue = live(event, questShot);
  queue.add(hud);
  const ready = await queue.finish();
  assert.equal(ready.get(hud)?.type, 'raid-hud');
  const task = { name: 'task.png', path: 'task.png' };
  const read = context.readScanImage;
  let calls = 0;
  context.readScanImage = async file => { calls++; return read(file); };
  questShot.files.push(task);
  const result = await recognize(event, { shot: questShot });
  assert.deepEqual(result.skipped, [name]);
  assert.match(result.skippedGroups[0].reason, /本局.*保留/);
  assert.equal(result.results[0].type, 'character');
  assert.equal(calls, 1);
  settings.raidShotRouting = false;
  questShot.live = { finish: async () => ready };
  const retry = await recognize(event, { shot: questShot });
  assert.deepEqual(retry.results[0].names, [name, task.name]);
  assert.equal(calls, 3);
});
