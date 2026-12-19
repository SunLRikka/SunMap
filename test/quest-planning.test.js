const test = require('node:test');
const assert = require('node:assert/strict');
const { minRemainingPrereqs, planTaskNeeds } = require('../src/quest-planning');
const tasks = [{id:'start'}, {id:'a', requires:['start']}, {id:'b', requires:['start']},
  {id:'and', requires:['a','b']}, {id:'or', requiresAny:['and','a']},
  {id:'mix', requires:['b',['and','a']]}, {id:'collector', name:'收藏家', requires:['and']}];

test('minRemainingPrereqs 计算 AND / OR，交叉依赖只计一次，已接和可接均为零', () => {
  const n = minRemainingPrereqs(tasks);
  assert.equal(n.get('start'), 0);
  assert.equal(n.get('and'), 3);
  assert.equal(n.get('or'), 2);
  assert.equal(n.get('mix'), 3);
  const next = minRemainingPrereqs(tasks, { done:['start','a'], checked:['and'] });
  assert.equal(next.get('and'), 0);
  assert.equal(next.get('b'), 0);
  assert.equal(next.get('or'), 0);
});

test('商人任意任务数按阵营选分支，具名前置和已完成抵扣名额', () => {
  const source = ['a','b'].map(id => ({id, trader:'t', wikiRequirements:{tier:2}}));
  const any = {traderId:'t', options:[{tier:2,count:3,faction:'BEAR'}, {tier:2,count:2,faction:'USEC'}]};
  source.push({id:'goal',requires:['b'],wikiRequirements:{any}});
  assert.equal(minRemainingPrereqs(source, {done:['a'], faction:'USEC'}).get('goal'), 1);
  assert.equal(minRemainingPrereqs(source, {done:['a'], faction:'BEAR'}).get('goal'), 2);
});

test('收藏家优先，默认三项内临近、带√靠前，阈值和不带√开关可调整', () => {
  const rows = () => ({ x:['and','collector','b'].map(questId => ({questId, fir:questId!=='and'})) });
  assert.deepEqual(planTaskNeeds(rows(),tasks,{},{}).x.map(r=>[r.questId,r.priority]),
    [['collector',0],['b',1],['and',1]]);
  assert.deepEqual(planTaskNeeds(rows(),tasks,{},{nearQuestLimit:0,trackNonFir:false}).x.map(r=>r.priority), [0,2]);
});
