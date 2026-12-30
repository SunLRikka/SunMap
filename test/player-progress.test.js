'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyShot } = require('../src/shot-classifier');
const { parsePlayerProgress } = require('../src/player-progress-ocr');
const { languages,skills } = require('../renderer/common/progress-data');
const state = require('../renderer/common/player-state');
globalThis.AquaPlayerState = state;
globalThis.AquaTraderLevel = require('../renderer/common/trader-level');
const line = (text,x,y) => ({ text,box:[[x,y],[x+20,y],[x+20,y+10],[x,y+10]] });
const header = [line('当前经验值：',30,80),line('553,267',150,80),line('剩余经验值：24,711',450,80)];
const parse = lines => parsePlayerProgress({ lines,width:1000,height:1000 });

test('角色经验须与等级表相符，技能只匹配同栏的进度和等级', async () => {
  assert.equal(classifyShot(header.map(x=>x.text).join(' ')),'traders');
  assert.equal(parse([header[0],line('553,266',150,80),header[2]]),null);
  const data = parse([...header,line(skills.HideoutManagement,25,270),line('等级 15',30,330),
    line('10.78/100',355,330),line(skills.Shotgun,530,270),line('等级 1',531,330),line('6.34/20',860,330),
    line(skills.Health,560,530),line('等级 2',565,590),line('30/100',870,590)]);
  assert.equal(data.pmcLevel,21);
  assert.equal(data.pmcXp,553267);
  assert.deepEqual(data.skills,{ HideoutManagement:{level:15,xp:10.78},Shotgun:{level:1,xp:6.34} });
  const { levelProgress,playerBar } = await import('../renderer/common/player-status-editor.js');
  assert.equal(levelProgress(data.pmcLevel,data.pmcXp).left,24711);
  assert.equal(levelProgress(22,data.pmcXp),null);
  const view = playerBar(data,()=>'',true);
  assert.equal((view.match(/data-proposal="skill"/g)||[]).length,2);
  assert.match(view,/name="pmcXp"/);
  assert.deepEqual(parse(header).skills,{});
});

test('技能跨屏合并保留其他技能，冲突与越界值不得写入', () => {
  const row = {skillId:'Shotgun',level:1,xp:6.34};
  const initial = {pmcLevel:20, skills:{Strength:{level:0,xp:0}}};
  const next = state.mergePlayerStatusReview(initial,[row,row,{pmcXp:553267,pmcLevel:21}]);
  assert.equal(next.skills.Strength.xp,0);
  assert.equal(next.skills.Shotgun.xp,6.34);
  assert.equal(initial.pmcLevel,20);
  assert.throws(()=>state.mergePlayerStatusReview(next,[row,{...row,xp:2}]),/冲突/);
  for (const bad of [{xp:-1},{level:52},{xp:101},{skillId:'__proto__'}]) {
    assert.throws(()=>state.mergePlayerStatusReview(next,[{...row,...bad}]),/技能/);
  }
});

test('多图的角色、技能和已定位商人去重互补，矛盾数据保留来源，未定位商人不互相合并', async () => {
  const { collectProfileRows, playerBar } = await import('../renderer/common/player-status-editor.js');
  const traderId = state.TRADER_IDS.therapist;
  const shots = [
    { pmcLevel:21, skills:{ Strength:{level:0}, Health:{level:3,xp:1.2} }, traders:[{traderId,standing:0}] },
    { pmcXp:553267, skills:{ Strength:{xp:5.2}, Health:{xp:1.2,level:3} }, traders:[{traderId,level:2}] },
    { pmcLevel:21, pmcXp:553267, skills:{ Strength:{xp:5.2,level:0}, Barter:{level:null,xp:null} },
      traders:[{traderId,level:2,standing:0},{level:1},{level:1}] },
  ];
  const result = collectProfileRows(shots);
  assert.equal(result.count, 6);
  assert.equal(result.conflicts, 0);
  assert.deepEqual(result.pmcs,[{pmcLevel:21,pmcXp:553267,sources:[1,2]}]);
  assert.equal(result.skillRows.length,2);
  assert.deepEqual(result.skillRows[0], {skillId:'Strength',level:0,xp:5.2,sources:[1,2]});
  assert.equal(result.traders.length,3);
  assert.deepEqual(result.traders[0], {traderId,level:2,standing:0,sources:[1,2]});
  const conflict = collectProfileRows([...shots,{skills:{Strength:{level:0,xp:6}}}]);
  assert.equal(conflict.conflicts,1);
  const html = playerBar(conflict, () => '大妈', true);
  assert.equal((html.match(/data-skill="Strength"/g)||[]).length,2);
  assert.match(html,/图 4 · 冲突/);
  assert.doesNotMatch(html,/data-initial/);
});

