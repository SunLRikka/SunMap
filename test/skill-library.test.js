'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startingSkills, skills } = require('../renderer/common/progress-data');
const { skillRecords, skillBoosts } = require('../renderer/common/skill-records');
const { skillInfo, skillProgress } = require('../renderer/common/skill-catalog');
const { matchSkills, skillDetailHtml, skillListHtml } = require('../renderer/common/skill-library');
const { parseIndex } = require('../tools/export-skill-catalog');
const { wikiLinks } = require('../renderer/common/wiki-links');

test('技能目录与标准角色一一对应，不把仅有译名的占位条目加入常规组', () => {
  assert.deepEqual(new Set(Object.keys(skillRecords)),new Set(startingSkills));
  const rows = matchSkills('', '', null);
  assert.equal(rows.length,35);
  assert.equal(new Set(rows.map(s=>s.wikiId)).size,rows.length);
  assert.deepEqual(['physical','combat','practical','mental'].map(g=>matchSkills('',g).length),[7,15,9,4]);
  for (const row of rows) {
    assert.ok(row.description && row.training && row.name);
    assert.match(row.wikiId,/^[a-f0-9]{24}$/);
  }
  assert.equal(skillInfo('__proto__'),null);
  assert.equal(matchSkills('smg','combat')[0].id,'SMG');
  assert.ok(matchSkills('未超重 冲刺','physical').some(s=>s.id==='Endurance'));
  assert.equal(matchSkills('', '', 'Barter').find(s=>s.id==='Barter').category, undefined);
  assert.equal(matchSkills(skills.Barter,'').some(s=>s.id==='Barter'),true);
  assert.equal(matchSkills('SMG','physical').length,0);
});

test('技能目录抓取只读分类和链接索引，缺项、错链、重复或限流页不覆盖有效快照', () => {
  const pages = Object.entries(skillRecords).map(([id, { category, wikiId, keywords }]) =>
    '<section class="skill-category-section" data-skill-category="' + category + '"><a class="skill-list-card" data-skill-name="' +
    skills[id] + ' ' + keywords + ' ' + wikiId + '" href="/skill/' + wikiId + '"></a></section>');
  assert.deepEqual(Object.keys(parseIndex(pages.join(''))),Object.keys(skillRecords));
  for (const html of [pages.slice(1).join(''), pages.join('') + pages[0], 'overload limit', pages.join('').replace('/skill/', '/item/')])
    assert.throws(()=>parseIndex(html));
});

test('技能经验按当前级滚动，满级单列，残缺或超范围的数据不画成有效进度', () => {
  assert.deepEqual(skillProgress(0,0),{current:0,target:10,left:10,elite:false});
  assert.equal(skillProgress(3,17.8).left,22.2);
  for (const level of [9,15,50]) assert.equal(skillProgress(level,8.9).target,100);
  assert.equal(skillProgress(51,null).elite,true);
  for (const args of [[0,11],[4,null],[null,3],[-1,0],[52,0],[2,NaN],[3,-1]])
    assert.equal(skillProgress(...args),null);
});

test('静态关联仅引用可跳转的任务和设施，训练加成不会误算拆墙补偿', () => {
  const tasks = new Set(require('../data/quests-dump.json').tasks.map(t=>t.id));
  const modules = new Set(require('../data/market-dump.json').hideout.modules.map(m=>m.normalizedName));
  for (const row of Object.values(skillRecords)) {
    for (const id of row.rewards || []) assert.ok(tasks.has(id));
    for (const r of row.requirements || []) assert.ok(tasks.has(r.taskId) && r.level>0);
    for (const f of row.facilities || []) assert.ok(modules.has(f.module) && f.level>0);
  }
  for (const b of Object.values(skillBoosts).flat()) assert.ok(modules.has(b.module));
  assert.equal(skillBoosts.physical.find(b=>b.module==='defective-wall').percent,-3);
  assert.equal(skillInfo('Health').requirements[0].level,10);
});

test('技能详情按档案绘制进度、任务与双 Wiki，缺可靠链接时展示分类页并转义动态文本', () => {
  const row = skillInfo('Endurance');
  const [zh,en] = wikiLinks({type:'skill',id:row.wikiId});
  assert.ok(!zh.fallback && zh.url.endsWith('/skill/'+row.wikiId));
  assert.ok(!en.fallback && en.url.endsWith('/Endurance'));
  const other = wikiLinks({type:'skill',id:'unlisted'})[1];
  assert.ok(other.fallback && other.url.endsWith('/Character_skills'));
  const values = { Endurance:{level:3,xp:17.8} };
  const detail = skillDetailHtml(row,{playerStatus:{skills:values}},new Map([[row.rewards[0],{name:'<img onerror>'}]]),{});
  assert.match(detail,/22\.2 点升至 4 级/);
  assert.match(detail,/&lt;img onerror&gt;/);
  assert.match(detail,/data-skill-module="air-filtering-unit"/);
  assert.match(detail,/\/wiki\/Endurance/);
  const html = skillListHtml([row],'physical',row.id, values);
  assert.match(html,/data-skill-id="Endurance" aria-pressed="true"/);
  assert.match(html,/17\.8 \/ 40/);
  assert.match(skillDetailHtml(skillInfo('Barter'),null,null,{}),/中文 Wiki（分类）/);
});
