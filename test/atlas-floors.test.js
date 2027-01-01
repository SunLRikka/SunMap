'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const modules = Promise.all([import('../renderer/common/atlas-floors.js'), import('../renderer/common/atlas-floor-data.js')]);

test('全部上游地图的剖切面位于本层地面与上层楼板之间，支持地下层和甲板', async () => {
  const [{ floorSection }, { atlasFloorData }] = await modules;
  assert.equal(Object.keys(atlasFloorData).length, 14);
  assert.equal(atlasFloorData.end_of_line.levels.length,11);
  assert.deepEqual(atlasFloorData.ground_zero.levels.map(([k]) => k), ['b2','b1','first','l2','l3']);
  assert.equal(atlasFloorData.icebreaker.levels.length, 14);
  for (const [id, data] of Object.entries(atlasFloorData)) {
    assert.ok(data.levels.some(([key]) => key === 'first'));
    for (const at of [{ x: (data.xmin + data.xmax)/2, z: (data.zmin + data.zmax)/2 }, { x: 3000, z: -3000 }]) {
      let last = -Infinity;
      for (const [key] of data.levels) {
        const { elevation, ceiling } = floorSection(id, key, at);
        assert.ok(elevation > last && ceiling > elevation && Number.isFinite(ceiling), id + '/' + key);
        last = ceiling;
      }
    }
  }
});

test('海关宿舍的每层切面在楼板以下，按房屋中心估算，不从远处玩家或容器取高度', async () => {
  const [{ floorSection, atlasLevels }] = await modules;
  const at = { x: 184, z: 150 };
  const cuts = ['first','l2','l3'].map(id => floorSection('customs', id, at));
  assert.deepEqual(cuts.map(c => c.ceiling), [2.5, 5.5, 8.5]);
  const view = { floor: 'Second_Floor', floors:[{key:'Second_Floor'}],
    view:{cx:368, cy:300}, proj:{unproject:(x,z)=>({x:x/2,z:z/2})}, player:{x:520,z:-180,y:56}, invalidate(){} };
  const levels = atlasLevels(view, 'customs');
  assert.equal(levels.active,'l2');
  assert.equal(levels.layer,'Second_Floor');
  assert.deepEqual(levels.section(), cuts[1]);
  assert.equal(levels.select('l3'), true);
  assert.equal(levels.revision,1);
  assert.deepEqual(levels.section(), cuts[2]);
  assert.equal(view.floor, 'Second_Floor');
  assert.equal(levels.select('l99'), false);
  assert.equal(levels.active, 'l3');
});

test('自动楼层使用玩家附近的上游支撑高度，2D 与 3D 手动层保持一致', async () => {
  const [{ atlasLevels }] = await modules;
  const view={ floor:'auto', invalidate(){} };
  const levels = atlasLevels(view, 'customs');
  assert.equal(levels.active,'first');
  view.player = { x:184, z:150, y:2.9 };
  assert.equal(levels.active,'l2');
  view.player.y = 5.8;
  assert.equal(levels.active,'l3');
  levels.select('b1');
  const other = atlasLevels(view,'customs',levels.selected);
  assert.equal(other.active,'b1');
  assert.equal(other.label,'地下1层');
  assert.equal(atlasLevels({...view, floor:'First_Floor'}, 'interchange').active, 'l2');
  assert.equal(atlasLevels({...view, floor:'Second_Floor'}, 'factory').active, 'second');
});
