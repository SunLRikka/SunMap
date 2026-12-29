'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dump = require('../data/quests-dump.json');
require('../src/quests-data').applyQuestsOverlay(dump, require('node:path').resolve(__dirname, '../data'));
const task = name => dump.tasks.find(t=>t.name === name);
const colleagues = task('同事');
const [resort, pier, villa, exit] = colleagues.objectives;
const progress = import('../renderer/common/quest-progress.js');

test('同事撤离前必须到齐三处，不限顺序，撤销一个点也撤销撤离确认', async () => {
  const { progressOf, saveObjectiveCount, raidExitBlocked } = await progress;
  const p = progressOf({}, 'pve');
  const set = (o, v=true, save=async()=>{}) => saveObjectiveCount(p,o,v,save,[],colleagues);
  assert.equal(colleagues.sameRaid.exitId, exit.id);
  assert.match(colleagues.sameRaid.hint,/顺序不限.*幸存撤离/);
  await set(villa); await set(pier);
  await assert.rejects(set(exit), /先在本局/);
  await set(resort);
  assert.equal(raidExitBlocked(colleagues,exit.id,p.completedObjectives),false);
  await set(exit);
  await assert.rejects(set(pier,false,async()=>{throw Error('fail');}));
  assert.equal(p.completedObjectives.size,4);
  await set(pier,false);
  assert.deepEqual([...p.completedObjectives].sort(),[villa.id,resort.id].sort());
});

test('同局记录不因回放和重连丢失，下一局只清未完成组，保留整任务、普通任务及一命任务', async () => {
  const { progressOf, serializeByMode, resetIncompleteRaidGoals } = await progress;
  const p = progressOf({},'pve');
  const retained = ['麻醉','大甩卖','护送','狙击疯魔','塔科夫神射手 - 7'].map(task);
  for(const t of retained) {
    assert(!t.sameRaid,t.name);
    p.completedObjectives.add(t.objectives[0].id);
  }
  const dog = task('流浪狗');
  p.done.add(dog.id);p.completedObjectives.add(dog.objectives[0].id);
  const ids = [...p.completedObjectives];
  p.raidProgressAt = 100;
  p.completedObjectives.add(pier.id);
  const hard = task('生存者之路 - 硬汉').objectives[0];
  p.objectiveSubmittedCounts.set(hard.id,2);
  const loaded = progressOf({byMode:serializeByMode({pve:p})},'pve');
  const advance = at => resetIncompleteRaidGoals(loaded,dump.tasks,{at});
  assert(!advance(99));
  assert(loaded.completedObjectives.has(pier.id));
  assert(advance(101));
  assert.deepEqual([...loaded.completedObjectives],ids);
  assert(!loaded.objectiveSubmittedCounts.has(hard.id));
  for (const o of colleagues.objectives) loaded.completedObjectives.add(o.id);
  assert(!advance(102));
  assert(loaded.completedObjectives.has(exit.id));
});

test('过图保留同场转移任务，真正换局才清除，携带等可选项不阻塞撤离', async () => {
  const {progressOf,resetIncompleteRaidGoals,raidExitBlocked} = await progress;
  const p=progressOf({},'pve');
  const cross=['此路是我开！','街区之下','新路线，新机遇','化工厂的秘密','卑鄙的外乡人','逐光而行 - 斩断羽翼'];
  assert.match(task('新路线，新机遇').sameRaid.hint,/幸存撤离或继续转移/);
  for(const name of cross){
    const t=task(name);
    assert.equal(t.sameRaid.transfer,true,name);
    assert.equal(t.sameRaid.exitId,undefined,name);
    p.completedObjectives.add(t.objectives[0].id);
  }
  assert(!resetIncompleteRaidGoals(p,dump.tasks,{at:1,keepTransfers:true}));
  assert.equal(p.completedObjectives.size,cross.length);
  assert(resetIncompleteRaidGoals(p,dump.tasks,{at:2}));
  assert.equal(p.completedObjectives.size,0);
  const t=task('以牙还牙');
  for(const o of t.objectives)if(!o.optional&&o.type!=='extract')p.completedObjectives.add(o.id);
  assert(!raidExitBlocked(t,t.sameRaid.exitId,p.completedObjectives));
  assert.equal(dump.tasks.filter(t=>t.name==='猎人之路 - 管理者' && t.sameRaid).length,1);
});
