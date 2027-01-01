'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { descriptionParagraphs, rememberQuestSections, questReadingMode } = require('../renderer/common/quest-card');
const { hideQuestProgressActions, hideQuestAccept } = require('../renderer/common/quest-filter');

test('所有中文攻略描述分段后保留原文和已有换行，不拆数字或句内单位', () => {
  const originals = Object.values(require('../data/task-guides.json').guides)
    .map(g => g.description).filter(Boolean);
  assert.ok(originals.length >= 500);
  for (const text of originals) {
    const parts = descriptionParagraphs(text);
    assert.equal(parts.join('').replace(/\s/g,''), text.replace(/\s/g,''));
    assert.ok(parts.every(p=>!p.includes('\n')));
  }
  const line = '口径为 12.7 毫米。'.repeat(50);
  const parts = descriptionParagraphs(line + '\n完成。');
  assert.ok(parts.length > 2 && parts.every(p=>p.endsWith('。')));
  assert.equal(parts.at(-1),'完成。');
});

test('主需求与攻略需求同步折叠并复用偏好，任务描述单独记忆', () => {
  const store = new Map();
  const storage = {getItem:k=>store.get(k), setItem:(k,v)=>store.set(k,v)};
  function mount() {
    const sections = ['items','items','description'].map(questSection=>({
      isConnected:true, dataset:{questSection},
      addEventListener(event,fn) { this[event] = fn; }
    }));
    rememberQuestSections({ querySelectorAll:()=>sections },storage);
    return sections;
  }
  const [a,b,d] = mount();
  assert.ok(a.open && b.open && d.open);
  a.open = false;
  a.toggle();
  assert.ok(!b.open && d.open);
  assert.deepEqual(mount().map(e=>e.open),[false,false,true]);
  d.open = false;
  d.toggle();
  assert.deepEqual(mount().map(e=>e.open),[false,false,false]);
});

test('最大化只收图例，切换任务或退出后按面板分别保留手动操作', () => {
  for (const quest of [true,false]) for (const legend of [true,false]) {
    for (const moveQuest of [true,false]) for (const moveLegend of [true,false]) {
      const panel = {quest,legend};
      const mode = questReadingMode(Object.fromEntries(Object.keys(panel)
        .map(k=>[k,{open:()=>panel[k], set:v=>{panel[k]=v;}}])));
      mode.enter();
      mode.enter();
      assert.deepEqual(panel,{quest,legend:false});
      if (moveQuest) { mode.manual('quest'); panel.quest=!quest; }
      if (moveLegend) { mode.manual('legend'); panel.legend=!legend; }
      mode.leave();
      mode.leave();
      assert.deepEqual(panel,{quest:moveQuest?!quest:quest,legend:moveLegend?!legend:legend});
    }
  }
});

test('日志成功接管时隐藏整任务手动操作，允许独立放开，读取异常时自动恢复', () => {
  const ok={state:'watching',lastReadAt:9};
  assert.ok(hideQuestProgressActions({},ok));
  assert.ok(hideQuestProgressActions({hideAcceptOnLog:false},{...ok,state:'recovered'}));
  assert.ok(hideQuestAccept({showManualProgressOnLog:true},ok));
  assert.ok(!hideQuestProgressActions({showManualProgressOnLog:true},ok));
  assert.ok(!hideQuestProgressActions({logSync:false},ok));
  for (const d of [null,{...ok,lastReadAt:0},{...ok,lastError:{}},{...ok,state:'blocked'}]) {
    assert.ok(!hideQuestProgressActions({},d));
  }
});
