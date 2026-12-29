'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { audit } = require('../scripts/audit-door-anchors');
const { entranceCandidates, matchEntrance, carriedKeys, entranceState } = require('../renderer/common/door-anchors');
const { withEntrance, viaEntrances, setEntrance, coords } = require('../renderer/common/route-entrance');
const { planRoute } = require('../renderer/common/route-planner');
const { routeFloorKey } = require('../renderer/common/radar-navigation');
const { mapBringList } = require('../renderer/common/quest-filter');
const snapshot = require('../data/door-anchors.json');
const { dump, matched } = audit();
const details = new Map(require('../src/maps-data').get().maps.map(m => [m.id, m.detail]));

test('危机四伏塔科夫在银行门口踩点，收银机不能从地图锁或场景组件混入本图要带', () => {
  const task = dump.tasks.find(t => t.name === '危机四伏塔科夫');
  const point = task.objectives.find(o => o.text.includes('阔剑')).zones[0];
  const detail = details.get(point.map);
  const register = detail.locks.find(l => /现金收纳机/.test(l.key?.name)).key.id;
  assert.ok(snapshot.maps[point.map].some(d => d.keyId === register));
  assert.ok(!entranceCandidates(detail, snapshot.maps[point.map]).some(d => d.keyId === register));
  assert.equal(point.entrancePoint, undefined);
  assert.deepEqual(mapBringList([task], point.map, { itemName: id => id }).keys, []);
});

test('SPT 只收录有场景、组件、世界坐标和确定交互状态的房门', () => {
  assert.equal(Object.keys(snapshot.maps).length, 13);
  assert.ok(snapshot.excluded.carDoors > 0 && snapshot.excluded.vehicleTrunks > 0);
  for (const [map, doors] of Object.entries(snapshot.maps)) {
    assert.ok(details.has(map) && doors.length);
    const seen = new Set();
    for (const door of doors) {
      assert.match(snapshot.scenes[door.level], /\/Locations\/.+\.unity$/);
      assert.ok(door.componentId && door.interactive);
      assert.match(door.component, /^(Door|KeycardDoor|SlidingDoor|WorldInteractiveObject)$/);
      assert.equal(door.requiresKey, Boolean(door.keyId));
      assert.equal(door.state === 'locked', door.requiresKey);
      assert.ok([door.x, door.y, door.z].every(Number.isFinite));
      assert.ok(door.yaw === null || Number.isFinite(door.yaw));
      const id = JSON.stringify(coords(door));
      assert.ok(!seen.has(id));
      seen.add(id);
    }
  }
});

test('车门、后备箱、禁用组件和无钥匙的锁定门均不能进入候选', () => {
  const detail = [...details.values()].find(m => m.locks.some(l => l.lockType === 'trunk') && snapshot.maps[m.id]);
  const lock = detail.locks.find(l => l.lockType === 'trunk');
  const door = snapshot.maps[detail.id].find(d => !d.requiresKey);
  const locks = [lock, { ...lock, lockType: 'door', name: 'Car Door' }, { ...lock, lockType: 'door', isCarDoor: true }];
  const doors = [{ ...door, interactive: false }, { ...door, component: 'Trunk' }, { ...door, type: 'CarDoor' },
    { ...door, state: 'locked' }, { ...door, requiresKey: true }];
  assert.deepEqual(entranceCandidates({ ...detail, locks }, doors), []);
});

test('按同楼层就近匹配真实门，室外、跨层与显式入口不改写', () => {
  const rows = [...matched.values()].filter(p => p.entrance.source === 'auto-spt-door');
  assert.ok(rows.length);
  for (const { point, entrance, objective } of rows) {
    const detail = details.get(point.map);
    assert.deepEqual(routeFloorKey(detail, point), routeFloorKey(detail, entrance));
    assert.ok(snapshot.maps[point.map].some(d => !d.requiresKey && d.x === entrance.x && d.y === entrance.y && d.z === entrance.z));
    const candidates = entranceCandidates(detail, snapshot.maps[point.map]);
    assert.equal(matchEntrance(detail, candidates, objective, point), null);
    const { entrancePoint, ...bare } = point;
    assert.deepEqual(matchEntrance(detail, candidates.reverse(), objective, bare), entrancePoint);
    assert.equal(matchEntrance(detail, candidates, objective, { ...bare, indoor: false }), null);
    assert.equal(matchEntrance(detail, candidates.filter(c => c.floor !== routeFloorKey(detail, bare)), objective, bare), null);
  }
});

test('本图要带的单钥匙和替代钥匙联动，未带时跳过，带上后进出都过门，本机入口优先', () => {
  const rows = [...matched.entries()].filter(([, r]) => r.entrance.source === 'auto-lock');
  assert.ok(rows.length);
  for (const [spawnKey, { task, point, entrance, objective }] of rows) {
    const bring = mapBringList(dump.tasks, point.map, { checked: new Set([task]), itemName: id => dump.items[id] || id });
    const group = bring.keys.find(k => k.ids.includes(entrance.keyId));
    assert.ok(group, objective.text);
    const start = snapshot.maps[point.map].find(d => !d.requiresKey && d.x !== point.x);
    const stop = records => ({ ...point, spawnKey, entrancePoint: entranceState(entrance, carriedKeys(records)) });
    const blocked = stop(new Set(['i:' + entrance.keyId]));
    assert.equal(blocked.entrancePoint.locked, true);
    assert.deepEqual(planRoute({ start, tasks: [blocked], end: null }).points, [start]);
    const packed = new Set(['k:' + [...group.ids].sort().join('|')]);
    if (entrance.requiredKeys?.length > 1) {
      assert.ok(stop(packed).entrancePoint.locked);
      for (const ids of entrance.requiredKeys) packed.add('k:' + [...ids].sort().join('|'));
    }
    const open = stop(packed);
    assert.equal(open.entrancePoint.locked, false);
    assert.equal(planRoute({ start, tasks: [open], end: null }).points[1].spawnKey, spawnKey);
    assert.deepEqual(coords(viaEntrances(start, open)[1]), coords(entrance));
    assert.deepEqual(coords(viaEntrances(open, start).at(-2)), coords(entrance));
    const values = new Map();
    const store = { localStorage: { setItem: (k, v) => values.set(k,v), getItem: k => values.get(k) } };
    assert.ok(setEntrance(blocked, start, store));
    assert.deepEqual(withEntrance(blocked, store).entrancePoint, coords(start));
    assert.equal(entranceState(entrance, carriedKeys([])).locked, true);
  }
});

test('查价开锁索引与全图携带清单一致，不用推断覆盖任务已声明的备选组', () => {
  const table = require('../data/task-lock-keys.json');
  const {inferredKeys} = require('../scripts/audit-door-anchors');
  assert.deepEqual(table,inferredKeys(dump));
  const goals = dump.tasks.flatMap(t => t.objectives);
  const known = goals.filter(o => table[o.id]);
  assert.equal(known.length,Object.keys(table).length);
  assert.ok(known.every(o => !o.requiredKeys?.length && table[o.id].length && !o.optional));
});
