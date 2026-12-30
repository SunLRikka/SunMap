'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cameraPath } = require('../renderer/common/customs-camera-route.js');
const { floorPassage, routingPoint, coords } = require('../renderer/common/route-entrance.js');
const { planRoute } = require('../renderer/common/route-planner.js');
const { terrainRoute } = require('../renderer/common/atlas-route.js');
const { createGround } = require('../renderer/common/atlas-ground.js');
const { pointInPolygon } = require('../renderer/common/point-in-polygon.js');

const task = require('../data/quests-dump.json').tasks.find(t => t.name === '收视灵药');
const objectives = task.objectives.filter(o => o.type === 'plantItem');
const mapId = objectives[0].zones[0].map;
const gate = cameraPath(1)[0];
function stop(n, raw = false) {
  const objective = objectives[n - 1], zone = objective.zones[0];
  return { ...coords(raw ? zone : cameraPath(n).at(-1)), taskId: task.id, objectiveId: objective.id,
    spawnKey: objective.id, original: coords(zone) };
}
const passage = (from, to) => floorPassage(mapId, from, to);

test('海关四个机位的终点都在安装区内，区分实测站位和模型参考', () => {
  for (const [i, objective] of objectives.entries()) {
    const zone = objective.zones[0], path = cameraPath(i + 1), last = path.at(-1);
    assert.deepEqual(path[0], gate);
    assert.ok(pointInPolygon(zone.outline.map(([x, y]) => ({ x, y })), last.x, last.z));
    assert.ok(last.y >= zone.bottom && last.y <= zone.top);
    assert.equal(last.label.includes('未实测'), i === 1 || i === 2);
    assert.deepEqual(passage(gate, stop(i + 1)).via, path.slice(1, -1).map(coords));
    assert.deepEqual(passage(gate, stop(i + 1, true)).via.at(-1), coords(last));
    last.x = 0;
    assert.notEqual(cameraPath(i + 1).at(-1).x, 0);
  }
  assert.match(cameraPath(4).at(-1).label, /横桶端面/);
  for (const n of [0, 5, 1.5, null, '1']) assert.deepEqual(cameraPath(n), []);
});

test('从一层进厂到顶层走两段斜坡和五折楼梯，地形网格不能把楼梯吸到一层', () => {
  const end = stop(1), plan = planRoute({ mapId, start: gate, tasks: [end], end: null });
  assert.equal(plan.points.length, 2);
  assert.equal(plan.tasks.length, 1);
  assert.equal(end.passage, undefined);
  assert.match(plan.points[1].passage.label, /斜坡.*楼梯/);
  const expected = cameraPath(1).map(coords);
  const { via } = plan.points[1].passage;
  assert.deepEqual(via.filter(p => p.y > 8 && p.y < 14).map(p => p.y),
    [8.69, 8.69, 10.09, 10.09, 11.43, 11.43, 12.8, 12.8]);
  const grid = createGround({ min: [245, 0, -85], max: [285, 20, -30] });
  grid.floor.fill(150);
  for (const terrain of [null, grid]) {
    const result = terrainRoute(terrain, [], plan.points.map(routingPoint));
    assert.equal(result.legs[0], null);
    assert.deepEqual(result.uncertain[0].map(coords), expected);
  }
});

test('折返只到最近的公共岔口，①③不下一层，②④不上斜坡，双向经过同一组节点', () => {
  for (let i = 1; i <= 4; i++) {
    for (let j = i + 1; j <= 4; j++) {
      const forward = passage(stop(i), stop(j)), back = passage(stop(j), stop(i));
      assert.deepEqual(forward.via, back.via.reverse());
      assert.ok(!forward.via.some(p => p.z === gate.z));
    }
  }
  const upper = passage(stop(1), stop(3));
  assert.ok(upper.via.every(p => p.y > 7));
  assert.match(upper.label, /下到中层.*未实测/);
  assert.ok(passage(stop(2), stop(4)).via.every(p => p.y < 4));
  assert.match(passage(stop(1), gate).label, /下楼梯.*下斜坡/);
});

test('从梯间或斜坡中途双向接入，区分相同平面坐标的各层', () => {
  const path = cameraPath(1);
  for (let i = 1; i < path.length - 2; i++) {
    const a = path[i], b = path[i + 1];
    const here = { x: (a.x+b.x)/2, y: (a.y+b.y)/2, z: (a.z+b.z)/2 };
    const rest = path.slice(i + 1, -1).map(coords);
    assert.deepEqual(passage(here, stop(1)).via, rest);
    assert.deepEqual(passage(stop(1), here).via, rest.reverse());
  }
  const onLanding = { x: 270.43, y: 10.1, z: -55.93 };
  assert.ok(passage(onLanding, stop(1)).via.every(p => p.y >= 10));
  assert.ok(passage(onLanding, stop(4)).via.every(p => p.y <= 10.1));
  assert.match(passage(stop(1), onLanding).label, /楼梯下到平台/);
  assert.match(passage(stop(4), onLanding).label, /上斜坡.*上楼梯到平台/);
  const middle = path.find(p => p.label === '中层岔口');
  assert.match(passage(stop(4), middle).label, /斜坡上到中层/);
  assert.match(passage(middle, stop(4)).label, /斜坡返回一层/);
  assert.match(passage(middle, stop(1)).label, /楼梯上顶层/);
});

test('其他地图、无关目标、未核区域和手选入口不套用厂房通道', () => {
  const first = stop(1);
  assert.equal(floorPassage('other', gate, first), null);
  for (const p of [{ ...first, taskId: 'other' }, { ...first, objectiveId: stop(2).objectiveId },
    { ...first, x: first.x + 5 }, { ...first, entrancePoint: gate }, coords(first)]) {
    assert.equal(passage(gate, p), null);
  }
  for (const p of [{ ...gate, y: undefined }, { ...gate, y: 11 }, { ...gate, x: gate.x + 50 },
    { ...gate, entrancePoint: first }, { ...gate, taskId: 'other' }, { ...gate, exitKey: 'exit' }]) {
    assert.equal(passage(p, first), null);
    assert.equal(passage(first, p), null);
  }
});
