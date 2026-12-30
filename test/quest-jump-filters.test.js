'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');

test('跳已完成、再跳失败仍可一次恢复原筛选和队友选择，不改进度、备装和持久偏好', () => {
  const elements = new Map();
  const $ = id => {
    if (id.includes('data-task-id')) return null;
    if (!elements.has(id)) elements.set(id, { scrollTop: 33, hidden:true, classList:{ toggle(){}, remove(){} } });
    return elements.get(id);
  };
  const tasks = ['a','b','c'].map(id => ({id,trader:'t'}));
  const ui = { eitherCheckedOnly:false, checkedOnly:true, peerCheckedOnly:true, squadOnly:true, mapOnly:true, locationOnly:true,
    query:'森林', levelMax:19, trader:'trader', showIgnored:false, showFailed:false, showDone:false, inactiveOnly:false };
  const quest = { dump:{tasks}, tasksById:new Map(tasks.map(t=>[t.id,t])), checked:new Set(), carried:new Set(['k:key']),
    pickPeers: { selection:()=>['p1'], restore(x){this.saved=x;} }, expanded:new Set(), collapsedTraders:new Set(['t']),
    ui:{...ui}, requirementTier:2 };
  const ctx = vm.createContext({ $, quest, setQuestPanelOpen(){}, clearTimeout, serializeByMode:()=>({}), prestigeEpochs:{},
    questLine:{done:new Set(['a']),ignored:new Set(),failed:new Set(['b']),expanded:new Set()}, lastQuestListRender:null,
    refreshQuests(){ctx.syncJumpHint();}, api:{setConfig({quests}){ctx.cfg=quests;}},
    setTimeout(fn){fn();}, });
  ctx.api.setConfig = ({quests}) => {ctx.cfg=quests;return Promise.resolve();};
  const body = name => src.match(new RegExp('^function '+name+'\\([^\\n]*\\) \\{[\\s\\S]*?^\\}', 'm'))[0];
  vm.runInContext(src.slice(src.indexOf('const jumpChips ='),src.indexOf('function focusQuest(')) +
    body('focusQuest')+'\n'+body('saveQuestCfg'),ctx);
  ctx.focusQuest('a',{fromLine:true});
  assert.equal(quest.ui.showDone,true);
  assert.equal(quest.ui.mapOnly,false);
  assert.equal($('#qc-restore').hidden,false);
  ctx.saveQuestCfg(true);
  assert.equal(ctx.cfg.showDone,false);
  assert.equal(ctx.cfg.peerCheckedOnly,true);
  ctx.focusQuest('b',{fromLine:true});
  assert.equal(quest.ui.showFailed,true);
  assert.equal(quest.ui.showDone,false);
  ctx.restoreQuestFilters(true);
  assert.deepEqual(quest.ui,ui);
  assert.deepEqual(quest.pickPeers.saved,['p1']);
  assert.equal(quest.requirementTier,2);
  assert.ok(quest.collapsedTraders.has('t'));
  assert.ok(quest.carried.has('k:key'));
  assert.equal($('#qc-restore').hidden,true);
  ctx.focusQuest('nonexistent');
  assert.equal(quest.jumpFilters,null);
});

test('全队视角明示我的钥匙、消耗品、已满足、跳过和没有已接任务',async()=>{
  const {personalCarryStatus} = await import('../renderer/common/quest-carry-view.js');
  const bring = {keys:[{ids:['k']}], items:[]};
  const me = {bring,options:{checked:new Set(['q'])}};
  const carried = new Map([['self',new Set()],['other',new Set(['k:k'])]]);
  assert.match(personalCarryStatus(me,carried),/钥匙 1 组 · 已全部满足/);
  bring.items.push({id:'item',count:2});
  assert.match(personalCarryStatus(me,carried),/消耗品 1 项 · 待带 1/);
  bring.items=[];bring.keys=[];
  assert.match(personalCarryStatus(me,carried,null,{skipped:true}),/本局不参与/);
  me.options.checked.clear();
  assert.match(personalCarryStatus(me,carried),/尚未勾选/);
});
