const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync('main.js','utf8');
const map = fs.readFileSync('renderer/map.js','utf8');

test('部分退出只发隐藏目标，全部退出不再共享任务，恢复参与重新发送', () => {
  const code = main.match(/function pushQuests\(\) \{[\s\S]*?\n\}/)[0];
  const sent = [];
  const ctx = vm.createContext({
    settings: {}, state: { mapId: 'm' }, currentGameMode: () => 'pve',
    questSlice: () => ({ checked:['q'], completedObjectives:['done'] }),
    customQuestProgress: { sharedChecked: ids => ids },
    ensureQuestTasks: () => [{ id:'q', objectives:['a','b','done'].map(id => ({id})) }],
    blockedQuestObjectives: () => [], questPlan: {hidden:['a']},
    room: { sendQuests: (ids, plan) => sent.push([[...ids], [...plan.hidden]]) },
  });
  vm.runInContext(code + '\npushQuests()', ctx);
  ctx.questPlan.hidden.push('b');
  ctx.pushQuests();
  ctx.questPlan.hidden = [];
  ctx.pushQuests();
  assert.deepEqual(sent, [[['q'],['a','done']], [[],[]], [['q'],['done']]]);
});

test('不同步自己的任务时主动清掉任务、参与和携带快照', () => {
  let payload;
  const code = main.match(/function pushQuests\(\) \{[\s\S]*?\n\}/)[0];
  vm.runInNewContext(code + '\npushQuests()', { settings: { privateQuests: true },
    room: { sendQuests: (ids, plan) => { payload = JSON.stringify([ids, plan]); } } });
  assert.equal(payload, '[[],null]');
});

test('任务区和设置页读同一份免打扰与隐私值，兼容旧提醒开关', () => {
  const html = fs.readFileSync('renderer/map.html','utf8');
  const inputs = [...html.matchAll(/data-carry-pref="(\w+)"/g)].map(m => ({ dataset: {carryPref:m[1]} }));
  const state = {cfg:{}};
  const code = map.match(/function syncCarryPreferences\(\) \{[\s\S]*?\n\}/)[0];
  const sync = () => vm.runInNewContext(code + '\nsyncCarryPreferences()', {state, document:{ querySelectorAll:()=>inputs }});
  sync();
  assert.deepEqual(inputs.map(i=>i.checked),[false,false,false,false]);
  state.cfg = {carryReminder:false, privateQuests:true};
  sync();
  assert.deepEqual(inputs.map(i=>i.checked),[true,true,true,true]);
});
