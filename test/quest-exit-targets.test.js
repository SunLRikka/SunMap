'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { taskWithExitTargets } = require('../renderer/common/quest-locations');
const { questExitTargets } = require('../renderer/common/quest-exit-targets');
const { questObjectiveModel } = require('../renderer/common/phase6-map-ui');
const { compactObjectiveModel, taskLocation } = require('../renderer/common/quest-filter');
const { tasks } = require('../data/quests-dump.json');
const maps = new Map(require('../data/maps-dump.json').maps.map(({detail})=>[detail.id,detail]));
const exits = map => maps.get(map)?.extracts;

test('别开枪！跳转实际 Klimov 大街撤离点，不落到商场，不污染原始任务和路线', () => {
  const task = tasks.find(t => t.name === '别开枪！');
  const map = task.maps[0];
  const exit = exits(map).find(e=>e.name==='Klimov 大街（信号弹）');
  const preview = taskWithExitTargets(task, exits);
  const [point] = taskLocation(preview,map).zones;
  assert.equal(point.exitId,exit.id);
  assert.equal(point.x, exit.position.x);
  assert.equal(point.z, exit.position.z);
  assert.equal(taskLocation(task,map).zones.length,0);
  const model = compactObjectiveModel(questObjectiveModel(preview,map),map);
  assert.equal(model.current[0].points[0].point,point);
  for (const options of [[],[{...exit,available:false}],[{...exit,faction:'scav'}],[{...exit,position:null}]]) {
    assert.equal(taskLocation(taskWithExitTargets(task,()=>options),map).zones.length,0);
  }
});

test('逐个检查指定撤离目标的底图与有效位置，通用幸存和转移不补点', () => {
  const ids = new Set();
  for (const task of tasks) {
    const preview = taskWithExitTargets(task,exits);
    for (const o of preview.objectives) {
      if (!questExitTargets[o.id]) {
        assert.equal(o, task.objectives.find(goal=>goal.id===o.id));
        continue;
      }
      ids.add(o.id);
      assert.deepEqual(new Set(o.zones.map(z=>z.exitId)),new Set(questExitTargets[o.id]),task.name);
      for (const point of o.zones) {
        assert.ok(exits(point.map).some(e=>e.id===point.exitId && e.name===point.label));
      }
    }
  }
  assert.ok(ids.size >= 16);
  assert.equal(ids.size,Object.keys(questExitTargets).length);
});
