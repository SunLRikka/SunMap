require('../renderer/common/shot-recognition-panel');
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { buildEconIndex } = require('../src/econ-index');
const { recognizeStashText, recognizeStashImage, mergeStashResults } = require('../src/stash-shot');
const { detectStashRegions, detectStashSlots, detectFoundInRaid } = require('../src/stash-shot-roi');
const { createQuestInventoryStore, taskNeedSummaryFor } = require('../src/quest-inventory');
const { stashNeedLookup, isStashContainer } = require('../src/stash-shot-needs');
const { loadStashItemIcon } = require('../src/stash-shot-icons');
const { filterHideoutNeeds, hideoutNeedsFor } = require('../src/ocr-needs');
const { recipeMode } = require('../src/game-mode');
const repo = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(repo, 'main.js'), 'utf8').replace(/\r\n/g, '\n');
const table = { a: [], b: [], c: [] };
const a = { id: 'a', name: '气体分析仪', w: 1, h: 1 }, b = { id: 'b', name: '电源线', w: 2, h: 1 }, c = { id: 'c', name: '其他分析仪', w: 1, h: 2 };
const byText = new Map([['气体分析仪', [a, a]], ['分析仪', [a, c]], ['电源线', [b]], ['卢布', [{ id: 'money', name: '卢布' }]]]);

test('OCR 行匹配：重复格累加、堆叠明示数量、拒绝模糊/重名和非任务物品', () => {
  const result = recognizeStashText('气体分析仪\n气体分析仪\n电源线 × 3\n分析仪\n气体\n卢布\n50/60\n电源线 × 0', byText, table);
  assert.deepEqual(result.matched.map(({ itemId, count }) => [itemId, count]), [['a', 2], ['b', 3]]);
  assert.deepEqual(result.unresolved.map(row => row.reason), ['重名', '未识别', '未识别', '未识别']);
});

test('本地实际 PaddleOCR 合成截图输出回归：仓库物品中文名、重复格、乘号、字母数字混排', () => {
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const requirements = require('../data/requirements-dump.json').modes.regular;
  // 2026-12-11：仓库网格合成截图由内置 PaddleOCR 实测输出如下。
  const sample = '气体分析仪\n气体分析仪\n盐水溶液\n电源线×3\nZB-014钥匙\n仓库\n';
  const result = recognizeStashText(sample, byText, requirements);
  assert.deepEqual(result.matched.map(({ name, count }) => [name, count]), [
    ['气体分析仪', 2], ['盐水溶液', 1], ['电源线', 3], ['ZB-014钥匙', 1],
  ]);
});

// Build a small synthetic inventory inside a full-size game image. Actual
// geometry detection is exercised, including a rotated multi-cell item.
function gridImage(cols = 4, rows = 2) {
  const width = 2560, height = 1440, pixels = Buffer.alloc(width * height * 4);
  const x = 691, y = 145, cell = 84;
  const set = (xx, yy, [r, g, b]) => {
    const at = (yy * width + xx) * 4;
    pixels[at] = b; pixels[at + 1] = g; pixels[at + 2] = r; pixels[at + 3] = 255;
  };
  const horizontal = (from, to, yy, color) => { for (let xx = from; xx <= to; xx++) set(xx, yy, color); };
  const vertical = (from, to, xx, color) => { for (let yy = from; yy <= to; yy++) set(xx, yy, color); };
  const gold = [231, 201, 97], blue = [73, 81, 84];
  const left = x - 6, right = x + cols * cell + 5, top = y - 35, bottom = y + rows * cell + 6;
  for (const yy of [top, bottom]) horizontal(left, right, yy, gold);
  for (const xx of [left, right]) vertical(top, bottom, xx, gold);
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cols === 4 && r === 1 && c === 2) continue; // the rotated 1×2 power cord
      horizontal(x + c * cell, x + (c + 1) * cell - 1, y + r * cell, blue);
    }
  }
  for (let c = 0; c <= cols; c++) vertical(y, y + rows * cell, x + c * cell, blue);
  return { width, height, pixels, x, y, cell, cols, rows };
}

function mockOCR(image, box, labels) {
  const c = Math.floor((box.x - image.x + 2) / image.cell);
  const r = Math.round((box.y - image.y) / image.cell);
  assert.ok(c >= 0 && c < image.cols && r >= 0 && r < image.rows);
  assert.ok(box.x + box.w <= image.x + image.cols * image.cell + 2);
  assert.ok(box.y + box.h <= image.y + image.rows * image.cell);
  return labels[`${c},${r}`] || '';
}
const sampleLabels = { '0,0': '气体分析仪', '1,0': '气体分析仪', '2,0': '电源线×3' };

test('仓库赛季文件按中文短名和完整季号区分，不能用第一赛季的同名文件补缺', () => {
  const { itemsForLabel } = require('../src/stash-shot');
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  for (const label of ['项目S1','测试S1','蓝图S1','员工S1','医疗S1','技术S1','项目S2','员工S2','医疗S2']) {
    const matches = itemsForLabel(byText, label);
    assert.equal(matches.length, 1, label);
    assert.ok(matches[0].nameEn.endsWith('(Season ' + label.at(-1) + ')'), label);
  }
  assert.deepEqual(itemsForLabel(byText,'员工S3'), []);
  assert.deepEqual(itemsForLabel(byText,'员工S20'), []);
});

test('仓库格内的非堆叠物品不会因 OCR 误读乘号而放大数量', async () => {
  const image = gridImage();
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const taskItems = require('../data/requirements-dump.json').modes.regular;
  const result = await recognizeStashImage({ ...image, byText, taskItems,
    ocrBox: async box => mockOCR(image, box, { '2,0': '电源线×999999' }) });
  assert.deepEqual(result.matched.map(r => [r.name,r.count]), [['电源线',1]]);
  assert.equal(result.occurrences[0].count, 1);
});

test('同名弹药包按可信的分母选唯一包装，一包不能误记成一百发散弹', async () => {
  const image = gridImage();
  const candidates = ['a', 'b', 'c'].map((id, i) => ({ id, w: 1, h: 1,
    types: [i ? 'ammoBox' : 'ammo'], name: i ? '弹药包（' + (50*i) + '发装）' : '散弹' }));
  const run = (text, confidence = .99) => recognizeStashImage({ ...image, taskItems: table,
    byText: new Map([['m856a1', candidates], ['M856A1', candidates]]),
    ocrBox: async (box, counter) => counter ? [{ text, confidence }] : mockOCR(image, box, { '0,0': 'M856A1' }) });
  assert.deepEqual((await run('100/100')).matched.map(i => [i.itemId, i.count]), [['c', 1]]);
  assert.deepEqual((await run('1/50')).matched.map(i => [i.itemId, i.count]), [['b', 1]]);
  for (const result of [await run('100/100', .5), await run('80/50'), await run('40/40')]) {
    assert.equal(result.matched.length, 0);
    assert.equal(result.unresolved.length, 1);
  }
});

test('仓库耐久只读物品底栏的完整可信分数，弹药和弹匣容量不作耐久', () => {
  const { readCondition, hasConditionCounter } = require('../src/stash-condition');
  const line = (text, confidence = .99) => ({ text, confidence });
  assert.deepEqual(readCondition([line('1476 / 1800')]), { current: 1476, max: 1800 });
  assert.deepEqual(readCondition([line('0／40')]), { current: 0, max: 40 });
  for (const bad of [[], [line('5/5', .5)], [line('1/8'), line('2/8')], [{ text:'1/8' }],
    ...['9/8','0/0','8','+2/8','2/80x','1/8/8','1/100000'].map(text => [line(text)])]) {
    assert.equal(readCondition(bad), undefined);
  }
  const image = { width: 40, pixels: Buffer.alloc(40 * 20 * 4) };
  const crop = { x: 0, y: 0, w: 40, h: 20 };
  assert.equal(hasConditionCounter(image, crop, {}), false);
  image.pixels.fill(Buffer.from([0, 56, 234, 255]));
  assert.equal(hasConditionCounter(image, crop, {}), true);
  image.pixels.fill(0);
  image.pixels.fill(218, 0, 24 * 4);
  assert.equal(hasConditionCounter(image, crop, {}), false);
  image.pixels.fill(218, 0, 130 * 4);
  assert.equal(hasConditionCounter(image, crop, {}), true);
  for (const item of [{ types:['ammo'] }, { types:['ammoBox'] }, { propsType:'ItemPropertiesMagazine' }]) {
    assert.equal(hasConditionCounter(image, crop, item), false);
  }
});

test('同名药品按瓶记耐久，核对仍为一行，缺少读数不继承邻格', async () => {
  const image = gridImage();
  const byText = new Map([['布洛芬', [{ ...a, name:'布洛芬', types:['meds'] }]]]);
  const labels = { '0,0':'布洛芬', '1,0':'布洛芬', '3,0':'布洛芬', '0,1':'布洛芬' };
  for (const col of [0, 1, 3]) {
    const end = image.x + image.cell * (col + 1);
    for (let y = image.y + 70; y < image.y + 77; y++) for (let x = end - 20; x < end - 4; x++) {
      image.pixels.set([0, 55, 220, 255], (y * image.width + x) * 4);
    }
  }
  const counters = [];
  const result = await recognizeStashImage({ ...image, byText, taskItems:table, ocrBox: async (box, counter) => {
    if (!counter) return mockOCR(image, box, labels);
    assert.ok(box.y >= image.y + image.cell * .7 && box.y + box.h <= image.y + image.cell);
    counters.push(Math.floor((box.x - image.x) / image.cell));
    return [{ text:['1/8','2/8','8/8'][counters.length - 1], confidence:.99 }];
  } });
  assert.deepEqual(counters, [0, 1, 3]);
  const { matched, views } = mergeStashResults([result]);
  assert.deepEqual(matched.map(r => [r.itemId, r.count, 'condition' in r]), [['a', 4, false]]);
  assert.deepEqual(views[0].slots.map(s => s.condition),
    [{ current:1, max:8 }, { current:2, max:8 }, { current:8, max:8 }, undefined]);
});

