
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { applyQuestsOverlay } = require('../src/quests-data');
const { dinner } = require('../data/holiday-2026.json');
const { targets, extract, check, batch } = require('../tools/check-task-wikis');
const { parseTask } = require('../tools/fetch-task-guides');
const briefs = require('../data/task-briefs.json');
const guides = require('../data/task-guides.json').guides;
const data = path.join(__dirname, '..', 'data');
const dump = structuredClone(require('../data/quests-dump.json'));
applyQuestsOverlay(dump, data);

test('收藏家新增五款战局海报，任务、库存和背包需求一致，重复合入保留上游目标', () => {
  const { addHolidayNeeds } = require('../src/holiday-content');
  const { taskNeedSummaryFor } = require('../src/quest-inventory');
  const req = structuredClone(require('../data/requirements-dump.json'));
  addHolidayNeeds(addHolidayNeeds(req));
  const copy = structuredClone(dump);
  const task = copy.tasks.find(t => t.id === briefs.collector.id);
  const first = task.objectives.find(o => o.itemIds.includes(briefs.collector.items[0].item));
  first.id = 'upstream';
  applyQuestsOverlay(copy, data);
  assert.equal(task.objectives.length, 49);
  assert.equal(task.objectives.find(o => o.itemIds.includes(briefs.collector.items[0].item)).id, 'upstream');
  for (const {item} of briefs.collector.items) for (const mode of ['regular','pve']) {
    const needs = taskNeedSummaryFor({dump:req, tasks:copy.tasks, mode, itemId:item});
    assert.equal(needs.firRequired, 1);
    assert.equal(needs.rows[0].questId, task.id);
  }
});

test('撤退失败按森林转移和两营房中心导航，未核实的判定范围不画框，保留更新后的实测区域', () => {
  const {correctQuestObjectives} = require('../src/quest-overlay-fixes');
  const task = dump.tasks.find(t => t.name.endsWith('撤退失败'));
  const transit = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='reserve').detail.transits.find(t=>t.description==='前往森林');
  const expected = [transit.position,{x:190.63,y:-6.1,z:-215.35},{x:159.31,y:-6.13,z:-236.05}];
  assert.deepEqual(task.objectives.map(o=>o.zones[0]).map(({x,y,z})=>({x,y,z})), expected);
  for (const obj of task.objectives) {
    const zone = obj.zones[0];
    assert.equal(zone.outline.length,0);
    assert.ok(!('top' in zone) && !('bottom' in zone));
    assert.ok(zone.imageUrl);
  }
  const revised = structuredClone(require('../data/quests-overlay.json').tasks.find(t=>t.id===task.id));
  revised.objectives[0].zones[0].outline[0][0]++;
  revised.objectives[1].zones[0].y = -6;
  revised.objectives[2].zones[0].map = 'other';
  const before = structuredClone(revised);
  correctQuestObjectives(revised);
  assert.deepEqual(revised,before);
});

test('七个新任务保留英文搜索，十二张图按目标与地图唯一挂接，跨图攻略使用当前坐标', async () => {
  const { taskBriefGuide } = await import('../renderer/common/quest-briefs.js');
  const { buildQuestIndex, matchLine } = require('../src/quest-shot');
  const index = buildQuestIndex(dump.tasks);
  const manifest = require('../data/task-shots/manifest.json');
  const shots = new Set();
  for (const [id, brief] of Object.entries(briefs.tasks)) {
    const task = dump.tasks.find(t => t.id === id);
    assert.equal(task.name, brief.title);
    assert.equal(task.nameEn, brief.original);
    for (const label of [task.name, task.nameEn]) assert.equal(matchLine(label, index).tasks[0].id, id);
    const guide = taskBriefGuide(task);
    assert.ok(guide.hints.length);
    assert.equal(guide.guideHtml.match(/data-map=/g)?.length || 0, Object.keys(brief.points).length);
    for (const [objectiveId, note] of Object.entries(brief.points)) {
      const obj = task.objectives.find(o => o.id === objectiveId);
      const point = [...obj.zones, ...obj.spots].find(p => p.map === note.map);
      assert.equal(point.imageUrl, 'app://data/task-shots/' + note.shot + '.webp');
      assert.ok(guide.guideHtml.includes('data-x="' + point.x + '" data-z="' + point.z + '"'));
      assert.equal(fs.statSync(path.join(data, 'task-shots', note.shot + '.webp')).size, manifest.sizes[note.shot].bytes);
      shots.add(note.shot);
    }
  }
  assert.equal(shots.size, 12);
  const task = structuredClone(dump.tasks.find(t => t.name.endsWith('撤退失败')));
  const obj = task.objectives[0];
  obj.zones.push({ ...obj.zones[0], x: 0 });
  assert.equal(taskBriefGuide(task).guideHtml.match(/data-map=/g).length, 2);
});

