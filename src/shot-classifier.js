'use strict';
const { CLASS, detectRows, traderListBox, traderStatusBox, statusFromBadge } = require('./quest-shot-rows');
const { storyCheckboxes, storyHeaderBox, storyHeadingBox } = require('./story-shot');
const { detectStashRegions } = require('./stash-shot-roi');
const { observation } = require('./field-events');
const { questListBox } = require('./quest-shot');
const { operationTabSelected, confirmOperationTab } = require('./operation-shot');
const { isPlayerOverview, parsePlayerProgress } = require('./player-progress-ocr');
const { isFleaPage } = require('./flea-standing-ocr');

// 只有实测过的 1.4.0 原始尺寸才走捷径。沿用 tools/raid-stamina.py 的两条色带，
// NativeImage.toBitmap() 是 BGRA。单个杂色、耗尽后全黑的腿条均交给正常识别。
function raidHudImage(img) {
  const { width, height } = img.getSize();
  if (width !== 2560 || height !== 1440) return false;
  const pixels = img.toBitmap();
  if (pixels?.length !== width * height * 4) return false;
  let arms = 0, legs = 0;
  for (let x = 68; x < 263; x++) {
    const a = (1371 * width + x) * 4, l = (1383 * width + x) * 4;
    if (pixels[a] === 127 && pixels[a + 1] === 111 && pixels[a + 2] === 32) arms++;
    const b = pixels[l], g = pixels[l + 1], r = pixels[l + 2];
    if ((b === 102 && g === 124 && r === 31) || (b === 14 && g === 14 && r === 166)) legs++;
    else if (b || g || r) return false;
  }
  if (arms < 4 || legs < 4) return false;
  // 局内也能打开任务页。列表行、剧情勾选框等冲突证据优先，宁可多做 OCR。
  for (const box of [questListBox(width, height), traderListBox(width, height)]) {
    if (detectRows(pixels, width, height, box).some(row => row.h <= height * .12)) return false;
  }
  return !storyCheckboxes(width, height, pixels).length;
}

function raidShotCandidate(name, modifiedAt, seenAt, startedAt) {
  return startedAt > 0 && modifiedAt >= startedAt && modifiedAt <= seenAt + 2000 &&
    seenAt - modifiedAt <= 65000 && !!observation(name, modifiedAt);
}

const traders = [/俄商|普拉波|帕拉波|prapor/i, /医生|治疗师|therapist/i, /黑商|销赃人|fence/i,
  /滑雪|skier/i, /维和|peacekeeper/i, /机械师|枪匠|mechanic/i, /服装商|拉格曼|ragman/i, /耶格|猎人|jaeger/i];

