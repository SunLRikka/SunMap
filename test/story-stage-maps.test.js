'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { stageMaps } = require('../renderer/common/story-stage-maps.js');
const { storylines } = require('../data/storylines.json');
const { variants } = require('../data/storylines-branches.json');
const mapNames = new Map(require('../data/maps-dump.json').maps.map(({ detail }) => [detail.id, detail.name]));
const pages = storylines.flatMap(sl => [sl, ...(variants[sl.id] || [])]);
const all = pages.flatMap(page => page.steps);
const unique = [...new Map(all.map(s => [s.objId, s])).values()];
const names = step => [...new Set(stageMaps(step).map(m => m.mapName))];

function matching(pattern) {
  const rows = unique.filter(s => pattern.test(s.title));
  assert.ok(rows.length, String(pattern));
  return rows;
}

test('主线和所有路线的补录只添加有效地图，保留每个图钉和每个分支独有的数据', () => {
  const seen = new Map();
  for (const step of all) {
    const original = [...step.maps];
    const maps = stageMaps(step);
    assert.deepEqual(step.maps, original);
    for (const [i, point] of original.entries()) assert.equal(maps[i], point);
    const ids = new Set(original.map(p => p.mapId));
    for (const map of maps.slice(original.length)) {
      assert.ok(mapNames.has(map.mapId), step.title);
      assert.deepEqual(map, { mapId: map.mapId, mapName: mapNames.get(map.mapId), mapOnly: true });
      assert.ok(!ids.has(map.mapId), step.title);
      ids.add(map.mapId);
    }
    if (seen.has(step.objId)) assert.deepEqual(ids, seen.get(step.objId), step.title);
    seen.set(step.objId, ids);
  }
});

test('同图新增真点优先，其他地图仍保留归属，兼容旧版单点', () => {
  const [step] = matching(/前往 TerraGroup 秘密设施/);
  assert.deepEqual(names(step), ['工厂', '塔科夫街区', '实验室']);
  const [first, ...rest] = stageMaps(step);
  const point = { mapId: first.mapId, mapName: first.mapName, markerId: 'real', x: 7, y: 9 };
  assert.deepEqual(stageMaps({ ...step, map: point }), [point, ...rest]);
  assert.deepEqual(stageMaps({ ...step, maps: [point, point] }), [point, point, ...rest]);
  assert.deepEqual(stageMaps({ ...step, objId: 'unknown' }), []);
  assert.deepEqual(stageMaps({ objId: step.objId, title: '改名' }), stageMaps(step));
});

test('走私者营地两条击杀任务保留海岸线点位，也可在立交桥完成', () => {
  const rows = matching(/在走私者营地范围内消灭/);
  assert.equal(rows.length, 2);
  for (const step of rows) {
    assert.deepEqual(names(step), ['海岸线', '立交桥']);
    assert.ok(stageMaps(step).some(m => m.mapName === '海岸线' && m.markerId));
  }
});

test('门票各路线区分海岸线入口和码头内部，工厂情报及不同模式目标单独归图', () => {
  const entrances = matching(/抵达港口码头的入库通道/);
  assert.equal(entrances.length, 4);
  for (const step of [...entrances, ...matching(/将钥匙卡插入对讲机读卡器/)]) {
    assert.deepEqual(names(step), ['海岸线']);
  }
  for (const step of matching(/到达港口终点站|通过安检|排干泵站|^逃离塔科夫$/)) assert.deepEqual(names(step), ['码头']);
  assert.deepEqual(names(matching(/工厂的地形情报/)[0]), ['工厂']);
  for (const step of matching(/在不击杀Scav的情况下/)) {
    assert.deepEqual(names(step), [step.title.match(/储备站|森林|立交桥|海岸线/)[0]]);
  }
});

test('跨图交付、入场、船内行动和局外条件互不串图', () => {
  for (const step of matching(/返回 BTR 司机处|上交呼吸面罩/)) assert.deepEqual(names(step), ['森林', '灯塔', '塔科夫街区']);
  for (const step of matching(/将 Moreman 的狗牌交给|收集 Lightkeeper 的文件/)) assert.deepEqual(names(step), ['灯塔']);
  for (const step of matching(/在海岸线登上走私者/)) assert.deepEqual(names(step), ['海岸线']);
  for (const step of matching(/登上破冰船|破坏轮机舱|救援行动已经一切就绪/)) assert.deepEqual(names(step), ['破冰船']);
  for (const step of matching(/等待 Lightkeeper|分析从破冰船|一命连续击杀|BTR 司机信任度|把现金交给 Therapist/)) {
    assert.deepEqual(names(step), []);
  }
  for (const step of unique.filter(s => s.kind === 'choice')) assert.deepEqual(stageMaps(step), []);
});
