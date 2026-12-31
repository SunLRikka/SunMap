'use strict';

/**
 * 「截图添加任务」的匹配逻辑。
 *
 * 用户的原话：
 *   「截的图使用 ocr 检测左半侧，如果匹配到了对应的任务，则勾选，
 *     但是存在部分名称很相似的任务，比如惩罚者-2 惩罚者-3，需要仔细分辨」
 *
 * 所以这组测试的重点不是"能认出多少"，而是"绝不能认错"：
 *   - 惩罚者 - 2 / - 3 这种只差一个数字的，必须靠数字精确区分；
 *   - 数字对不上（OCR 读错）时不许猜，要进"存疑"让用户自己看；
 *   - 一行里带等级/目标数量的（"湿活 - 1 击杀 3 个 PMC"）要能认出湿活 - 1。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const {
  buildQuestIndex, matchQuestLines, matchLine, similarity, splitTrailingNum, leftHalfBox, questListBox,
} = require('../src/quest-shot.js');

const dump = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quests-dump.json'), 'utf8'));
const index = buildQuestIndex(dump.tasks);

const names = (r) => r.matched.map((m) => m.name).sort();

test('单独切到 PvE 角标不能添加带模式后缀的任务', () => {
  const idx = buildQuestIndex([{ id: 'surprise', name: '惊喜（PVE）' }]);
  assert.deepStrictEqual(names(matchQuestLines(['PvE'], idx)), []);
  assert.deepStrictEqual(names(matchQuestLines(['惊喜（PVE）'], idx)), ['惊喜（PVE）']);
});

test('展开的蛋卷冰淇淋目标不能只凭公司名添加 TerraGroup 雇员', () => {
  const idx = buildQuestIndex([{ id: 'ice', name: '蛋卷冰淇淋' }, { id: 'employee', name: 'TerraGroup 雇员' }]);
  const r = matchQuestLines(['蛋卷冰淇淋', '在海关宿舍楼 TerraGroup', 'TerraGroup', 'TERRAEROUP', 'TerraGroup 员工的房间'], idx);
  assert.deepStrictEqual(names(r), ['蛋卷冰淇淋']);
  assert.deepStrictEqual(r.ambiguous, []);
  for (const title of ['TerraGroup 雇员', 'TerraGrouP雇员 进行中', 'TerraGrouo 雇员']) {
    assert.deepStrictEqual(names(matchQuestLines([title], idx)), ['TerraGroup 雇员']);
  }
});

test('截图来源跟随得分最高的行，保留原始下标和第一张图', () => {
  const idx = buildQuestIndex([{ id: 'btr', name: '真实评价' }, { id: 'ice', name: '蛋卷冰淇淋' }]);
  const lines = ['', '真实评价 灯塔', {line: '蛋卷冰淇淋', status: 'active'}, '真实评价', '真实评价'];
  const r = matchQuestLines(lines, idx, [1, 1, 0, 16, 18]);
  assert.deepStrictEqual(r.matched.map(m => [m.id, m.sourceIndex, m.line]), [
    ['btr', 16, '真实评价'], ['ice', 0, '蛋卷冰淇淋'],
  ]);
  assert.ok(matchQuestLines(lines, idx).matched.every(m => !('sourceIndex' in m)));
});

test('拆结尾数字：横杠/空格不影响，OCR 少个横杠也能对上', () => {
  assert.deepStrictEqual(splitTrailingNum('惩罚者-3'), { stem: '惩罚者', num: '3' });
  assert.deepStrictEqual(splitTrailingNum('惩罚者3'), { stem: '惩罚者', num: '3' });
  assert.deepStrictEqual(splitTrailingNum('医疗隐私-2'), { stem: '医疗隐私', num: '2' });
  assert.deepStrictEqual(splitTrailingNum('新手上路'), { stem: '新手上路', num: null });
});

test('相似度：只差一个数字的必须接近但不等于 1', () => {
  const s = similarity('惩罚者-2', '惩罚者-3');
  assert.ok(s > 0.5 && s < 1, `惩罚者-2 vs -3 的相似度应该 <1（否则会互相串）: ${s}`);
  assert.strictEqual(similarity('新手上路', '新手上路'), 1);
});

test('惩罚者系列：靠数字精确区分，一个不多一个不少', () => {
  const r = matchQuestLines(['惩 罚 者 - 3', '惩罚者-2', '惩罚者-6'], index);
  assert.deepStrictEqual(names(r), ['惩罚者 - 2', '惩罚者 - 3', '惩罚者 - 6']);
  assert.strictEqual(r.ambiguous.length, 0, '数字都对得上，不该有存疑');
});

test('OCR 把横杠读丢（惩罚者3）也能对，但只勾那一个', () => {
  const r = matchQuestLines(['惩罚者3'], index);
  assert.deepStrictEqual(names(r), ['惩罚者 - 3']);
});

test('数字对不上时不猜：全部候选进存疑，一个都不勾', () => {
  const r = matchQuestLines(['惩罚者-7'], index);
  assert.deepStrictEqual(names(r), [], '不存在 -7，绝不能瞎勾一个');
  assert.strictEqual(r.ambiguous.length, 1);
  const cands = r.ambiguous[0].candidates.map((c) => c.name);
  assert.ok(cands.length >= 6, `应该把惩罚者 1~6 都列出来让用户挑: ${cands.join('/')}`);
  assert.ok(cands.includes('惩罚者 - 2') && cands.includes('惩罚者 - 3'));
});

test('整行带目标描述也能认出任务（游戏 UI 一行里常混着别的字）', () => {
  const r = matchQuestLines(['湿活 - 1  击杀 3 个 PMC'], index);
  assert.deepStrictEqual(names(r), ['湿活 - 1']);
});

test('中文一字一空格（OCR 常见）不影响匹配', () => {
  const r = matchQuestLines(['新 手 上 路', '快 车 初 体 验'], index);
  assert.deepStrictEqual(names(r), ['快车初体验', '新手上路'].sort());
});

test('同一任务出现在多张截图里只算一次', () => {
  const r = matchQuestLines(['新手上路', '新手 上路', '新手上路'], index);
  assert.strictEqual(r.matched.length, 1);
});

test('纯噪音（界面词/数字/空行）不会被当成任务', () => {
  const r = matchQuestLines(['任务', '进行中', '123', '', '   ', '目标', '奖励'], index);
  assert.deepStrictEqual(names(r), []);
  assert.ok(r.unmatched >= 4, `噪音行应该记成未识别: ${r.unmatched}`);
});

test('全量任务名都能被自己精确命中（名字没写错就一定认得出，或明确列为存疑）', () => {
  const all = dump.tasks.filter((t) => t.name).map((t) => t.name);
  const r = matchQuestLines(all, index);
  const seen = new Set(r.matched.map((m) => m.name));
  // 数据里有 9 组同名任务（比如「新起点」在 lv25/30/35/40 各一个）——
  // 名字完全一样，OCR 再准也分不出是哪一个，所以它们只能进"存疑"，绝不瞎勾。
  for (const a of r.ambiguous) for (const c of a.candidates) seen.add(c.name);
  const missing = [...new Set(all)].filter((n) => !seen.has(n));
  assert.deepStrictEqual(missing, [], '有任务连自己的名字都匹配不上');
});

test('同名任务（新起点 ×4）不会瞎勾，只会列成存疑', () => {
  const r = matchQuestLines(['新起点'], index);
  assert.deepStrictEqual(names(r), [], '同名任务无法区分，不许勾');
  assert.strictEqual(r.ambiguous.length, 1);
  assert.ok(r.ambiguous[0].candidates.length >= 2, '应该把同名的那几个都列出来');
  assert.ok(r.ambiguous[0].candidates.every((c) => c.name === '新起点'));
});

test('折叠规则和搜索一致：全角/括号/引号不影响', () => {
  const withBrackets = dump.tasks.find((t) => /[（(]/.test(t.name));
  if (!withBrackets) return; // 数据里没有就跳过
  const folded = withBrackets.name.replace(/[（(]/g, '【').replace(/[）)]/g, '】');
  const r = matchLine(folded, index);
  assert.ok(r && r.kind === 'hit', `${folded} 应该能认出 ${withBrackets.name}`);
});

test('左半侧区域：宽取一半、高不变', () => {
  assert.deepStrictEqual(leftHalfBox(2560, 1440), { x: 0, y: 0, w: 1280, h: 1440 });
  assert.deepStrictEqual(leftHalfBox(1920, 1080), { x: 0, y: 0, w: 960, h: 1080 });
  // 奇怪的尺寸也不能算出 0 宽
  assert.strictEqual(leftHalfBox(1, 1).w, 1);
});

test('含自动分类的六个截图分页均可无监听目录导入，停止与提交后仅清理副本', async t => {
  const vm = require('node:vm');
  const os = require('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-shot-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sources = ['a', 'b'].map(dir => {
    fs.mkdirSync(path.join(root, dir));
    const file = path.join(root, dir, 'same.jpg');
    fs.writeFileSync(file, dir);
    return file;
  });
  const sender = { send() {}, isDestroyed: () => false };
  sender.mainFrame = {};
  let picks = sources;
  const settings = { screenshotsPath: '', autoDeleteScreenshots: true };
  const scratch = path.join(root, 'captures');
  const context = vm.createContext({
    fs, path, settings, setImmediate, reallyQuit: false, QUEST_SHOT_TMP_ROOT: scratch, appLog() {}, stashOwnerDestroyed: null,
    stashShotOwner: sender, mainWin: { webContents: sender, isDestroyed: () => false },
    currentGameMode: () => 'pve',
    screenshotTrigger: { sync() {} }, checkGameInputHealth() {},
    dialog: { showOpenDialog: async (_owner, opts) => ({ canceled: !picks.length,
      filePaths: opts.properties.includes('multiSelections') ? picks : picks.slice(0, 1) }) },
    readScanImage: async () => ({
      isEmpty: () => false, getSize: () => ({ width: 1280, height: 720 }),
      resize: () => ({ toJPEG: () => Buffer.from('preview') }),
    }),
  });
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  vm.runInContext(main.slice(main.indexOf('let questShot = null;'), main.indexOf('/** 懒加载任务表')), context);
  const event = { sender, senderFrame: sender.mainFrame };
  for (const mode of ['auto', 'character', 'story', 'hideout', 'stash', 'traders']) {
    assert.equal(context.questShotStart(mode).active, true);
    if (mode === 'stash') context.stashShotOwner = sender;
    assert.equal((await context.importQuestShots(event)).failed, 0);
    const snapshot = context.questShotSnapshot();
    const { files } = snapshot;
    assert.equal(snapshot.mode, mode);
    assert.equal(snapshot.limit, 0, `${mode} 应允许多张截图`);
    assert.equal(files.length, sources.length, `${mode} 应保留全部同名截图`);
    assert.equal(new Set(files.map(file => file.name)).size, files.length);
    assert.equal(new Set(files.map(file => file.token)).size, files.length);
    assert.ok(files.every(file => file.thumb.startsWith('data:image/jpeg')));
    if (mode === 'stash') await context.disposeScanCapture(context.detachQuestShot());
    else await context.questShotStop();
    assert.equal(fs.readdirSync(scratch).length, 0);
    assert.deepEqual(sources.map(file => fs.readFileSync(file, 'utf8')), ['a', 'b']);
  }
  settings.screenshotsPath = path.dirname(sources[0]);
  for (const dispose of [false, true]) {
    context.questShotStart('story');
    await context.questShotTakeFile('same.jpg');
    await context.importQuestShots(event);
    picks = [];
    await context.importQuestShots(event);
    assert.equal(context.questShotSnapshot().files.length, 3);
    if (dispose) await context.disposeScanCapture(context.detachQuestShot());
    else await context.questShotStop();
    picks = sources;
    assert.deepEqual(sources.map(file => fs.readFileSync(file, 'utf8')), ['a', 'b']);
  }
});

test('角色支线任务首尾两行均在名称框内，不扫表头、头像和地点列', () => {
  for (const scale of [1, .75, .5]) {
    const { x, y, w, h } = questListBox(2560 * scale, 1440 * scale);
    assert.ok(x > 192 * scale && x <= 360 * scale && x + w >= 1000 * scale && x + w < 1030 * scale);
    assert.ok(y > 176 * scale && y <= 230 * scale);
    assert.ok(y + h >= 1368 * scale && y + h < 1400 * scale);
  }
  const wide = questListBox(3440, 1440);
  assert.ok(wide.x <= 360 && wide.x + wide.w <= 3440);
});