test('容器第一排空格边线与物品边线交替时保留整行，仍须有外框', () => {
  const im = gridImage();
  const expected = detectStashRegions(im);
  assert.equal(expected.length, 1);
  for (let x = im.x + im.cell; x < im.x + im.cell * 3; x++) im.pixels.set([26,26,26,255], 4 * (im.y * im.width + x));
  assert.deepEqual(detectStashRegions(im), []);
  const end = im.x + expected[0].w;
  for (let x = im.x - 1; x <= end; x++) im.pixels.set([96,93,88,255], 4 * ((im.y - 1) * im.width + x));
  for (const x of [im.x - 1, end]) im.pixels.set([96,93,88,255], 4 * (im.y * im.width + x));
  assert.deepEqual(detectStashRegions(im), expected);
  im.pixels.fill(0, 0, (im.y - 1) * im.width * 4);
  assert.deepEqual(detectStashRegions(im), []);
});

// 依次打开多个 14×14 箱子，后方箱子失焦变灰，只有前景保留金边。
function stackedCase(left, top) {
  const width = 2560, height = 1440, pixels = Buffer.alloc(width * height * 4);
  const gold = [97, 201, 231, 255], gray = [96, 93, 88, 255], blue = [84, 81, 73, 255];
  const right = left + 1189, bottom = top + 1220, x = left + 6, y = top + 36;
  function line(l, t, r, b, color) {
    for (let yy = t; yy <= b && yy < height; yy++) {
      for (let xx = l; xx <= r; xx++) pixels.set(color, (yy * width + xx) * 4);
    }
  }
  line(685, 110, 1874, 110, gray);
  line(685, 110, 685, 1329, gray);
  for (const yy of [top, bottom]) line(left, yy, right, yy, gold);
  for (const xx of [left, right]) line(xx, top, xx, bottom, gold);
  for (const yy of [y - 1, bottom - 7]) line(x - 1, yy, right - 5, yy, gray);
  for (const xx of [x - 1, right - 5]) line(xx, y, xx, bottom - 7, gray);
  // 仅第一格有完整物品边线，空格不应干扰内框定位。
  for (const yy of [y, y + 84]) line(x, yy, x + 84, yy, blue);
  line(x + 84, y, x + 84, y + 84, blue);
  const shade = [21, 43, 50, 255];
  line(right, 1305, right, Math.min(bottom, 1389), shade);
  if (bottom <= 1389) {
    line(1893, bottom, right, bottom, shade);
    line(1893, bottom - 7, right - 5, bottom - 7, [21, 20, 19, 255]);
  }
  return { width, height, pixels, x, y, line, right, bottom };
}

test('叠放箱子遇到截图通知、贴底或金边恰好出屏时，自动分类只认最前面的完整网格', async () => {
  const { classifyImage } = require('../src/shot-classifier');
  for (const [left, top] of [[738, 163], [791, 216], [844, 220]]) {
    const image = stackedCase(left, top);
    const regions = detectStashRegions(image);
    assert.deepEqual(regions.map(r => [r.kind, r.x, r.y, r.cols, r.rows]),
      [['container', image.x, image.y, 14, 14]]);
    assert.deepEqual(detectStashRegions({ ...image, roiMode: 'container' }), regions);
    assert.deepEqual(detectStashRegions({ ...image, roiMode: 'stash' }), []);
    assert.equal(await classifyImage(image, async () => ''), 'stash');
    const slots = detectStashSlots(image, regions[0]);
    assert.deepEqual(slots.map(s => [s.x, s.y, s.cols, s.rows]), [[image.x, image.y, 1, 1]]);
  }
});

test('仅有后景灰框、角落被不明遮挡或缺少完整网格底边时不推断容器', () => {
  const black = [0, 0, 0, 255];
  const covered = stackedCase(738, 163);
  covered.line(covered.right, covered.bottom, covered.right, covered.bottom, black);
  assert.deepEqual(detectStashRegions(covered), []);
  for (const [left, top] of [[738, 163], [844, 220]]) {
    const image = stackedCase(left, top);
    image.line(left, image.bottom - 7, image.right, image.bottom - 7, black);
    assert.deepEqual(detectStashRegions(image), []);
  }
  const background = stackedCase(791, 216);
  background.line(791, 216, background.right, 216, [96, 93, 88, 255]);
  assert.deepEqual(detectStashRegions(background), []);
});

test('纯 ROI / 占格：只读容器标签，识别重复格与旋转物品，拒绝尺寸冲突和非仓库截图', async () => {
  const image = gridImage();
  const regions = detectStashRegions(image);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].kind, 'container');
  assert.deepEqual([regions[0].x, regions[0].y, regions[0].cols, regions[0].rows], [image.x, image.y, 4, 2]);
  const slots = detectStashSlots(image, regions[0]);
  assert.ok(slots.some(slot => slot.cols === 1 && slot.rows === 2));
  const result = await recognizeStashImage({ ...image, byText, taskItems: table,
    ocrBox: async box => mockOCR(image, box, { ...sampleLabels, '3,0': '电源线' }) });
  assert.deepEqual(result.matched.map(({ itemId, count }) => [itemId, count]), [['a', 2], ['b', 3]]);
  assert.ok(result.unresolved.some(item => item.reason === '占格不符'));
  for (const input of [{ ...image, roiMode: 'stash' }, { ...image, pixels: Buffer.alloc(image.pixels.length) }]) {
    const skipped = await recognizeStashImage({ ...input, byText, taskItems: table, ocrBox: () => assert.fail('no OCR outside ROI') });
    assert.equal(skipped.matched.length, 0);
    assert.equal(skipped.regions.length, 0);
    assert.match(skipped.unresolved[0].reason, /未检测到/);
  }
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-stash-test-'));
  t.after(() => { context.stashLayouts.flush(); fs.rmSync(dir, { recursive: true, force: true }); });
  const store = createQuestInventoryStore(dir), changed = [], calls = [];
  const frame = { url: 'app://renderer/map.html' }, sender = { mainFrame: frame };
  const event = { sender, senderFrame: frame }, image = gridImage();
  const stat = file => ['fixture.png', 'other.png'].includes(file) ? { mtimeMs: file === 'fixture.png' ? 1 : 2 } : fs.statSync(file);
  store.applyDelta({ mode: 'pve', itemId: 'a', delta: 1 });
  store.applyDelta({ mode: 'regular', itemId: 'b', delta: 10 });
  const context = vm.createContext({ ...require('../src/stash-review'), ...require('../src/stash-shot'), ...require('../src/stash-assets'), URL, mainWin: { isDestroyed: () => false, webContents: sender }, bigmapWin: null, INVENTORY_MODES: ['pve', 'pvps', 'regular'], currentGameMode: () => context.mode,
    mode: 'pve', priceInsights:{ prices: async () => ({}) }, settings: { quests: {} }, ocrScanEntries: new Set(), questShot: null, appLog() {}, scanProgressReporter: () => () => {},
    detachQuestShot: () => { const shot = context.questShot; context.questShot = null; return { shot }; }, disposeScanCapture: async () => {}, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: ['fixture.png'] }) }, ensureNeedsIndex() {}, ensureEconIndex: () => true, recipeMode,
    reqDump: { modes: { pve: table, regular: table } }, econByText: byText, econById: new Map([[a.id, a], [b.id, b], [c.id, c]]), hideoutNeedIndex: new Map(),
    fs: { ...fs, promises: { ...fs.promises, stat: async file => stat(file) } }, path, DATA_DIR: path.join(repo, 'data'), readScanImage: () => ({ isEmpty: () => false, getSize: () => ({ width: image.width, height: image.height }), toBitmap: () => image.pixels }),
    // 测试图只画边框，文字由文件名和坐标模拟，不具有可以复用的字形像素。
    createTextReader: () => (_pixels, _width, box, read) => read(box),
    runOcrFile: async (file, box) => { calls.push({ file, box }); return mockOCR(image, box, file === 'other.png' ? { '0,0': '气体分析仪', '2,0': '电源线×4' } : sampleLabels); }, recognizeStashImage, mergeStashResults,
    stashLayouts: require('../src/stash-layout').createStashLayouts(dir, assert.fail),
    snapshotLayout: require('../src/stash-layout').snapshotLayout, notifyLibraryCollectionChanged() {},
    questInventoryStore: store, notifyInventoryChanged: change => changed.push(change),
    questSlice: require('../src/game-mode').questSlice, inventoryDoneIds: () => [], inventoryCompletedObjectives: () => new Set(), ensureQuestTasks: () => [], effectiveHideoutLevels: () => ({}),
    craftRecipes:[], barterByReward:new Map(), hasSeasonBarters:false,
    taskNeedSummaryFor, stashNeedLookup, isStashContainer, filterHideoutNeeds, hideoutNeedsFor, loadStashItemIcon,
    paddleRequest: async () => JSON.stringify({ lines: [] }), allEffectiveLevels: () => ({ pve:{} }),
    traderName: String, econTraders: {}, saveSettings() {},
  });
  vm.runInContext(main.slice(main.indexOf('function inventorySubmittedCounts('), main.indexOf('function readQuestInventory(')), context);
  vm.runInContext(main.slice(main.indexOf('function demandExcludedIds('), main.indexOf('function inventoryCompletedObjectives(')), context);
  vm.runInContext(main.slice(main.indexOf('const stashPreviews = new Map();'), main.indexOf('function reconcileQuestInventoryProgress(')), context);
  vm.runInContext(main.slice(main.indexOf('function stashPricing('), main.indexOf('async function libraryCollectionState(')), context);
  vm.runInContext(main.slice(main.indexOf('async function finishSingleShots('), main.indexOf('async function questShotRecognize(')), context);
  context.verifyStashShotSender = () => {};
  context.questShotSnapshot = () => ({ id: context.questShot.id });
  const preview = (request = {}) => context.previewStashShot(event, { mode: 'pve', ...request });
  const confirm = rows => context.confirmStashShot(event, { mode: 'pve', rows });
  const startSession = () => {
    context.questShot = { mode: 'stash', gameMode: context.mode, files: [{name: 'first.png', path: 'fixture.png'}, {name: 'second.png', path: 'other.png'}] };
    context.owner = sender;
    vm.runInContext('stashShotOwner = owner', context);
  };
  return { context, store, changed, calls, preview, confirm, startSession, event };
}

const compact = rows => JSON.parse(JSON.stringify(rows.map(({ itemId, count, expected, previousHeld }) => [itemId, count, expected, previousHeld])));

