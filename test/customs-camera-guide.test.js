'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { tasksForMode } = require('../renderer/common/quest-filter.js');
const { cameraEntries, cameraProjection } = require('../renderer/common/customs-camera-guide.js');
const base = require('../data/quests-dump.json').tasks.find(t => t.name === '收视灵药');
const pins = require('../data/task-briefs.json').zoneMarkers[base.id];

function load(change) {
  const task = structuredClone(base);
  change?.(task);
  applyQuestsOverlay({tasks:[task]}, path.join(__dirname, '../data'));
  return task;
}

test('收视灵药按机位号和进度绑定独立特写，任务重排后仍优先显示第一个没放的机位', () => {
  const task = load(t => t.objectives.reverse());
  const done = new Set([base.objectives[0].id, base.objectives[3].id]);
  const entries = cameraEntries(task, id => done.has(id));
  assert.deepEqual(entries.map(e => [e.point.camera, e.done]), [[1,true],[2,false],[3,false],[4,true]]);
  assert.equal(entries.find(e => !e.done).point.camera, 2);
  for (const {objective, point} of entries) {
    const pin = Object.values(pins).find(p => p.camera === point.camera);
    assert.equal(objective.id, base.objectives[point.camera - 1].id);
    assert.deepEqual(point.imageUrls, pin.shots.map(id => 'app://data/task-shots/' + id + '.webp'));
    assert.equal(point.landmark, pin.landmark);
  }
});

test('机位所在楼层有变化时不串用旧图和路线', () => {
  const task = load(t => t.objectives[0].zones[0].y += 1);
  assert.equal(task.objectives[0].zones[0].camera, undefined);
  assert.equal(task.cameraGuide, undefined);
  assert.equal(cameraEntries(task, () => false).length, 3);
});

test('主进程和地图切换到 PvE 都只保留四个安放目标，其他模式不丢击杀目标', () => {
  const tasks = [load()];
  const catalog = createQuestCatalog(tasks);
  for (const mode of ['pve','regular','pvps','pve']) {
    const [backend] = catalog.forMode(mode, {});
    const [view] = tasksForMode(tasks, mode);
    for (const task of [backend, view]) {
      assert.equal(task.objectives.length, mode === 'pve' ? 4 : 5);
      assert.equal(task.objectives.some(o => o.type === 'shoot'), mode !== 'pve');
      assert.equal(task.squadShared, task.objectives.some(o => o.squadShared));
      assert.ok(task.cameraGuide);
    }
  }
  assert.equal(tasks[0].objectives.length, 5);
});

test('机位四向旋转与俯视均能容纳整段路线、楼层投影和分段标记', () => {
  assert.equal(cameraProjection(0), null);
  for (const n of [1,2,3,4]) {
    for (const overhead of [true,false]) {
      const first = cameraProjection(n,0,overhead);
      assert.deepEqual(first,cameraProjection(n,4,overhead));
      assert.notDeepEqual(first.route,cameraProjection(n,1,overhead).route);
      for (let i=0; i<4; i++) {
        const {route,shadow,steps} = cameraProjection(n,i,overhead);
        if (overhead) assert.deepEqual(route,shadow);
        for (const [x,y] of [...route,...shadow]) {
          assert.ok(Number.isFinite(x) && x>0 && x<324 && Number.isFinite(y) && y>0 && y<172);
        }
        assert.ok(steps.every(({at},j) => at > (j ? steps[j-1].at : 0) && at < route.length));
      }
    }
  }
});
