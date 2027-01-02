'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../data/inspection-stats.json');
const usage = require('../data/item-effects.json');
const { statPairs } = require('../renderer/common/inspection-stats.js');
const herring = '57347d9c245977448b40fa85';
const propital = '5c0e530286f7747fa1419862';

test('鲱鱼罐头的使用时间和正负值对应游戏检视', () => {
  assert.equal(stats[herring].category, '饮食 › 食物');
  assert.deepEqual(statPairs({...stats[herring],...usage[herring]}),[
    ['使用时间','5 秒',''], ['水分','-3','negative'], ['能量','+47','positive'],
  ]);
});

test('Propital 保留丢弃上限、两种治疗时效、三项技能及两种延迟副作用', () => {
  const facts = Object.fromEntries(statPairs({...stats[propital],...usage[propital]}));
  assert.equal(facts['战局中丢弃限制'],'最多 2 件');
  assert.equal(facts['使用时间'],'2 秒');
  for(const k of ['移除疼痛','移除脑震荡']) assert.equal(facts[k],'持续 240 秒');
  for(const k of ['双手颤栗','管视效应']) assert.equal(facts[k],'延迟 270 秒 / 持续 30 秒');
  assert.match(facts['生命恢复'],/持续 300 秒.*\+1\/秒/);
  for(const k of ['新陈代谢','健康','生命力']) assert.match(facts['技能「'+k+'」'],/持续 300 秒.*\+20/);
});

test('不把缺失值当作零，禁止丢弃与未收录分别处理',()=>{
  assert.deepEqual(statPairs({}),[]);
  assert.equal(statPairs({dropLimit:0})[0][1],'无法丢弃');
  for(const [id,record] of Object.entries(stats)) {
    const rows=statPairs({...record,...usage[id]});
    assert.doesNotMatch(JSON.stringify(rows),/NaN|undefined|Infinity/,id);
  }
});