function classifyShot(text, grid = false) {
  const s = String(text || '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
  // 底部导航同时有交易、角色、藏身处，不能用单个导航词判断当前页。
  if (isFleaPage(s)) return 'traders';
  if (/主要目标|主线目标|mainobjectives|可选目标/.test(s) && /章节|剧情|chapter|storyline/.test(s)) return 'story';
  // 交易页上方也会有一整排商人头像，先判断商人任务的专有控件。
  if (/显示已完成|显示未解锁/.test(s) && /行动任务|核心任务|准备就绪|进行中/.test(s)) return 'trader';
  if (isPlayerOverview(s) || /当前经验值|currentexp/.test(s) && /剩余经验值|remainingexp/.test(s)) return 'traders';
  // 角色任务列表里常有多位商人的名字，任务名中的「枪匠」「猎人」也会凑够三个。优先认完整表头。
  if (/任务地点状态进度|(?:tasks?|quests?)locationstatusprogress/.test(s)) return 'character';
  if (/商人总览|traderoverview/.test(s) || traders.filter(re => re.test(s)).length >= 3 &&
      /声望|忠诚|信誉|standing|loyalty|商人|traders|[+-]?\d[.,]\d\d/.test(s)) return 'traders';
  // 滚动到底栏右侧后，发电机、工作台等早期设施可能全部在屏外。
  if (/建造条件|升级条件/.test(s) && /圣诞树|太阳能|情报中心|武器架|图书馆|比特币矿/.test(s)) return 'hideout';
  if (/藏身处/.test(s) && /锁定中/.test(s) &&
      [/scav宝箱/, /比特币矿场/, /健身区/, /图书馆/, /太阳能/, /空气过滤单元/, /荣耀展柜/].filter(re => re.test(s)).length >= 2) return 'hideout';
  if (/已建成|未建造|已建造|待建造|已建区|builtareas/.test(s) ||
      [/发电机|generator/, /工作台|workbench/, /医疗站|medstation/, /通风|vents/, /卫生间|lavatory/].filter(re => re.test(s)).length >= 2) return 'hideout';
  if (/任务|quests|tasks/.test(s) && /接受任务|交付任务|完成任务|任务奖励|任务详情|acceptquest|finishquest/.test(s)) return 'trader';
  if (/任务列表|进行中的任务|任务名称|activetasks|questlist/.test(s) ||
      /任务|tasks|quests/.test(s) && /地点|进度|location|progress/.test(s)) return 'character';
  if (grid || /仓库|stash/.test(s) && /装备|战术胸挂|口袋|pockets|gear|背包/.test(s)) return 'stash';
  return null;
}

// 支线和行动页都有相同的表头。先确认亮的是支线页签，再核对页签文字。
// 同一批滚动截图的页签像素一致，文字缓存只需读一次，不必每张都先识别整屏。
function sideTabSelected({ width, height, pixels }) {
  if (pixels?.length !== width * height * 4) return false;
  const green = (x, y) => pixels[4 * (Math.floor(y * height / 1440) * width + Math.floor(x * width / 2560)) + 1];
  let hits = 0;
  for (let x = 210; x <= 385; x += 25) {
    if (green(x, 75) > 145 && green(x, 75) - green(x, 118) > 65) hits++;
  }
  return hits >= 6 && green(165, 75) < 125 && green(430, 75) < 125;
}

// 先查结构，再只读能确认类型的小区域。非标准布局仍用原来的整图文字判断。
async function classifyImage({ width, height, pixels }, read, hints = {}) {
  const full = async () => {
    const raw = await read();
    if (raw == null) throw new Error('OCR 引擎未就绪');
    let data;
    try { data = JSON.parse(raw); } catch { /* 旧引擎只提供文本。 */ }
    const type = classifyShot(data?.text ?? raw);
    // 商人标定画布会缩小技能字样。保留通过校验的原图数值，避免再扫一次原图。
    if (type === 'traders' && data?.lines) hints.progress = parsePlayerProgress({ lines: data.lines, width, height });
    return type;
  };
  if (!(width >= 640 && height >= 480)) {
    // 小图低于仓库网格检测的最低分辨率，不能只凭导航文字写入仓库。
    const type = await full();
    return type === 'stash' ? null : type;
  }
  if (operationTabSelected({ width, height, pixels }) && await confirmOperationTab(width, height, read)) {
    hints.operationTab = true;
    return 'character';
  }
  if (sideTabSelected({ width, height, pixels })) {
    const side = await read({ x: Math.round(width * 240 / 2560), y: Math.round(height * 60 / 1440),
      w: Math.round(width * 158 / 2560), h: Math.round(height * 54 / 1440) });
    if (String(side || '').replace(/\s/g, '') === '支线任务') return 'character';
  }
  const bands = detectRows(pixels, width, height, traderListBox(width, height));
  if (bands.some(b => b.cls === CLASS.selected) &&
      bands.some(b => [CLASS.active, CLASS.done, CLASS.locked].includes(b.cls))) {
    const badge = await read(traderStatusBox(width, height));
    if (statusFromBadge(badge)) {
      hints.badge = badge;
      return 'trader';
    }
  }
  const first = storyCheckboxes(width, height, pixels)[0];
  if (first) {
    // 直接读详情也要用的章节和首组标题，避免每张图都额外识别大段剧情正文。
    const box = storyHeadingBox(height, first);
    if (box) {
      const header = await read(storyHeaderBox(width, height));
      const heading = await read(box);
      if (header && heading && classifyShot(header + '\n' + heading) === 'story') {
        hints.intro = { header, heading };
        return 'story';
      }
    }
    const title = await read({ x: 0, y: 0, w: Math.round(width * .42), h: Math.round(height * .46) });
    if (classifyShot(title) === 'story') return 'story';
  }
  const grid = detectStashRegions({ width, height, pixels });
  if (grid.some(r => r.kind === 'container')) return 'stash';
  // 商人交易页也有右侧仓库，先读顶部的商人栏，不能拿交易页覆盖库存。
  if (grid.length) {
    const top = await read({ x: 0, y: 0, w: Math.round(width * .65), h: Math.round(height * .21) });
    if (classifyShot(top) === 'traders') return 'traders';
    if (/装备|战术胸挂|口袋|pockets|gear|背包/i.test(top || '')) return 'stash';
  } else {
    const bar = await read({ x: 0, y: Math.floor(height * .87), w: width, h: Math.ceil(height * .13) });
    if (classifyShot(bar) === 'hideout') return 'hideout';
  }
  const type = await full();
  return type && type !== 'stash' ? type : grid.length ? 'stash' : null;
}

async function routeShots(files, identify, recognize) {
  const groups = new Map(), results = [], skipped = [], skippedGroups = [], unknown = [], raid = [];
  for (const file of files) {
    let type;
    try { type = await identify(file); } catch { /* 单张坏图不影响同批其他截图。 */ }
    if (type === 'raid-hud') { raid.push(file.name); skipped.push(file.name); continue; }
    if (!type) { unknown.push(file.name); skipped.push(file.name); continue; }
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(file);
  }
  if (raid.length) skippedGroups.push({ names: raid, reason: '识别到本局坐标和体力条，已跳过局内画面。原图已保留，可手动导入识别。' });
  if (unknown.length) skippedGroups.push({ names: unknown, reason: '未识别出截图类型' });
  for (const [type, batch] of groups) {
    try {
      const result = await recognize(type, batch);
      if (!result || result.ok === false) throw new Error(result?.error || '无结果');
      results.push({ type, names: batch.map(file => file.name), result });
    } catch (error) {
      const names = batch.map(file => file.name);
      skippedGroups.push({ names, reason: error.message });
      skipped.push(names.join('、') + '（' + error.message + '）');
    }
  }
  return { results, skipped, skippedGroups };
}

module.exports = { classifyShot, classifyImage, routeShots, raidShotCandidate, raidHudImage };
