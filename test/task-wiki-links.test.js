'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../src/quests-data');
const { taskOriginal } = require('../renderer/common/display-names');
const { taskWikiOptions, wikiLinks, wikiButtonsHtml, appendWikiButtons } = require('../renderer/common/wiki-links');
const { tasks } = load(require.resolve('../data/quests-dump.json'));
const { storylines } = require('../data/storylines.json');
const { taskPages } = require('../renderer/common/wiki-pages');
const enSite = 'https://escapefromtarkov.fandom.com/wiki/';
const zhSite = 'https://www.eftarkov.com/';

test('任务行提示复用后仍能切换补录来源和转生阶段', () => {
  const {taskWikiHint} = require('../renderer/common/wiki-links');
  const task={id:'a'.repeat(24),nameEn:'New Beginning',prestigeStage:1};
  assert.match(taskWikiHint(task),/eftarkov/);
  assert.doesNotMatch(taskWikiHint(task,true),/eftarkov/);
  task.prestigeStage=2;
  assert.match(taskWikiHint(task,true),/Prestige_2/);
  task.wiki=enSite+'Customs';
  assert.equal(taskWikiHint(task,true),task.wiki);
});

test('活动任务和头盔按 ID 区分英文详情，屏蔽编辑页及特殊页面', () => {
  const task=tasks.find(t=>t.name==='万圣节：巧合？');
  const en=wikiLinks(taskWikiOptions(task,true))[1];
  assert.equal(en.url,enSite+'Halloween%3A_Coincidence%3F');
  const item=require('../data/economy-dump.json').items.find(i=>i.nameEn==='Galvion Caiman Hybrid helmet (Grey)');
  assert.equal(wikiLinks({type:'item',id:item.id,en:item.wiki})[1].url,enSite+'Galvion_Caiman_Hybrid_helmet_(Grey)');
  assert.equal(wikiLinks({type:'map'})[1].url,enSite+'Maps');
  assert.equal(wikiLinks({en:enSite+'Special%3AExport'})[1].fallback,true);
  assert.equal(wikiLinks({en:enSite+'Customs?action=edit#Dorms'})[1].url,enSite+'Customs#Dorms');
});

test('真实评价的地图按钮和资料库链接直达 Honest Review', () => {
  const task = tasks.find(t => t.name === '真实评价');
  const input = taskWikiOptions(task);
  const expected = [zhSite + 'task/' + task.id, enSite + 'Honest_Review'];
  assert.deepEqual(wikiLinks(input).map(l => l.url), expected);
  const html = wikiButtonsHtml(input);
  assert.deepEqual([...html.matchAll(/data-url="([^"]+)"/g)].map(m => m[1]), expected);
  assert.doesNotMatch(html, /分类/);
  const opened = [];
  function node() {
    return { dataset: {}, children: [], append(child) { this.children.push(child); },
      addEventListener(event, handler) { this[event] = handler; } };
  }
  const parent = node();
  appendWikiButtons(parent, input, url => opened.push(url), { createElement: node });
  for (const button of parent.children[0].children) button.click();
  assert.deepEqual(opened, expected);
});

test('合并目录保留英文详情，补录模式共用原版页，转生任务按阶段区分', () => {
  const known = new Set(tasks.map(t => t.wiki).filter(url => url?.startsWith(enSite)));
  for (const task of tasks) {
    const input = taskWikiOptions(task);
    const [zh, en] = wikiLinks(input);
    const shown = { ...task, name: '自定义名称', nameEn: taskOriginal(task) };
    assert.deepEqual(wikiLinks(taskWikiOptions(shown)), [zh, en], task.name);
    assert.equal(zh.fallback, !!task.wikiBrief?.provisional, task.name);
    if (Object.hasOwn(taskPages, task.id)) {
      assert.equal(decodeURIComponent(new URL(en.url).pathname.slice(6)).replaceAll('_', ' '), taskPages[task.id]);
      assert.equal(en.fallback, false);
    } else if (known.has(task.wiki)) {
      assert.equal(en.url, task.wiki, task.name);
    } else if (task.prestigeStage) {
      assert.equal(en.url, enSite + 'New_Beginning_(Prestige_' + task.prestigeStage + ')', task.name);
    } else if (task.nameEn?.endsWith(']')) {
      assert.ok(known.has(en.url), task.name);
      assert.equal(decodeURIComponent(en.url.slice(enSite.length)).replaceAll('_', ' '),
        task.nameEn.split(' [')[0], task.name);
    } else if (!task.nameEn && !task.wikiBrief?.original) {
      assert.equal(en.url, enSite + 'Quests', task.name);
      assert.equal(en.fallback, true, task.name);
    } else {
      assert.equal(en.fallback, false, task.name);
    }
  }
});

test('英文原名可作别名，网址、中文展示名和缺失值不能作为页名', () => {
  const alias = { nameEn: '我即 BTR', wikiBrief: { original: "I'm Something of a BTR Myself" } };
  assert.equal(wikiLinks(taskWikiOptions(alias))[1].url, enSite + "I'm_Something_of_a_BTR_Myself");
  assert.equal(wikiLinks({ type: 'task', nameEn: ' Who  & Why? ' })[1].url, enSite + 'Who_%26_Why%3F');
  for (const nameEn of [null, '', 'BTR 司机', 'https://example.org', 'javascript:alert(1)', '[PVE ZONE]', 'Bad\ud800']) {
    const input = { type: 'task', en: 'https://example.org/wiki/Quest', nameEn };
    assert.match(wikiButtonsHtml(input), /英文 Wiki（分类）/);
    assert.deepEqual(wikiLinks({ ...input, sourcesOnly: true }), []);
  }
  assert.equal(wikiLinks({ type: 'item', nameEn: 'Honest Review' })[1].fallback, true);
});

test('剧情按章节 ID 直达双语详情，迷宫不会误入同名地图，未知章节仍标分类', () => {
  for (const sl of storylines) {
    const [zh, en] = wikiLinks({ type: 'story', id: sl.id });
    assert.equal(zh.url, zhSite + 'storyline/' + sl.id);
    assert.equal(en.fallback, false, sl.name);
    if (sl.name === '探秘“迷宫”') assert.equal(en.url, enSite + 'The_Labyrinth_(story_chapter)');
  }
  assert.equal(wikiLinks({ type: 'story', id: 'unknown' })[1].fallback, true);
});