test('圣诞晚餐暂用卡沿用六种战局内交付数量，缺失的奖励与前置不猜测', async () => {
  const { taskBriefGuide, demandRowsHtml } = await import('../renderer/common/quest-briefs.js');
  const task = dump.tasks.find(t => t.id === dinner.id);
  const guide = taskBriefGuide(task);
  assert.ok(guide.provisional && !guide.rewardsHtml);
  const html = demandRowsHtml(guide.sections[0], task);
  assert.deepEqual([...html.matchAll(/<b>×(\d+)<\/b>/g)].map(m => Number(m[1])), dinner.recipe.map(r => r.count));
  assert.equal(html.match(/战局中找到/g).length, dinner.recipe.length);
});

test('光之暗面三图钥匙分别为三选一、二选一和固定钥匙，所有已收录需求逐件可点', async () => {
  const { demandRowsHtml } = await import('../renderer/common/quest-briefs.js');
  const task = dump.tasks.find(t => t.name.endsWith('光之暗面'));
  assert.deepEqual(task.objectives.map(o => o.requiredKeys[0].length), [3, 2, 1]);
  const html = guides[task.id].sections.map(s => demandRowsHtml(s, task, id => dump.maps[id].name)).join('');
  for (const [text, count] of [['储备站 · 3 选 1', 3], ['塔科夫街区 · 2 选 1', 2], ['海关', 1]]) {
    assert.equal(html.split(text).length - 1, count);
  }
  assert.equal(html.match(/data-key-info/g).length, 6);
  assert.match(html, /无商人出售.*<b>×3/);
  for (const g of Object.values(guides)) for (const s of g.sections) {
    if (!['物品需求','钥匙需求'].includes(s.title)) continue;
    const rows = demandRowsHtml(s);
    assert.ok(rows && !rows.includes('任务需要用到此'), g.name);
    assert.equal(rows.match(/class="qg-demand"/g).length, s.html.match(/data-item=/g).length / 2);
  }
  assert.equal(demandRowsHtml({title:'钥匙需求', html:'需要特别说明'}), '');
});

test('中文新式多卡保留目标顺序、全部图片与说明，拒绝目录页及英文非任务页', () => {
  const cards = [1,2].map(i => '<article class="task-og-card"><div class="task-og-name">营房' + i +
    '</div><div class="task-og-desc">房间中央</div><div class="task-og-images rich-guide-content"><img src="/uploads/infoImg/' + i + '.webp"></div></article>');
  const g = parseTask(cards.join(''), 'demo');
  assert.ok(g.guideHtml.includes('营房2') && g.guideHtml.includes('房间中央'));
  assert.deepEqual(g.shots, ['1','2']);
  const task = targets()[0];
  assert.equal(extract('zh', '<h1>任务列表</h1>', task), null);
  assert.equal(extract('en', '<h1>Quests</h1>', task), null);
  const en = '<h1>' + task.name + '</h1><h2><span>Objectives</span>[edit]</h2><ul><li>1 <b>sample</b></li></ul>';
  assert.deepEqual(extract('en', en, task).objectives, ['1 sample']);
});

test('双语巡检串行限速，403、429 或服务器错误后停掉对应站点，不写入正式快照', async () => {
  const rows = await check(targets(), async () => new Response('overload limit'), async () => {});
  assert.equal(rows.length, 2);
  const dates = ['2026-12-29','2027-01-01','2027-01-05','2027-01-08'];
  assert.equal(new Set(dates.flatMap(d => batch(targets(), new Date(d))).map(t=>t.id)).size, targets().length);
  for (const status of [403, 429, 503, 579]) {
    const delays = [];
    const result = await check(targets().slice(0,3), async url => ({ status: url.includes('fandom') ? status : 404 }), async ms => delays.push(ms));
    assert.equal(result.filter(r => r.lang === 'en').length, 1);
    assert.equal(result.filter(r => r.lang === 'zh').length, 2);
    assert.deepEqual(delays, [30000, 30000]);
  }
});
