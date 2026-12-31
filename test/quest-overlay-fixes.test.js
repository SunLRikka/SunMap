'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { overlayObjectiveCount, correctQuestObjectives } = require('../src/quest-overlay-fixes');
const { tasks } = require('../src/quests-data').load(require.resolve('../data/quests-dump.json'));

test('补录数量只读明确的计数和货币，保留已有结构化数量', () => {
  for (const [text, count] of [
    ['上交 1,000,000 卢布',1000000], ['上交 2000 美元',2000], ['PMC 狗牌（等级 30 级或更高）3 个',3],
    ['上交 SVDS 7.62x54 半自动狙击步枪 4 把',4], ['合计击杀 10 名 Scav',10], ['一命消灭 PMC 2 名而不死亡',2],
    ['上交 20,00 卢布',1], ['在宿舍 105 房内藏匿疫苗',1], ['获得V3 U盘',1], ['上交 1.5 个',1],
  ]) assert.equal(overlayObjectiveCount(text), count, text);
  const task = { objectives:[{ text:'上交药膏 3 个',count:1 },{ text:'消灭 PMC 2 名',count:4 }] };
  correctQuestObjectives(task);
  assert.deepEqual(task.objectives.map(o => o.count),[1,4]);
  task._eftarkov = {};
  correctQuestObjectives(task);
  assert.deepEqual(task.objectives.map(o => o.count),[3,4]);
});

test('全量任务目标的明示件数与加载数量一致，网页补录在重抓后使用同一数量', () => {
  for (const task of tasks) for (const o of task.objectives) {
    const amount = /([\d,，]+)\s*(?:名|个|只|次|美元|卢布|欧元|把)\s*$/.exec(o.text);
    if (amount) assert.equal(o.count,Number(amount[1].replace(/[,，]/g,'')),task.name + ' ' + o.text);
    if (task._eftarkov) assert.equal(overlayObjectiveCount(o.text),o.count,o.text);
  }
  const counts = name => tasks.find(t => t.name === name).objectives.map(o => o.count);
  assert.deepEqual(counts('万圣节：蒙蔽敌人'),[1,2,3,3,3,3]);
  assert.deepEqual(counts('无法接通的号码'),[3,1,3]);
});

test('新起点的任意地图击杀不沿用同任务其他撤离和转移目标的地图', () => {
  const stages = tasks.filter(t => t._eftarkov && t.name.startsWith('新起点'));
  assert.ok(stages.some(t => t.objectives.some(o => /任意地图击杀 PMC 20 名/.test(o.text))));
  for (const task of stages) for (const o of task.objectives) {
    if (/^任意地图/.test(o.text)) assert.deepEqual(o.maps,[]);
    if (o.text.includes('撤离实验室')) assert.ok(o.maps.length);
  }
});

test('成功的关键的交付序号跟随任务道具，情报之源区分两张图的载具撤离', () => {
  const books = tasks.find(t => t.name === '成功的关键').objectives;
  const gives = books.filter(o => o.type === 'giveQuestItem');
  assert.deepEqual(gives.map(o => o.text),['上交服装设计手册（一）','上交服装设计手册（二）']);
  for (const give of gives) {
    assert.ok(books.some(o => o.type === 'findQuestItem' && o.item === give.item && o.text.endsWith(give.text.slice(2))));
  }
  const exits = tasks.find(t => t.name === '情报之源').objectives;
  assert.match(exits.find(o => o.text.includes('通往北方的路')).text,/^在海岸线/);
  assert.match(exits.find(o => o.text.includes('通往军事基地的路')).text,/^在灯塔/);
});

test('BTR 司机的灯塔任务沿用原目标和三个调查点，击杀继承正确数量，隐藏剧情条件不生成支线', () => {
  const driver = require('../data/quests-dump.json').traders.find(t=>t.slug==='btr-driver');
  const review = tasks.find(t => t.name === '真实评价');
  const next = tasks.find(t => t.name === '我即 BTR');
  assert.equal(review.trader,driver.id);
  assert.equal(next.trader,driver.id);
  assert.equal(review.nameEn,'Honest Review');
  assert.ok(review.maps.length === 1 && require('../data/quests-dump.json').maps[review.maps[0]].key === 'lighthouse');
  assert.deepEqual(next.maps,review.maps);
  assert.deepEqual(next.requires,[review.id]);
  assert.deepEqual(review.requires,[]);
  assert.deepEqual(review.objectives.map(o=>o.zones.length),[1,1,1,0]);
  assert.equal(review.objectives.at(-1).type,'dialogue');
  assert.deepEqual(next.objectives.map(o=>[o.type,o.count]),[['shoot',15],['dialogue',1]]);
  assert.deepEqual(next.objectives[0].maps,review.maps);
});