test('核对仓库的同时保存三种货币，失败或并发冲突不会部分落账', async t => {
  const { context, event, preview, store } = fixture(t);
  const apply = balances => context.confirmStashShot(event, { mode:'pve', rows:[{ itemId:'a', total:3, fir:1 }], balances });
  const cash = { rub:219634, eur:1856, usd:3819 };
  await preview();
  assert.throws(() => apply({ ...cash, eur:-1 }), /货币余额无效/);
  assert.equal(store.read().byMode.pve.a.total, 1);
  apply(cash);
  assert.deepEqual({ ...context.settings.stashBalancesByMode.pve }, cash);
  assert.equal(store.read().byMode.pve.a.total, 3);
  await preview();
  context.settings.stashBalancesByMode.pve = { ...cash, rub:12345 };
  assert.throws(() => apply(cash), /余额已变化/);
  apply(undefined);
  assert.equal(context.settings.stashBalancesByMode.pve.rub, 12345);
});

test('自动分类与后台仓库结果各自核对，旧结果不能覆盖已变化的库存', async t => {
  const { context, event, preview, confirm } = fixture(t);
  const rows = [{ itemId: 'a', total: 3, fir: 1 }];
  const applyAuto = () => context.confirmStashShot(event, { mode: 'pve', rows, mixed: true });
  await preview();
  assert.throws(applyAuto, /预览已失效/);
  await context.previewStashShot(event, { mode: 'pve' }, [{ path: 'other.png' }]);
  applyAuto();
  assert.throws(applyAuto, /预览已失效/);
  assert.throws(() => confirm([]), /库存已变化|changed|冲突|过期/);
});

test('关闭预读后仓库仍接收提交时未写完的末张，保留先前取消的选择', async t => {
  const { context, startSession, preview, calls } = fixture(t);
  startSession();
  const shot = context.questShot;
  const last = Promise.withResolvers();
  shot.writes = new Set([last.promise.then(() => shot.files.push({ name:'last.png', path:'other.png' }))]);
  shot.files[1].path = 'skipped.png';
  const reading = preview({ screenshotIds: ['first.png'] });
  last.resolve();
  await reading;
  assert.deepEqual([...new Set(calls.map(call => call.file))], ['fixture.png', 'other.png']);
});

test('仓库截图保留需求表外的普通物品，第四个未完成任务仍会阻止可卖建议', async t => {
  const { context, preview } = fixture(t);
  for (const [id, item] of context.econById) context.econById.set(id, { ...item, p:{ pve:{ sell:[{ t:'med', p:100 }] } } });
  context.reqDump = { modes: { pve: { c: [] } } };
  context.hideoutNeedIndex = new Map([['c', [{ module:'bench', level:2, count:1 }]]]);
  context.inventoryDoneIds = () => new Set();
  context.ensureQuestTasks = () => Array.from({ length:4 }, (_, i) => ({
    id: 'q' + i, name: '任务' + i, objectives: [{ id:'target' + i, type:'giveItem', itemIds:[i === 3 ? 'b' : 'c'], count:1 }],
  }));
  const data = await preview();
  assert.equal(data.saleStatus, 'ready');
  assert.equal(data.sellFirst, true);
  assert.equal(data.rows.find(r => r.itemId === 'a').canSell, true);
  assert.equal(data.rows.find(r => r.itemId === 'b').keepReason, '任务');
  assert.equal(data.catalog.find(r => r.itemId === 'c').keepReason, '任务和藏身处');
  context.settings.quests.byMode = { pve: { ignored: ['q3'] } };
  assert.equal((await preview()).rows.find(r => r.itemId === 'b').canSell, true);
  context.settings.quests.byMode.pve.ignored = [];
  context.inventoryDoneIds = () => new Set(['q3']);
  context.settings.stashSellFirst = false;
  const after = await preview();
  assert.equal(after.sellFirst, false);
  assert.equal(after.rows.find(r => r.itemId === 'b').canSell, true);
  context.settings.stashSellHints = false;
  const off = await preview();
  assert.equal(off.saleStatus, 'off');
  assert.equal(off.rows.length, 0);
  assert.ok(off.catalog.every(r => !r.keepReason && !r.canSell));
});

test('实际 IPC 处理函数和临时库存：预览只读、核对绝对持有量、通知、不会重复提交或跨模式写入', async t => {
  const f = fixture(t);
  const preview = await f.preview();
  assert.deepEqual(compact(preview.rows), [['a', 2, { total: 1, fir: 0 }, 1], ['b', 3, { total: 0, fir: 0 }, 0]]);
  assert.deepEqual(f.store.read().byMode.pve, { a: { total: 1, fir: 0 } });
  assert.throws(() => f.confirm([{ itemId: 'missing', total: 1, fir: 0 }]), /未知仓库物品/);
  f.context.mode = 'regular';
  assert.throws(() => f.confirm([{ itemId: 'a', total: 2, fir: 0 }]), /mode has changed/);
  f.context.mode = 'pve';
  f.confirm([{ itemId: 'a', total: 4, fir: 1 }, { itemId: 'b', total: 3, fir: 0 }]);
  assert.deepEqual(f.store.read().byMode.pve, { a: { total: 4, fir: 1 }, b: { total: 3, fir: 0 } });
  const grid = f.context.stashLayouts.get('pve', f.store.read().byMode.pve).views[0];
  assert.deepEqual([grid.kind,grid.cols,grid.rows], ['container',4,2]);
  assert.deepEqual(grid.slots.map(s => [s.id,s.x,s.y,s.w,s.h,s.count]), [['a',0,0,1,1,1],['a',1,0,1,1,1],['b',2,0,1,2,3]]);
  assert.equal(f.context.stashLayouts.get('regular', {}), null);
  assert.deepEqual(f.store.read().byMode.regular, { b: { total: 10, fir: 0 } });
  assert.deepEqual(f.changed, [{ mode: 'pve', itemId: 'a', total: 4, fir: 1, held: 4 }, { mode: 'pve', itemId: 'b', total: 3, fir: 0, held: 3 }]);
  assert.throws(() => f.confirm([{ itemId: 'a', total: 4, fir: 1 }]), /预览已失效/);
});

test('预览后并发修改，整批拒绝，取消选图、OCR 错误及未知 sender 可恢复', async t => {
  const f = fixture(t);
  f.context.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  assert.equal(await f.preview(), null);
  f.context.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: ['fixture.png'] });
  const original = f.context.runOcrFile;
  f.context.runOcrFile = async () => { throw new Error('OCR test failure'); };
  await assert.rejects(f.preview(), /OCR test failure/);
  f.context.runOcrFile = original;
  await assert.rejects(f.context.previewStashShot({ sender: {}, senderFrame: {} }, { mode: 'pve' }), /Invalid inventory sender/);
  await f.preview();
  f.store.applyDelta({ mode: 'pve', itemId: 'b', delta: 1 });
  assert.throws(() => f.confirm([{ itemId: 'a', total: 4, fir: 1 }, { itemId: 'b', total: 3, fir: 0 }]), /库存已变化/);
  assert.deepEqual(f.store.read().byMode.pve, { a: { total: 1, fir: 0 }, b: { total: 1, fir: 0 } });
  assert.equal(f.changed.length, 0);
  await f.preview();
  assert.throws(() => f.confirm([{ itemId: 'a', total: 1, fir: 0 }, { itemId: 'a', total: 2, fir: 0 }]), /Invalid inventory row/);
});

test('会话选择文件、ROI 和无法对齐的多截图保守合并，拒绝重复 ID 和会话外文件', async t => {
  const f = fixture(t);
  await assert.rejects(f.preview({ screenshotIds: ['first.png'] }), /会话已失效/);
  f.startSession();
  f.context.dialog.showOpenDialog = async () => assert.fail('session selection must not open file picker');
  await assert.rejects(f.preview({ screenshotIds: ['first.png', 'first.png'] }), /无效截图选择/);
  await assert.rejects(f.preview({ screenshotIds: ['unknown.png'] }), /没有选中的文件/);
  await assert.rejects(f.preview({ roiMode: 'invalid', screenshotIds: ['first.png'] }), /无效仓库识别区域/);
  const result = await f.preview({ roiMode: 'container', screenshotIds: ['first.png', 'second.png'] });
  assert.deepEqual(compact(result.rows), [['a', 2, { total: 1, fir: 0 }, 1], ['b', 4, { total: 0, fir: 0 }, 0]]);
  assert.equal(result.images, 2);
  assert.deepEqual(new Set(f.calls.map(call => call.file)), new Set(['fixture.png', 'other.png']));
  f.calls.length = 0;
  await assert.rejects(f.preview({ screenshotIds: ['first.png'] }), /会话已失效/);
  f.startSession();
  const rejectedRegion = await f.preview({ roiMode: 'stash', screenshotIds: ['first.png'] });
  assert.equal(rejectedRegion.rows.length, 0);
  assert.equal(f.calls.length, 0);
  assert.deepEqual(f.store.read().byMode.pve.a, { total: 1, fir: 0 });
});

test('并行预览互斥，并发切换模式拒绝旧预览', async t => {
  const f = fixture(t);
  let release, entered;
  const waiting = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const original = f.context.runOcrFile;
  f.context.runOcrFile = async (...args) => { entered(); await waiting; return original(...args); };
  const pending = f.preview();
  await started;
  await assert.rejects(f.preview(), /正在识别/);
  f.context.mode = 'regular';
  release();
  await assert.rejects(pending, /游戏模式已切换/);
  f.context.mode = 'pve';
  assert.throws(() => f.confirm([{ itemId: 'a', total: 1, fir: 0 }]), /预览已失效/);
});