test('新档显示 1 级与 0 经验，标准未练技能和其他条目分别折叠，0 级已有经验可见', async () => {
  const { playerBar } = await import('../renderer/common/player-status-editor.js');
  const { startingSkills, training } = require('../renderer/common/progress-data');
  assert.ok(startingSkills.every(id => skills[id] && training[id]));
  const html = playerBar({traders:{}, skills:{Strength:{level:0,xp:1},Endurance:{level:0,xp:0}}}, () => '');
  assert.match(html,/name="pmc"[^>]+data-initial="1" value="1"/);
  assert.match(html,/name="pmcXp"[^>]+data-initial="0" value="0"/);
  const [active,untrained,other] = html.split('<details class="skill-pool">');
  assert.match(active,/data-skill="Strength"/);
  assert.doesNotMatch(active,/data-skill="Endurance"|BEAR突击行动/);
  assert.match(untrained,/data-skill="Endurance"/);
  assert.ok(untrained.includes(training.Endurance));
  assert.match(other,/BEAR突击行动/);
  assert.match(other,/暂无可核实的解锁条件/);
  assert.deepEqual([0,1,8,9,50,-1,52,null].map(state.skillXpTarget),[10,20,90,100,100,null,null,null]);
});

test('手动与识别核对共用技能说明、图标与进度，资料库入口不提交表单', async () => {
  const { playerBar } = await import('../renderer/common/player-status-editor.js');
  const { skillInfo } = await import('../renderer/common/skill-catalog.js');
  const info = skillInfo('Strength');
  for (const review of [false,true]) {
    const html = playerBar({ traders:review ? [] : {}, skills:{ Strength:{ level:3,xp:14.25 } } }, () => '', review);
    const row = html.split('data-skill="Strength"')[1].split('</div>')[0];
    const link = row.match(/<button type="button" class="skill-link"[^>]*>.*?<\/button>/)?.[0];
    assert.ok(link?.includes('title="' + (info.description || info.training)));
    assert.match(link, /<img [^>]*Strength\.webp[^>]*><strong>力量<\/strong>/);
    assert.match(row, /class="skill-progress"[^>]*><progress aria-label="力量经验">/);
    assert.equal(row.includes('name="apply"'),review);
  }
});

test('物品角标语言均有本地数据，S2 文件图标存在，宿舍钥匙标对楼栋', () => {
  const buildings = require('../data/item-labels/buildings.json');
  const { items } = require('../data/economy-dump.json');
  for (const language of Object.keys(languages)) {
    const entries = require('../data/item-labels/'+language+'.json');
    assert.ok(Object.keys(entries).length>1000,language);
  }
  for (const [room,building] of [['218','三层宿舍楼'],['206','双层宿舍楼']]) {
    const key = items.find(i=>i.name === '宿舍'+room+'房间钥匙');
    assert.equal(buildings[key.id],building);
  }
  for (const name of ['项目 S2','技术 S2']) {
    const item = items.find(i=>i.short===name);
    for (const type of ['icon','grid']) {
      const file = require('node:path').join(__dirname,'../data/item-icons/',item.id+'-'+type+'.webp');
      assert.equal(require('node:fs').readFileSync(file).toString('ascii',8,12),'WEBP');
    }
  }
});
