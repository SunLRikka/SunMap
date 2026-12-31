'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { taskEvidence } = require('../src/quest-shot-evidence');
const { canApplyTasks } = require('../renderer/common/operation-tasks');

test('混合任务截图采用原批次图号，一图只读取一次，超出预算或读图失败回退到该图缩略图', async () => {
  const files = ['a','b','c'].map(path=>({path,thumb:'small-'+path}));
  const calls = [];
  const matched = [2,2,0,1,99,undefined].map(sourceIndex=>({sourceIndex}));
  const read = path => {
    calls.push(path);
    if (path==='a') throw Error();
    return { isEmpty:()=>false, getSize:()=>({width:2560,height:1440}),
      crop(r) { assert.equal(r.width,1588); return this; }, resize(r) { assert.equal(r.width,1280);return this; },
      toJPEG:()=>Buffer.from('012345') };
  };
  const s = await taskEvidence(files,matched,[1,12,19],'character',read,10);
  assert.deepEqual(calls,['c','a','b']);
  assert.equal(s[2].number,19);
  assert.match(s[2].image,/^data:image\/jpeg;base64,/);
  assert.deepEqual(s[1],{number:12,image:'small-b',preview:true});
  assert.equal(s[0].image,'small-a');
  assert.equal(Object.keys(s).length,3);
});
test('取消全部普通任务后禁止确认，独立保留行动任务', () => {
  const result = {matched:[{id:'a',skip:true}]};
  assert.equal(canApplyTasks(result),false);
  assert.equal(canApplyTasks({...result,operations:[{goal:'撤离'}]}),true);
  assert.equal(canApplyTasks({mode:'trader',matched:[{status:''}]}),false);
});
