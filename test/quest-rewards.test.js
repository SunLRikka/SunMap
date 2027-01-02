'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { holidayIds, christmasGate } = require('../renderer/common/christmas-rules');
const snapshot = require('../data/task-rewards.json');
const guides = require('../data/task-guides.json').guides;
const market = require('../data/market-dump.json');
const raw = structuredClone(require('../data/quests-dump.json'));
applyQuestsOverlay(raw, path.join(__dirname,'../data'));
const catalog = createQuestCatalog(raw.tasks);
const map = fs.readFileSync(require.resolve('../renderer/map.js'),'utf8');
const cut = (start,end) => map.slice(map.indexOf(start),map.indexOf(end,map.indexOf(start)));
const reward = import('../renderer/common/quest-rewards.js');

test('按模式逐项检查可见任务的奖励，所有可跳转的配方必须匹配同一档的产物', async () => {
  const { questRewardsHtml } = await reward;
  const { taskBriefGuide } = await import('../renderer/common/quest-briefs.js');
  for (const mode of ['regular','pve','pvps']) {
    let jumps = 0;
    for (const task of catalog.forMode(mode,{})) {
      const entry = snapshot[mode][task.id] || snapshot.common[task.id];
      const guide = guides[task.id] || taskBriefGuide(task);
      const html = questRewardsHtml(guide?.rewardsHtml,raw.wikiRewardNames,{snapshot,mode,taskId:task.id});
      assert.match(html,/class="qg-reward-row"/,mode+' '+task.name);
      assert.doesNotMatch(html,/undefined|NaN|>[a-f0-9]{24}<\/a>|任务物品<\/a>/,task.name);
      if (entry?.reference) assert.match(html,/英文 Wiki 同名任务参考/);
      for (const [label,table] of [['解锁藏身处制作',market.crafts],['解锁交换配方',market.barters]]) {
        for (const value of entry?.[label] || []) for (const key of value.recipe || []) {
          assert.ok(table.some(r=>r.mode===mode && r.id===key && r.reward[0].item===value.id),task.name);
          assert.ok(html.includes('data-quest-recipe="'+key+'"'),task.name);
          jumps++;
        }
      }
    }
    assert.ok(jumps > 80);
  }
});

test('振奋精神按档展示完整的制作奖励，背包保留两套候选，不将两条都视为解锁', async () => {
  const {questRewardsHtml} = await reward;
  const {taskBriefGuide} = await import('../renderer/common/quest-briefs.js');
  const taskId = holidayIds.振奋精神;
  for (const mode of ['regular','pve','pvps']) {
    const guide = taskBriefGuide(catalog.forMode(mode).find(t=>t.id===taskId));
    assert.deepEqual(guide.hints,[]);
    const html = questRewardsHtml(null,{}, { snapshot,taskId,mode });
    assert.match(html,/10,000 EXP/);
    assert.match(html,/165,000 ₽/);
    assert.match(html,mode==='pvps' ? /SJ12/ : /SJ6/);
    assert.doesNotMatch(html,mode==='pvps' ? /SJ6/ : /SJ12/);
    assert.match(html,/data-item-copy="Mystery Ranch Terraframe/);
    assert.match(html,/data-quest-item="[a-f0-9]{24}"/);
    const entries = snapshot[mode][taskId].解锁藏身处制作;
    assert.equal(entries.length,mode==='pvps'?9:12);
    const pack = entries.find(e=>e.recipe?.length===2);
    assert.ok(pack);
    for (const key of pack.recipe) {
      const recipe = market.crafts.find(r=>r.mode===mode && r.id===key);
      assert.equal(christmasGate(recipe,mode).taskUnlock,undefined);
    }
    assert.ok(html.includes('配方 1') && html.includes('配方 2'));
  }
});

test('角色等级与累计经验一致时显示本级、跨多级和满级边界，不改档案', async () => {
  const { forecastLevel } = await import('../renderer/common/level-progress.js');
  const { questRewardsHtml } = await reward;
  const {levels} = require('../renderer/common/progress-data');
  const player = Object.freeze({pmcLevel:1,pmcXp:200});
  const display = (status, amount) => questRewardsHtml('奖励 <i></i> 经验值 +'+amount+' EXP',{}, {player:status});
  assert.match(display(player,300),/1 级 20\.0% → 1 级 50\.0% · 还差 500 经验升级/);
  assert.match(display(player,800),/2 级 0\.0%/);
  assert.match(display(player,'10,000'),/4 级/);
  assert.equal(forecastLevel(player,10000).after.current,10200-levels.slice(0,4).reduce((a,b)=>a+b,0));
  for (const status of [null,{pmcLevel:1},{pmcXp:200},{pmcLevel:2,pmcXp:200}]) {
    assert.doesNotMatch(display(status,300),/qg-xp-forecast/);
  }
  const max = levels.reduce((a,b)=>a+b,0);
  assert.match(display({pmcLevel:levels.length-1,pmcXp:max-1},5),/满级/);
  assert.doesNotMatch(display({pmcLevel:levels.length,pmcXp:max},5),/qg-xp-forecast/);
});

test('无攻略时也能看奖励，取当前档经验，配方按钮将同一模式和真实配方 ID 交给资料库', async () => {
  const task = catalog.find(holidayIds.振奋精神);
  const ctx = { ...await reward, quest:{rewards:snapshot, progressMode:'pvps',dump:raw},
    state:{gameMode:'pve',cfg:{playerStatusByMode:{pvps:{pmcLevel:1,pmcXp:0}}}} };
  vm.runInNewContext(cut('function questGuideHtml(', '/** 攻略里的地图深链'),ctx);
  const html = ctx.questGuideHtml(null,task);
  assert.match(html,/预计 1 级/);
  const [, questRecipe, tab] = html.match(/data-quest-recipe="([^"]+)" data-tab="([^"]+)"/);
  const button = { dataset:{questRecipe,tab} };
  let target;
  vm.runInNewContext(cut("for (const button of card.querySelectorAll('[data-quest-recipe]')", "for (const a of [...card.querySelectorAll('.qg-rich a[data-item]')"),
    {...ctx,card:{querySelectorAll:selector=>selector==='[data-quest-recipe]'?[button]:[]},api:{openLibrary:o=>{target=o;}}});
  button.onclick();
  assert.deepEqual({...target},{tab:'craft',mode:'pvps',id:questRecipe});
  assert.ok(market.crafts.some(row=>row.mode==='pvps' && row.id===target.id));
});