test('主窗口 UI 生命周期、采集和确认的 preload 入口已接通', () => {
  const preload = fs.readFileSync(path.join(repo, 'preload.js'), 'utf8');
  const html = fs.readFileSync(path.join(repo, 'renderer/map.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(repo, 'renderer/map.js'), 'utf8');
  const ui = fs.readFileSync(path.join(repo, 'renderer/common/stash-shot-ui.js'), 'utf8');
  assert.match(main, /ipcMain.handle\('quest-inventory:stash-preview', \(event, request\) => previewStashShot\(event, request\)\)/);
  assert.match(main, /ipcMain.handle\('quest-inventory:stash-confirm', confirmStashShot\)/);
  assert.match(preload, /questInventoryStashPreview:.*roiMode.*screenshotIds.*quest-inventory:stash-preview/);
  assert.match(preload, /questInventoryStashConfirm:.*quest-inventory:stash-confirm/);
  assert.match(html, /id="stash-shot-panel"/);
  assert.doesNotMatch(html, /id="stash-shot-(pick|confirm)"/);
  assert.match(renderer, /await api\.importQuestShots\(\)/);
  assert.match(html, /common\/stash-shot-ui\.js/);
  assert.match(html, /common\/stash-shot-ui\.css/);
  assert.match(renderer, /AquaStashShotUI\??\.wire/);
  assert.match(renderer, /stash\.activate\(/);
  assert.match(renderer, /stash\?\.deactivate\(/);
  for (const [method, channel] of [['stashShotStart', 'start'], ['stashShotStop', 'stop'], ['stashShotState', 'state'], ['stashShotRemove', 'remove'], ['onStashShotFile', 'file']]) {
    assert.ok(preload.includes(method) && preload.includes('stash-shot:' + channel));
    assert.ok(ui.includes('api.' + method));
  }
  assert.match(ui, /await api\.questInventoryStashPreview/);
  assert.match(ui, /await api\.questInventoryStashConfirm/);
});

// Compact connected DOM double: exercise the independent UI without opening a
// system window or invoking an actual capture session.
class Element {
  constructor(tag, doc) {
    this.tagName = tag; this.ownerDocument = doc; this.children = [];
    this.listeners = new Map(); this.attrs = new Map(); this.className = '';
    this.classList = { toggle: (name, on) => {
      const set = new Set(this.className.split(' ').filter(Boolean));
      if (on) set.add(name); else set.delete(name);
      this.className = [...set].join(' ');
    } };
  }
  get parentElement() { return this.parent; }
  append(...nodes) { for (const n of nodes) { n.remove(); n.parent = this; this.children.push(n); } }
  prepend(n) { n.remove(); n.parent = this; this.children.unshift(n); }
  before(n) { const p = this.parent, i = p.children.indexOf(this); n.remove(); p.children.splice(i, 0, n); n.parent = p; }
  after(n) { const p = this.parent, i = p.children.indexOf(this); n.remove(); p.children.splice(i + 1, 0, n); n.parent = p; }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter(n => n !== this); this.parent = null; } }
  replaceChildren(...nodes) { for (const n of [...this.children]) n.remove(); this.append(...nodes); }
  setAttribute(name, value) { this.attrs.set(name, value); }
  addEventListener(type, cb) { this.listeners.set(type, cb); }
  click() { return this.dispatch('click'); }
  dispatch(type) { if (!this.disabled) return this.listeners.get(type)?.({ target: this }); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const matches = node => selector.split(',').some(s => s.startsWith('#') ? node.id === s.slice(1)
      : s.startsWith('.') ? node.className.split(' ').includes(s.slice(1)) : node.tagName === s);
    return this.children.flatMap(n => [...(matches(n) ? [n] : []), ...n.querySelectorAll(selector)]);
  }
}

function uiFixture() {
  const doc = { createElement: tag => new Element(tag, doc) };
  const make = (tag, id, parent) => { const node = doc.createElement(tag); if (id) node.id = id; parent.append(node); return node; };
  const panel = doc.createElement('div');
  make('p', '', panel);
  const rows = make('div', 'stash-shot-rows', panel), review = make('details', 'stash-shot-unresolved', panel);
  make('summary', '', review); make('pre', '', review);
  make('div', 'stash-shot-status', panel);
  return { panel, rows };
}

test('仓库上一批识别和待核对期间明确停收，重新收集可收到新图', async () => {
  const { panel } = uiFixture();
  const jobs = require('../renderer/common/ocr-scan-jobs').createScanJobs({makeId:()=> 'batch'});
  const map = fs.readFileSync(path.join(repo,'renderer/map.js'), 'utf8');
  const questShot = { jobs, tab: 'stash', stage: 'idle', stashState: {}, files: [] };
  let finish, listener, approved = false;
  const ctx = vm.createContext({ questShot, state: { cfg: {} }, appDialog: { confirm: async () => approved },
    ...await import('../renderer/common/recognition-shell.js'), qsRenderMode() {} });
  vm.runInContext(map.slice(map.indexOf('function qsJobEntry('), map.indexOf('function qsGuard(')) +
    map.slice(map.indexOf('function qsUpdateActions('), map.indexOf('function qsOpeningTab(')) +
    map.slice(map.indexOf('async function qsDispatch('), map.indexOf('function wireQuestShot(')), ctx);
  const ui = questShot.stash = require('../renderer/common/stash-shot-ui').wire({ panel, jobs, getMode:()=> 'pve',
    onState(next) { questShot.stashState = next; ctx.qsUpdateActions(); }, api:{
    stashShotState:async()=>({active:false}), stashShotStart:async()=>({active:true,files:[]}),
    onStashShotFile(cb){ listener=cb; return ()=>{listener=null;}; },
  } });
  jobs.onChange(ui.refreshCapture);
  jobs.onChange(ctx.qsUpdateActions);
  jobs.start('stash','pve',()=>new Promise(resolve=>{finish=resolve;}));
  const hint = () => panel.querySelector('.stash-shot-file-header').querySelector('span').textContent;
  await ui.activate();
  assert.match(hint(),/暂不收图/);
  assert.equal(jobs.clear('stash'),false);
  finish({mode:'pve',rows:[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(hint(),/待核对.*暂停收图/);
  assert.equal(listener,undefined);
  await ctx.qsDispatch('restart');
  assert.equal(jobs.get('stash').phase, 'ready');
  assert.equal(listener, undefined);
  approved = true;
  await ctx.qsDispatch('restart');
  assert.equal(jobs.get('stash'), undefined);
  assert.equal(questShot.stage, 'collecting');
  listener({name:'2026-12-27[22-55] (0).png'});
  assert.match(hint(),/已收 1 张/);
});

test('仓库收图后切模式保留已选截图，切回后可提交同一批次', async () => {
  const { panel } = uiFixture();
  let mode = 'pve', latest;
  const jobs = require('../renderer/common/ocr-scan-jobs').createScanJobs({ makeId: () => 'request' });
  const ui = require('../renderer/common/stash-shot-ui').wire({
    panel, jobs, getMode: () => mode, onState: next => { latest = next; },
    api: {
      onStashShotFile() {},
      stashShotState: async () => ({ active: true, gameMode: 'pve', id: 'batch', files: [{ name: 'first.png' }] }),
      questInventoryStashPreview: async request => request,
    },
  });
  await ui.activate();
  mode = 'regular';
  ui.scan();
  assert.equal(jobs.get('stash'), undefined);
  assert.equal(latest.capturing, true);
  assert.equal(latest.selected, 1);
  assert.match(panel.querySelector('#stash-shot-status').textContent, /切回原模式/);
  mode = 'pve';
  ui.scan();
  const job = jobs.get('stash');
  await job.finished;
  assert.equal(job.result.mode, 'pve');
  assert.equal(job.result.captureId, 'batch');
  assert.deepEqual(job.result.screenshotIds, ['first.png']);
});

test('仓库 UI：自动收图可选择，手选保留，数量编辑、选中状态和确认写入同步', async () => {
  const { wire } = require('../renderer/common/stash-shot-ui');
  const { panel, rows } = uiFixture();
  let canApply;
  const requests = [], confirmed = [];
  let listener, stopped = 0, unsubscribed = 0, imported = 0;
  const api = {
    stashShotState: async () => ({ active: false, files: [] }),
    stashShotStart: async () => ({ active: true, files: [{ name: 'first.png' }] }),
    importQuestShots: async () => { imported++; listener({ name: 'import-1.jpg' }); },
    stashShotStop: async () => { stopped++; return { active: false, files: [] }; },
    stashShotRemove: async () => ({ active: true, files: [] }),
    onStashShotFile: cb => { listener = cb; return () => { unsubscribed++; }; },
    questInventoryStashPreview: async req => {
      requests.push(req);
      return { mode: 'pve', rows: [
        { itemId: 'a', name: '分析仪', count: 2, foundInRaidCount: 1, expected: { total: 1, fir: 0 }, iconUrl: 'app://data/item-icons/a-icon.webp' },
        { itemId: 'b', name: '电源线', count: 1, expected: { total: 3, fir: 0 } },
        { itemId: 'c', name: '货币', count: 10, expected: { total: 0, fir: 0 }, quantityUncertain: true },
      ], unresolved: [] };
    },
    questInventoryStashConfirm: async req => { confirmed.push(req); return req.rows; },
  };
  const { createScanJobs } = require('../renderer/common/ocr-scan-jobs');
  let seq = 0;
  const jobs = createScanJobs({ makeId: () => 'stash-' + (++seq) });
  const closeCalls = [];
  const state = wire({ api, panel, jobs, onState: next => { canApply = next.canApply; }, getMode: () => 'pve', onSubmitted: () => state.deactivate(),
    async onConfirmed(result) {
      assert.equal(rows.children.length, 0);
      assert.equal(!canApply, true);
      assert.equal(await state.deactivate(), true);
      closeCalls.push(result);
    } });
  await state.activate();
  listener({ name: 'second.png' });
  const fileTiles = panel.querySelectorAll('.stash-shot-file');
  assert.equal(fileTiles.length, 2);
  const fileToggle = fileTiles[1].querySelector('input'); fileToggle.checked = false; fileToggle.dispatch('change');
  // The fake DOM doesn't initialize select.value automatically.
  panel.querySelector('select').value = 'container';
  await state.scan();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests[0], { mode: 'pve', roiMode: 'container', requestId: 'stash-1', screenshotIds: ['first.png'] });
  assert.equal(rows.querySelectorAll('.stash-shot-card').length, 0);
  assert.equal(confirmed.length, 0);
  await state.activate();
  assert.equal(state.openReview(jobs.get('stash')), true);
  jobs.clear('stash');
  const cards = rows.querySelectorAll('.stash-shot-card');
  assert.equal(cards.length, 3);
  assert.equal(cards[0].querySelector('img').src, 'app://data/item-icons/a-icon.webp');
  assert.deepEqual(cards.map(card => card.querySelectorAll('input')[0].checked), [true, true, false]);
  cards[1].querySelector('input').checked = false;
  const value = cards[0].querySelectorAll('input')[1]; value.value = '4'; value.dispatch('input');
  assert.equal(cards[0].querySelector('.stash-shot-delta').textContent, '+3');
  await state.apply();
  assert.deepEqual(confirmed[0], { mode: 'pve', rows: [{ itemId: 'a', total: 4, fir: 1 }] });
  assert.equal(closeCalls.length, 1);
  assert.equal(closeCalls[0].mode, 'pve');
  assert.equal(closeCalls[0].count, 1);
  await state.activate();
  await api.importQuestShots();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(imported, 1);
  assert.equal(requests.length, 1);
  await state.scan();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests[1], { mode: 'pve', roiMode: 'container', requestId: 'stash-2', screenshotIds: ['first.png', 'import-1.jpg'] });
  assert.equal(await state.deactivate(), true);
  assert.equal(stopped, 0); assert.equal(unsubscribed, 2);
  assert.equal(rows.children.length, 0);
});

test('堆叠计数须从自身格读取，拒绝耐久格式，匹配行保留待人工确认标记及离线图标', async () => {
  const image = gridImage(), ammo = { id: 'ammo', name: '弹药', types: ['ammo'], w: 1, h: 1, icon: 'ammo-icon.webp' };
  const index = new Map([['弹药', [ammo]]]);
  const result = await recognizeStashImage({ ...image, byText: index, taskItems: { ammo: [] },
    ocrBox: async box => {
      const cellX = Math.round((box.x - image.x) / image.cell);
      const cellY = Math.floor((box.y - image.y + 3) / image.cell);
      if (cellY !== 0 || cellX > 1) return '';
      if (box.y > image.y + 40) return cellX === 0 ? '1000000' : '3/3';
      return '弹药';
    } });
  assert.deepEqual(result.matched.map(row => [row.itemId, row.count, row.quantityUncertain, row.iconUrl]), [['ammo', 1000001, true, 'app://data/item-icons/ammo-icon.webp']]);
  assert.ok(result.unresolved.some(row => row.reason === '堆叠数量未确认'));
});


test('货币与无关、自定义标签静默跳过，简称严格映射', async () => {
  const image = gridImage();
  const currency = { id: 'money', name: '卢布', nameEn: 'Roubles', w: 1, h: 1 };
  const fish = { id: 'fish', name: 'Humpback鲑鱼罐头', nameEn: 'Can of humpback salmon', w: 1, h: 1 };
  const result = await recognizeStashImage({ ...image,
    byText: new Map([['卢布', [currency]], ['细鳞大马哈鱼罐头', [fish]]]), taskItems: { money: [] },
    ocrBox: async box => mockOCR(image, box, { '0,0': '卢布', '1,0': '细鳞大马哈', '3,0': '我的自定义标签' }) });
  assert.deepEqual(result.matched.map(row => [row.itemId, row.count]), [['fish', 1]]);
  assert.deepEqual(result.unresolved, []);
});

test('连续滚动同一格只计一次、另一个相同物品仍累加', () => {
  const cell = 10, top = 0, x = 100, w = 100;
  const pixels = Array.from({ length: 170 }, (_, y) => Array.from({ length: 30 }, (_, c) => (Math.imul(y + 1, 97) ^ Math.imul(c + 9, 41) ^ Math.imul(y * c + 5, 117)) & 255));
  const make = (offset, ys) => ({ regions: [{ kind: 'stash' }], scroll: { cell, x, w, top, phase: 0, rows: pixels.slice(offset, offset + 100) }, occurrences: ys.map(y => ({ itemId: 'med', name: '一堆药', count: 1, labels: ['药'], box: { x, y, w: cell, h: cell } })), matched: [{ itemId: 'med', count: ys.length }], unresolved: [] });
  const first = make(0, [20, 50, 80]), second = make(50, [0, 30, 70]);
  first.occurrences[0].foundInRaid = true;
  second.occurrences[0].foundInRaid = true;
  second.occurrences[2].foundInRaid = true;
  const merged = mergeStashResults([first, second, second]);
  assert.deepEqual(merged.matched.map(row => [row.itemId, row.count, row.foundInRaidCount]), [['med', 4, 3]]);
  assert.deepEqual(merged.unresolved, []);
});

// Colors sampled from the bundled game inventory grid assets. Check all three
// model IDs, including the two tints absent from the latest five screenshots.
test('相同火药简称按占格和蓝绿红背景独立区分型号', async () => {
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const cases = [
    [[25, 37, 43], '590c5a7286f7747884343aea'],
    [[25, 32, 19], '5d6fc78386f77449d825f9dc'],
    [[51, 29, 26], '5d6fc87386f77449db3db94e'],
  ];
  for (const [[r, g, b], itemId] of cases) {
    const image = gridImage();
    for (let y = image.y + 4; y < image.y + 16; y++) for (let x = image.x + image.cell * 2 + 4; x < image.x + image.cell * 2 + 24; x++) {
      const p = (y * image.width + x) * 4;
      image.pixels[p] = b; image.pixels[p + 1] = g; image.pixels[p + 2] = r;
    }
    const result = await recognizeStashImage({ ...image, byText, taskItems: {}, ocrBox: async box => mockOCR(image, box, { '2,0': '火药' }) });
    assert.deepEqual(result.matched.map(row => [row.itemId, row.count]), [[itemId, 1]]);
    assert.deepEqual(result.unresolved, []);
  }
});

test('重名且同占格的炖牛肉罐头按图标主体区分大小', async () => {
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const image = gridImage();
  for (let y = image.y + 25; y < image.y + 71; y++) for (let x = image.x + image.cell + 17; x < image.x + image.cell + 68; x++) {
    const p = (y * image.width + x) * 4;
    image.pixels[p] = 100; image.pixels[p + 1] = 87; image.pixels[p + 2] = 53;
  }
  const result = await recognizeStashImage({ ...image, byText, taskItems: {}, ocrBox: async box => mockOCR(image, box, { '0,0': '炖牛肉罐头', '1,0': '炖牛肉罐头' }) });
  assert.deepEqual(result.matched.map(row => [row.itemId, row.count]), [['57347d7224597744596b4e72', 1], ['57347da92459774491567cf5', 1]]);
  assert.deepEqual(result.unresolved, []);
});


function drawFirBadge(image, slot, color, lineOffset = 0) {
  // Render a circle and two tick strokes independently of the detector's template.
  const distance = (x, y, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  };
  for (let y = 0; y < 16; y++) for (let x = 0; x < 18; x++) {
    const ring = Math.abs(Math.hypot(x - 7.5, y - 7.5) - 6);
    const tick = Math.min(distance(x, y, 5, 7, 8, 10), distance(x, y, 8, 10, 15, 2));
    const opacity = Math.max(0, Math.min(1, 1.7 - Math.min(ring, tick)));
    const i = ((slot.y + slot.h - 18 + lineOffset + y) * image.width + slot.x + slot.w - 20 + x) * 4;
    for (let c = 0; c < 3; c++) image.pixels[i + c] = Math.round(color[2 - c] * opacity);
  }
}

test('狗牌包用图标识别阵营与同名黑色军团牌，不录昵称或等级，重复视图只算一次', async () => {
  const image = gridImage(10, 10);
  const { byText, byId } = buildEconIndex(require('../data/economy-dump.json'));
  const icons = ['59f32bb586f774757e1e8442', '59f32c3b86f77472a31742f0', '6a461c41ec88c6b9a509fb17'];
  const slots = detectStashSlots(image, detectStashRegions(image)[0]);
  for (const [index, id] of icons.entries()) {
    const slot = slots[index], icon = loadStashItemIcon(byId.get(id));
    for (let y = 2; y < slot.h - 2; y++) for (let x = 2; x < slot.w - 2; x++) {
      const source = 4 * (Math.floor(y * icon.height / slot.h) * icon.width + Math.floor(x * icon.width / slot.w));
      icon.pixels.copy(image.pixels, 4 * ((y + slot.y) * image.width + slot.x + x), source, source + 4);
    }
    if (index !== 1) drawFirBadge(image, slot, [190, 190, 190]);
  }
  const run = title => recognizeStashImage({ ...image, byText, taskItems: {}, ocrBox: async box => {
    if (box.y < image.y) return [{ text: title, confidence: .99 }];
    return mockOCR(image, box, { '0,0': '测试昵称', '1,0': '测试等级×40', '2,0': '黑色军团' });
  } });
  const good = await run('狗牌');
  assert.deepEqual(good.matched.map(r => [r.itemId, r.count, r.foundInRaidCount]), icons.map((id,i) => [id, 1, Number(i !== 1)]));
  assert.doesNotMatch(JSON.stringify(good), /测试昵称|测试等级/);
  assert.equal(mergeStashResults([good, good]).matched.reduce((n,r) => n+r.count, 0), 3);
  assert.deepEqual((await run('医疗箱')).matched, []);
});

test('狗牌图案相同不猜阵营，缺图或空格不算库存，仓库中的同名道具不认作狗牌箱', async () => {
  const { dogtagCase, matchDogtag } = require('../src/stash-shot-dogtags');
  const { itemsForLabel } = require('../src/stash-shot');
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const region = { kind: 'container', rows: 5, cols: 5, containerIds: ['6937ecc3dbdccab44605fcf0'] };
  const get = label => itemsForLabel(byText, label);
  assert.equal(await dogtagCase({ ...region, kind: 'stash' }, get), undefined);
  const set = await dogtagCase(region, get);
  const image = loadStashItemIcon(set.pmc[0]);
  const slot = { cols: 1, rows: 1, x: 0, y: 0, w: image.width, h: image.height };
  assert.equal((await matchDogtag(image, slot, '', set, () => image)).id, 'customdogtags12345678910');
  assert.equal(await matchDogtag(image, slot, '', set, () => null), null);
  assert.equal(await matchDogtag({ ...image, pixels: Buffer.alloc(image.pixels.length) }, slot, '', set), null);
});

test('白色和金色 FIR 逐物品检测，旋转多格只计一次，汇总总数与带√数量', async () => {
  const image = gridImage();
  const region = detectStashRegions(image)[0];
  const slots = detectStashSlots(image, region);
  const first = slots.find(s => s.x === image.x && s.y === image.y);
  const second = slots.find(s => s.x === image.x + image.cell && s.y === image.y);
  const rotated = slots.find(s => s.rows === 2);
  drawFirBadge(image, first, [178, 185, 190]);
  drawFirBadge(image, rotated, [215, 178, 82]);
  // A bright corner without the ring/tick must not be treated as FIR.
  for (let y = second.y + second.h - 18; y < second.y + second.h - 4; y++) {
    const i = (y * image.width + second.x + second.w - 16) * 4;
    image.pixels.fill(220, i, i + 12 * 4);
  }
  assert.equal(detectFoundInRaid(image, first, region.cell), true);
  assert.equal(detectFoundInRaid(image, second, region.cell), false);
  assert.equal(detectFoundInRaid(image, rotated, region.cell), true);
  const result = await recognizeStashImage({ ...image, byText, taskItems: table, ocrBox: async box => mockOCR(image, box, sampleLabels) });
  assert.deepEqual(result.matched.map(r => [r.itemId, r.count, r.foundInRaidCount]), [['a', 2, 1], ['b', 3, 3]]);
  assert.deepEqual(result.occurrences.map(r => r.foundInRaid), [true, false, true]);
});

test('右下角数字上方的白色、金色及锁定暗色 FIR，数字和锁图案本身不判 FIR', () => {
  const image = gridImage();
  const slots = [0, 1, 2, 3].map(col => ({ x: image.x + col * image.cell, y: image.y, w: image.cell, h: image.cell }));
  // Render 60/60 as independently drawn bitmap glyphs, including the slash.
  const digits = ['111001001111101111', '111101101101101111', '001001010010100100', '111001001111101111', '111101101101101111'];
  function counter(slot) {
    for (let i = 0; i < digits.length; i++) for (let y = 0; y < 6; y++) for (let x = 0; x < 3; x++) {
      if (digits[i][y * 3 + x] !== '1') continue;
      for (let xx = 0; xx < 2; xx++) for (let yy = 0; yy < 2; yy++) {
        const at = ((slot.y + slot.h - 14 + y * 2 + yy) * image.width + slot.x + slot.w - 39 + i * 7 + x * 2 + xx) * 4;
        image.pixels[at] = 25; image.pixels[at + 1] = 55; image.pixels[at + 2] = 220;
      }
    }
  }
  for (const slot of slots) counter(slot);
  drawFirBadge(image, slots[0], [178, 185, 190], -17);
  drawFirBadge(image, slots[1], [215, 178, 82], -17);
  drawFirBadge(image, slots[2], [112, 118, 124], -17);
  // Plain padlock above the counter: rectangular body and arched shackle.
  const locked = slots[3];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 15; x++) {
    const body = y >= 7 && x >= 2 && x <= 13;
    const arch = y < 8 && Math.abs(Math.hypot(x - 7.5, y - 7.5) - 5) < 1.4;
    if (!body && !arch) continue;
    const at = ((locked.y + locked.h - 35 + y) * image.width + locked.x + locked.w - 19 + x) * 4;
    image.pixels.fill(180, at, at + 3);
  }
  assert.deepEqual(slots.map(slot => detectFoundInRaid(image, slot, image.cell)), [true, true, true, false]);
});

test('由已匹配的纹理校准滚动条，跨空白重叠继续去重，不能仅靠滚动条推断', () => {
  const { scrollShift } = require('../src/stash-shot-scroll');
  const cell = 84, x = 100, w = 840, top = 0;
  const pixels = Array.from({ length: 1176 }, (_, y) => Array.from({ length: 30 }, (_, c) =>
    y >= 550 && y < 800 ? 12 : (Math.imul(y + 1, 97) ^ Math.imul(c + 9, 41) ^ Math.imul(y * c + 5, 117)) & 255));
  const make = (offset, ys, length = 168) => ({ regions: [{ kind: 'stash' }],
    scroll: { cell, x, w, top, phase: 0, rows: pixels.slice(offset, offset + 504), thumb: { start: offset / 3, length } },
    occurrences: ys.map(y => ({ itemId: 'bottle', name: '瓶', count: 1, foundInRaid: true, box: { x, y, w: cell, h: cell } })),
    matched: [{ itemId: 'bottle', count: ys.length, foundInRaidCount: ys.length }], unresolved: [] });
  const first = make(0, [84, 336]), second = make(252, [84]), third = make(672, [168]);
  assert.equal(scrollShift(first.scroll, second.scroll), 252);
  assert.equal(scrollShift(second.scroll, third.scroll), null);
  assert.equal(scrollShift(second.scroll, third.scroll, 3), 420);
  assert.deepEqual(mergeStashResults([first, second, third]).matched.map(r => [r.count, r.foundInRaidCount]), [[3, 3]]);
  assert.deepEqual(mergeStashResults([second, third]).matched.map(r => r.count), [1]);
  const resized = make(672, [168], 182);
  assert.equal(scrollShift(second.scroll, resized.scroll, 3), null);
  const unrelated = { ...third.scroll, rows: third.scroll.rows.map(row => row.map(value => 255 - value)) };
  assert.equal(scrollShift(second.scroll, unrelated, 3), null);
});

test('仓库底边越出视口、以及多格物品底边仅部分完整时不进入 OCR', () => {
  const image = gridImage();
  const region = { ...detectStashRegions(image)[0], kind: 'stash', viewTop: image.y, viewBottom: image.y + image.cell * 2 - 2 };
  const slots = detectStashSlots(image, region);
  assert.ok(slots.length > 0);
  assert.ok(slots.every(s => s.y + s.h <= region.viewBottom));
  // Make a two-column item at the bottom but omit one part of its lower divider.
  const right = image.x + image.cell, bottom = image.y + 2 * image.cell;
  for (let y = image.y + image.cell + 4; y < bottom - 4; y++) image.pixels.fill(0, (y * image.width + right) * 4, (y * image.width + right + 1) * 4);
  for (let x = right + 4; x < right + image.cell - 4; x++) image.pixels.fill(0, (bottom * image.width + x) * 4, (bottom * image.width + x + 1) * 4);
  region.viewBottom = bottom;
  assert.ok(!detectStashSlots(image, region).some(s => s.x === image.x && s.y === image.y + image.cell));
});

test('仓库左标签与弹窗右标签互认，底边差几像素的容器必须同时证实箱名、标签和尺寸', async () => {
  const item = { id: 'junk', name: '垃圾箱', types: ['container'], w: 4, h: 4 };
  const byText = new Map([[item.name, [item]]]), taskItems = { junk: [] };
  const line = (text, x, y, w, confidence = .99) => ({ text, confidence,
    box: [[x, y], [x + w, y], [x + w, y + 16], [x, y + 16]] });
  const width = 2560, height = 1440, pixels = Buffer.alloc(width * height * 4);
  const stash = { width, height, pixels }, left = 1686, top = 933, bottom = 1264, x = left + 4 * 84;
  const rail = Buffer.from([84, 81, 73, 255]);
  const paint = (img, x, y, len, color) => img.pixels.fill(color, (y * width + x) * 4, (y * width + x + len) * 4);
  for (let y = 105; y < bottom; y++) {
    paint(stash, left, y, 1, rail);
    if (y >= top) for (const edge of [x, x + 336]) paint(stash, edge, y, 1, rail);
  }
  for (const y of [177, top]) paint(stash, left, y, 840, rail);
  paint(stash, left, bottom, 850, Buffer.from([96, 93, 88, 255]));
  paint(stash, x + 5, top + 5, 60, 220);
  const region = detectStashRegions(stash)[0];
  assert.equal(region.rows, 12);
  assert.ok(!detectStashSlots(stash, region).some(s => s.y === top));
  for (const missing of [1, 2, 5, 7, 25]) {
    const atEdge = { ...region, rows: missing <= 2 ? 13 : 12, viewBottom: top + 336 - missing };
    const slots = detectStashSlots(stash, atEdge, { taggedContainers: true });
    assert.equal(slots.some(s => s.x === x && s.y === top && s.needsContainerTag), missing <= 5);
  }
  const title = line('垃圾箱', x + 282, top + 1, 52);
  const label = line('素材+任务', x + 6, top + 1, 76);
  const scan = lines => recognizeStashImage({ ...stash, byText, taskItems, ocrBox: (box, positioned) => {
    assert.ok(box.y + box.h <= bottom);
    return positioned && box.x === x && box.y === top ? lines : '';
  } });
  for (const lines of [[title], [label], [title, { ...label, confidence: .6 }], [title, label, label],
    [title, line('素材+任务', x + 115, top + 1, 76)], ['素材+任务', '垃圾箱']]) {
    assert.equal((await scan(lines)).matched.length, 0);
  }
  item.w = 3;
  assert.equal((await scan([label, title])).matched.length, 0);
  item.w = 4;
  const grid = await scan([title, label]);
  assert.equal(grid.occurrences.length, 1);
  assert.equal(grid.occurrences[0].tag, '素材+任务');
  assert.equal(grid.occurrences[0].foundInRaid, false);

  const modal = gridImage();
  paint(modal, modal.x + 336 - 96, modal.y - 21, 20, 220);
  const popup = await recognizeStashImage({ ...modal, byText, taskItems, ocrBox: (box, positioned) =>
    positioned ? [line('垃圾箱', modal.x + 40, modal.y - 28, 65), line('素材+任务', modal.x + 168, modal.y - 28, 88)] : '' });
  const { views, matched } = mergeStashResults([grid, popup]);
  assert.equal(views[0].rows, 13);
  assert.equal(views[1].containerId, item.id);
  assert.equal(views[1].tag, '素材+任务');
  assert.equal(matched[0].tag, undefined);
  const saved = require('../src/stash-layout').snapshotLayout(views, [{ itemId: 'junk', total: 1 }], 42);
  assert.deepEqual(saved.links, { 1: '0:4:9' });
  assert.doesNotMatch(JSON.stringify(saved), /pixels|labels|confidence|\.png/);
});

test('滚动重叠的同一格可补识别标签，冲突后不采信最后一帧', () => {
  const rows = Array.from({ length: 100 }, (_, y) => Array.from({ length: 30 }, (_, c) => (y * 79 ^ c * 57 ^ c * y * 93) & 255));
  const frame = tag => ({ regions: [{ kind: 'stash', cols: 10, rows: 10, cell: 10 }],
    scroll: { x: 0, w: 100, top: 0, phase: 0, cell: 10, rows },
    occurrences: [{ itemId: 'box', tag, count: 1, box: { x: 10, y: 20, w: 40, h: 40 } }] });
  const repeated = mergeStashResults([frame(), frame('甲'), frame('甲')]);
  assert.equal(repeated.views.length, 1);
  assert.equal(repeated.views[0].slots[0].tag, '甲');
  assert.equal(repeated.matched[0].count, 1);
  const conflict = mergeStashResults([frame('甲'), frame('乙'), frame('甲')]);
  assert.equal(conflict.views[0].slots[0].tag, undefined);
  const medicine = current => {
    const value = frame();
    if (current != null) value.occurrences[0].condition = { current, max:8 };
    return value;
  };
  const merged = mergeStashResults([medicine(), medicine(2), medicine(2)]);
  assert.deepEqual(merged.views[0].slots[0].condition, { current:2, max:8 });
  assert.equal(merged.matched[0].count, 1);
  assert.ok(!('condition' in merged.matched[0]));
  const inconsistent = mergeStashResults([medicine(2), medicine(1), medicine(2)]);
  assert.ok(!('condition' in inconsistent.views[0].slots[0]));
  const { mergeCondition } = require('../src/stash-condition');
  const value = {current:2,max:8};
  const rejected = mergeCondition(value, {current:1,max:8});
  assert.equal(mergeCondition(value, undefined), value);
  assert.equal(mergeCondition(undefined, value), value);
  assert.equal(mergeCondition(value, rejected), null);
  assert.equal(mergeCondition(rejected, value), null);
  const alreadyMerged = medicine();
  alreadyMerged.occurrences[0].condition = rejected;
  const batch = mergeStashResults([medicine(2), alreadyMerged, medicine(2)]);
  assert.ok(!('condition' in batch.views[0].slots[0]));
});

test('无法对齐时 FIR 与总数各取最大，并与容器累计', () => {
  const make = (kind, count, foundInRaidCount) => ({ regions: [{ kind }], matched: [{ itemId: 'a', count, foundInRaidCount }] });
  const merged = mergeStashResults([make('stash', 7, 0), make('stash', 4, 4), make('container', 2, 1), make('container', 3, 0)]);
  assert.deepEqual(merged.matched.map(r => [r.count, r.foundInRaidCount]), [[10, 5]]);
});

test('独立 UI 智能、带√及全部同步口径，保留库存下降和堆叠保护', async () => {
  const { wire } = require('../renderer/common/stash-shot-ui');
  const { panel, rows } = uiFixture();
  let canApply;
  const submitted = [];
  const api = {
    stashShotState: async () => ({ active: true, files: [{ name: 'first.png' }] }),
    onStashShotFile: () => () => {},
    questInventoryStashPreview: async () => ({ mode: 'pve', balances: { rub:219634, eur:1856, usd:3819 }, rows: [
      { itemId: 'a', name: 'A', count: 5, foundInRaidCount: 2, requiresFirOnly: true, expected: { total: 3, fir: 3 } },
      { itemId: 'b', name: 'B', count: 4, foundInRaidCount: 1, canSell: true, expected: { total: 2, fir: 0 } },
      { itemId: 'c', name: 'C', count: 7, foundInRaidCount: 4, quantityUncertain: true },
      { itemId: 'd', name: 'D', count: 2, foundInRaidCount: 0, requiresFirOnly: true, expected: { total: 0, fir: 0 } },
    ] }),
    questInventoryStashConfirm: async req => { submitted.push(req); },
  };
  const { createScanJobs } = require('../renderer/common/ocr-scan-jobs');
  const jobs = createScanJobs({ makeId: () => 'stash-1' });
  const state = wire({ api, panel, jobs, onState: next => { canApply = next.canApply; }, getMode: () => 'pve' });
  await state.activate();
  await state.scan();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.openReview(jobs.get('stash')), true);
  const [syncCash, rub, eur, usd] = panel.querySelector('.stash-cash-preview').querySelectorAll('input');
  assert.ok(syncCash.checked);
  assert.deepEqual([rub,eur,usd].map(i => [i.name,i.value]), [['rub','219 634'],['eur','1 856'],['usd','3 819']]);
  rub.value = '30.5'; rub.dispatch('input');
  assert.equal(state.reviewIssue().target, rub);
  rub.value = '220 634'; rub.dispatch('input');
  const select = panel.querySelector('.stash-shot-count-mode');
  const values = () => rows.querySelectorAll('.stash-shot-card').map(card => {
    const [checked, input, fir] = card.querySelectorAll('input');
    return [Number(input.value), Number(fir.value), checked.checked];
  });
  assert.equal(select.value, 'smart');
  assert.equal(rows.querySelectorAll('.stash-sale').length, 1);
  assert.deepEqual(values(), [[5, 2, true], [4, 1, true], [7, 4, false], [2, 0, false]]);
  select.value = 'fir'; select.dispatch('change');
  assert.deepEqual(values(), [[5, 2, true], [4, 1, true], [7, 4, false], [2, 0, false]]);
  assert.equal(!canApply, false);
  const [, total, fir] = rows.querySelectorAll('.stash-shot-card')[1].querySelectorAll('input');
  fir.value = '5'; fir.dispatch('input');
  assert.equal(!canApply, true);
  assert.equal(state.reviewIssue().target, fir);
  assert.match(state.reviewIssue().message, /不能超过总数/);
  total.value = ''; total.dispatch('input');
  assert.equal(state.reviewIssue().target, total);
  total.value = '6'; total.dispatch('input');
  assert.equal(state.reviewIssue(), undefined);
  select.value = 'all'; select.dispatch('change');
  assert.deepEqual(values(), [[5, 2, true], [6, 5, true], [7, 4, false], [2, 0, true]]);
  await state.apply();
  assert.deepEqual(submitted[0].balances, { rub:220634, eur:1856, usd:3819 });
  assert.deepEqual(submitted[0].rows, [{ itemId: 'a', total: 5, fir: 2 }, { itemId: 'b', total: 6, fir: 5 }, { itemId: 'd', total: 2, fir: 0 }]);
});

test('对齐相邻截图的完整威士忌格只清理同一物品和位置的残缺框', () => {
  const cell = 10, x = 100, w = 100, top = 0;
  const pixels = Array.from({ length: 160 }, (_, y) => Array.from({ length: 30 }, (_, c) => (Math.imul(y + 1, 97) ^ Math.imul(c + 9, 41) ^ Math.imul(y * c + 5, 117)) & 255));
  const make = offset => ({ regions: [{ kind: 'stash' }], scroll: { cell, x, w, top, phase: 0, rows: pixels.slice(offset, offset + 100) }, occurrences: [], matched: [], unresolved: [] });
  const first = make(0), second = make(50);
  first.occurrences.push({ itemId: 'whisky', name: '威士忌', count: 1, foundInRaid: true, box: { x, y: 60, w: 10, h: 20 } });
  const clipped = { reason: '占格不符', text: '威士忌', partialIds: ['whisky'], box: { x, y: 10, w: 10, h: 10 } };
  const other = { ...clipped, box: { ...clipped.box, x: x + 30 } };
  const ambiguous = { ...clipped, partialIds: ['whisky', 'other'] };
  second.unresolved.push(clipped, other, ambiguous);
  const merged = mergeStashResults([first, second]);
  assert.deepEqual(merged.matched.map(row => [row.itemId, row.count, row.foundInRaidCount]), [['whisky', 1, 1]]);
  assert.deepEqual(new Set(merged.unresolved), new Set([other, ambiguous]));
  assert.equal(mergeStashResults([second]).unresolved.length, 3);
  // 同一物品只露出第一格。其间穿插容器、重复帧也应认出来自同格的完整证据。
  const lower = make(0), full = make(50), modal = { regions: [{ kind: 'container' }], matched: [] };
  const bottom = { ...ambiguous, clippedBottom: true, box: { ...clipped.box, y: 90 } };
  lower.unresolved.push(bottom);
  full.occurrences.push({ ...first.occurrences[0], box: { x, y: 40, w: 10, h: 20 } });
  const batch = mergeStashResults([lower, modal, full, lower]);
  assert.deepEqual(batch.unresolved, []);
  assert.equal(batch.matched[0].count, 1);
  assert.equal(mergeStashResults([lower, modal]).unresolved.length, 1);
  const conflict = { ...full, occurrences: [{ ...full.occurrences[0], itemId: 'other' }] };
  assert.ok(mergeStashResults([lower, full, modal, conflict]).unresolved.includes(bottom));
  full.occurrences[0].box.x += cell;
  assert.ok(mergeStashResults([lower, full]).unresolved.includes(bottom));
});

test('仓库物品图案的错位蓝灰像素不切断两格物品，相邻真分隔线仍有效', () => {
  const image = gridImage();
  const { x, y, cell, cols, rows, width, pixels } = image;
  const itemLeft = x + 2 * cell;
  const rowLine = y + cell;
  for (let i = 7; i < cell - 7; i++) {
    const yy = rowLine - 3 + i % 7;
    const start = (yy * width + itemLeft + i) * 4;
    pixels.set([84, 81, 73, 255], start);
  }
  const region = { kind: 'stash', x, y, cell, cols, rows, viewTop: y, viewBottom: y + rows * cell };
  const slots = detectStashSlots(image, region);
  assert.deepEqual(slots.filter(s => s.x === itemLeft).map(({ y, cols, rows }) => [y, cols, rows]), [[y, 1, 2]]);
  assert.equal(slots.filter(s => s.x === x + cell).length, 2);
});

test('本地图标索引覆盖有素材的重名候选、竖放单字物品与商人上交物资', () => {
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const assets = new Set(fs.readdirSync(path.join(repo, 'data', 'item-icons')));
  const expected = new Set();
  for (const group of byText.values()) {
    if (new Set(group.map(item => item.id)).size < 2 &&
        !group.some(i => i.w === 1 && i.h === 2 && /^\p{Script=Han}$/u.test(i.short))) continue;
    for (const { id, grid, icon } of group) {
      if ([grid, icon, `${id}_grid.webp`, `${id}_icon.webp`, `${id}-grid.webp`, `${id}-icon.webp`].some(name => assets.has(name))) expected.add(id);
    }
  }
  for (const item of require('../src/stash-shot-icons').backpackIconItems(byText)) expected.add(item.id);
  const { isHandoverItem } = require('../src/handover');
  for (const { id, grid, icon } of require('../data/economy-dump.json').items.filter(isHandoverItem)) {
    if ([grid, icon, `${id}_grid.webp`, `${id}_icon.webp`, `${id}-grid.webp`, `${id}-icon.webp`].some(name => assets.has(name))) expected.add(id);
  }
  const index = require('../src/stash-shot-icon-index.json');
  assert.deepEqual(new Set(Object.keys(index)), expected, '更新物品快照后请运行 node tools/stash-shot-regression.js --write-icon-index');
  for (const id of expected) for (const shape of ['grid', 'icon']) {
    const icon = loadStashItemIcon({ id }, shape);
    assert.ok(icon && icon.width <= 20 && icon.height <= 20, `${id}/${shape}`);
  }
});

test('图标索引区分同名同格候选，缺少判别证据时仍需人工核对', async () => {
  const { matchStashItemIcon } = require('../src/stash-shot-icons');
  const candidates = [{ id: '5913877a86f774432f15d444' }, { id: '62987e26a77ec735f90a2995' }];
  const source = loadStashItemIcon(candidates[0]);
  assert.equal(source.pixels.length, source.width * source.height * 4);
  assert.equal(loadStashItemIcon({ id: 'missing' }), null);
  const slot = { x: 0, y: 0, w: source.width, h: source.height };
  assert.equal(await matchStashItemIcon(source, slot, candidates), candidates[0]);
  assert.equal(await matchStashItemIcon(source, slot, candidates, () => source), null);
  assert.equal(await matchStashItemIcon(source, slot, candidates, ({ id }) => id === candidates[0].id ? source : null), null);
  const gunpowder = loadStashItemIcon({ id: '590c5a7286f7747884343aea' });
  assert.equal(gunpowder.height / gunpowder.width, 2);
});

test('任务专用 questItem 不进入仓库数量或同名候选', async () => {
  const marked = { id: 'quest-flag', name: '任务专用甲', questItem: true, w: 1, h: 1 };
  const typed = { id: 'quest-type', name: '任务专用乙', types: ['questItem'], w: 1, h: 1 };
  const normal = { id: 'normal', name: '普通物品', w: 1, h: 1 };
  const taskItems = Object.fromEntries([marked, typed, normal].map(item => [item.id, []]));
  const index = new Map([[marked.name, [marked]], [typed.name, [typed]], [normal.name, [normal]], ['同名', [normal, marked]]]);
  const text = recognizeStashText([marked.name, typed.name, normal.name, '同名'].join('\n'), index, taskItems);
  assert.deepEqual(text.matched.map(row => [row.itemId, row.count]), [[normal.id, 2]]);
  assert.deepEqual(text.unresolved, []);
  const image = gridImage();
  const labels = { '0,0': marked.name, '1,0': typed.name, '3,0': normal.name, '0,1': '同名' };
  const result = await recognizeStashImage({ ...image, byText: index, taskItems, ocrBox: box => mockOCR(image, box, labels) });
  assert.deepEqual(result.matched.map(row => [row.itemId, row.count]), [[normal.id, 2]]);
  assert.deepEqual(result.unresolved, []);
});

for (const [label, id] of [
  ['电路板', '590a3b0486f7743954552bdb'],
  ['注射器', '5d1b3f2d86f774253763b735'],
  ['U盘', null],
]) {
  test(`真实词库短名和本地图标回归 · ${label}`, async () => {
    const { byText } = buildEconIndex(require('../data/economy-dump.json'));
    const { itemsForLabel } = require('../src/stash-shot');
    const { matchStashItemIcon } = require('../src/stash-shot-icons');
    const candidates = itemsForLabel(byText, label);
    assert.equal(candidates.length, 2);
    assert.ok(candidates.every(item => item.w === 1 && item.h === 1));
    const reference = loadStashItemIcon(candidates.find(item => item.id === id) || candidates[0]);
    const slot = { x: 0, y: 0, w: reference.width, h: reference.height };
    const matched = await matchStashItemIcon(reference, slot, candidates);
    // 两种 U 盘的图案相同。词库没有专用库存证据时不能靠图标猜是哪一种。
    assert.equal(matched?.id ?? null, id);
  });
}

test('防撕布为横向 2×1，深色纹理不会生成中间分隔线', () => {
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const { itemsForLabel } = require('../src/stash-shot');
  const [ripstop] = itemsForLabel(byText, '防撕布');
  assert.equal(ripstop.id, '5e2af4a786f7746d3f3c3400');
  assert.deepEqual([ripstop.w, ripstop.h], [2, 1]);
  const image = gridImage();
  const { x, y, cell, rows, cols, pixels, width } = image;
  const divider = x + cell;
  for (let dy = 1; dy < cell; dy++) {
    const at = ((y + dy) * width + divider) * 4;
    pixels.fill(0, at, at + 4);
    // The real fabric texture spends about two thirds of its height on one x.
    const offset = dy % 6 < 4 ? -2 : 2;
    const darkArt = ((y + dy) * width + divider + offset) * 4;
    pixels.set([92, 84, 80, 255], darkArt);
  }
  for (const kind of ['stash', 'container']) {
    const slots = detectStashSlots(image, { kind, x, y, cell, cols, rows, viewTop: y, viewBottom: y + rows * cell });
    const first = slots.find(slot => slot.x === x && slot.y === y);
    assert.deepEqual([first.cols, first.rows], [ripstop.w, ripstop.h], kind);
    assert.equal(slots.filter(slot => slot.y === y + cell && slot.x <= divider).length, 2, kind);
  }
});

test('仓库核对删除误识、手动补录和改数后按模式整批替换', async t => {
  const f = fixture(t);
  const data = await f.preview();
  const { panel, rows } = uiFixture();
  const ui = require('../renderer/common/stash-shot-ui').wire({ panel, getMode: () => 'pve',
    api: { questInventoryStashConfirm: async req => f.confirm(req.rows) } });
  ui.openMixed(data);
  assert.equal(rows.querySelector('.stash-shot-name').attrs.get('data-item-copy'), data.rows[0].name);
  assert.equal(rows.querySelector('.stash-shot-icon').attrs.get('data-item-detail'), data.rows[0].itemId);
  rows.querySelectorAll('button').find(button => button.textContent === '删除').dispatch('click');
  const input = panel.querySelector('.stash-item-search');
  input.value = '其他'; input.dispatch('input');
  const select = panel.querySelector('.stash-item-matches');
  assert.equal(select.children.length, 1);
  select.value = select.children[0].value;
  const add = panel.querySelectorAll('button').find(b => b.textContent === '添加物品');
  add.dispatch('click'); add.dispatch('click');
  assert.equal(rows.querySelectorAll('.stash-shot-card').length, 2);
  const [, total, fir] = rows.querySelector('.stash-shot-card').querySelectorAll('input');
  total.value = '6'; fir.value = '2'; fir.dispatch('input');
  input.value = '气体'; input.dispatch('input');
  select.value = select.children[0].value;
  rows.querySelectorAll('button').find(button => button.textContent === '替换为所选').click();
  assert.equal(await ui.apply(true), true);
  assert.deepEqual(f.store.read().byMode.pve, { b: { total: 3, fir: 0 }, a: { total: 6, fir: 2 } });
  assert.equal(f.store.read().byMode.regular.b.total, 10);
});

test('未拍到的库存也检查并发修改，确认空批次仅清空本模式', async t => {
  const f = fixture(t);
  f.store.applyDelta({ mode: 'pve', itemId: 'c', delta: 4 });
  await f.preview();
  f.store.applyDelta({ mode: 'pve', itemId: 'c', delta: 1 });
  assert.throws(() => f.confirm([]), /库存已变化/);
  await f.preview();
  f.confirm([]);
  assert.deepEqual(f.store.read().byMode.pve, {});
  assert.equal(f.store.read().byMode.regular.b.total, 10);
});

test('半面巾短名与 OCR 近形字在中性底色选普通款，迷彩冲突保留待核对', async () => {
  const { itemsForLabel, resolveSlotItem } = require('../src/stash-shot');
  const items = ['default', 'green', 'green'].map((bg, i) => ({ id: String(i), bg, short: '半面巾' }));
  const fits = itemsForLabel(new Map([['半面巾', items]]), '半面中');
  const frame = { width: 64, height: 64, pixels: Buffer.alloc(64 * 64 * 4, 38) };
  const slot = { x: 0, y: 0, w: 64, h: 64, cols: 1, rows: 1 };
  assert.equal(await resolveSlotItem(frame, slot, 64, fits, null), items[0]);
  frame.pixels.fill(Buffer.from([20, 32, 24, 255]));
  assert.equal(await resolveSlotItem(frame, slot, 64, fits, null), null);
});

test('斜纹遮罩下的半面巾按中心布料区分普通款和迷彩款，缺图或同分时不猜', async () => {
  const { resolveSlotItem } = require('../src/stash-shot');
  const { byText } = buildEconIndex(require('../data/economy-dump.json'));
  const candidates = byText.get('半面巾');
  assert.ok(candidates.length >= 4);
  for (const item of candidates) {
    const icon = loadStashItemIcon(item);
    const frame = { ...icon, pixels: Buffer.from(icon.pixels) };
    const slot = { x:0, y:0, w:frame.width, h:frame.height, cols:1, rows:1 };
    for (let y = 0; y < slot.h; y++) for (let x = 0; x < slot.w; x++) {
      if (x >= slot.w * .25 && x < slot.w * .75 && y < slot.h * .8) continue;
      const v = (x + y) % 4 < 2 ? 60 : 100;
      frame.pixels.set([v + 14, v + 4, v, 255], (y * slot.w + x) * 4);
    }
    const resolve = load => resolveSlotItem(frame, slot, slot.w, candidates, load);
    assert.equal(await resolve(loadStashItemIcon), item);
    assert.equal(await resolve(() => icon), null);
    assert.equal(await resolve(other => other === item ? null : loadStashItemIcon(other)), null);
  }
});

test('仓库重复标签只复用同尺寸的非空文字，不跨批次或缓存带坐标的结果', async () => {
  const { createTextReader } = require('../src/ocr-crop-cache');
  const reader = createTextReader(1);
  const pixels = Buffer.alloc(16 * 4 * 4);
  const box = { x: 1, y: 0, w: 4, h: 2 };
  const read = (value, patch, use = reader) => use(pixels, 16, { ...box, ...patch }, () => value);
  assert.equal(await read(null), null);
  assert.deepEqual(await read([{ text: '标签' }]), [{ text: '标签' }]);
  assert.equal(await read('弹药'), '弹药');
  assert.equal(await read('不应调用', { x: 5, y: 2 }), '弹药');
  assert.equal(await read('尺寸不同', { w: 2, h: 4 }), '尺寸不同');
  assert.equal(await read('越界', { x: -1 }), '越界');
  assert.equal(await read('新一批', {}, createTextReader()), '新一批');
});
