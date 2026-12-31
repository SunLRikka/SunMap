const test = require('node:test');
const assert = require('node:assert/strict');
test('同帧不重采样，速度平滑、静止回退、跨图清空', async () => {
  const { speedSampler, travelText } = await import('../renderer/common/navigation-metrics.js');
  const sample = speedSampler();
  const update = (x, at, mapId = 'a') => sample({ mapId, position: { x, z: 0 }, positionAt: at });
  assert.equal(update(0, 0), null);
  assert.equal(update(2, 1000), 2);
  assert.equal(update(2, 1000), 2);
  assert.equal(update(9, 2000), 4);
  assert.equal(travelText(4, 240), '4.0m/s · ETA 1:20');
  assert.equal(travelText(5, 60), '5.0m/s · ETA 0:15');
  assert.equal(travelText(0, 450), '0.0m/s · ETA 2:30');
  assert.equal(travelText(null, undefined), '--m/s · ETA --');
  assert.equal(travelText(.3, 450), '0.3m/s · ETA 2:30');
  assert.equal(update(9, 3000), 0);
  assert.equal(update(9, 4000, 'b'), null);
});
test('按高度找房间并显示跨层指引', async () => {
  const { floorTravel, localPlace } = await import('../renderer/common/navigation-metrics.js');
  const p = { x: 0, y: 0, z: 0 };
  const detail = { roomLabels: [{ name: '202', position: { ...p, y: 3 } }, { name: '101', position: p }] };
  assert.equal(localPlace(detail, p), '101室');
  assert.equal(floorTravel(detail, p, { floor: '二层' }), '当前1楼 → 目标2楼');
});

test('顺路与雷达短文保留队号、动作和尾部点位，未知速度不显示占位符', async () => {
  const { compactRouteLabel, travelText } = await import('../renderer/common/navigation-metrics.js');
  assert.equal(compactRouteLabel('①②   搜钥匙'), '①② 搜钥匙');
  const long = compactRouteLabel('①② 在海关检查拖车停车场旁的储藏室 · 点位12', 14);
  assert.equal([...long].length, 14);
  assert.match(long, /^①② .*….*点位12$/);
  assert.equal(travelText(null, 120, null, true), '约0:40');
  assert.equal(travelText(null, undefined, null, true), '');
  assert.equal(travelText(3, 120, { samples: 5, speed: 3, fast: 4, slow: 2 }, true), '3.0m/s · 约0:30–1:00');
});

test('路线首行省略当前地图，保留任务归属和开门队友，次行取任务名', async () => {
  const { routeHeading } = await import('../renderer/common/navigation-metrics.js');
  const taskName = '软禁';
  for (const opener of ['跟①开门', '请队友①开门']) {
    const label = '在塔科夫街区找到失踪小队被关押的位置 · ' + opener;
    assert.deepEqual(routeHeading({ label, taskName }, '塔科夫街区'), {
      title:'找到失踪小队被关押的位置 · 请队友①开门', name:taskName,
    });
  }
  const long = routeHeading({ label:'〔林A〕 在塔科夫街区的白鲸餐厅找到并获取有关烹饪的秘密信息 · 点位2 · 请队友A、①开门' }, '塔科夫街区');
  assert.match(long.title,/^〔林A〕 白鲸餐厅.*点位2 · 请队友A、①开门$/);
  for (const label of ['在海关找到线索', '在塔科夫街区、中心区或森林消灭 Scav']) {
    assert.equal(routeHeading({ label }, '塔科夫街区').title,label);
  }
  assert.deepEqual(routeHeading({ label:taskName, taskName }),{ title:taskName, name:'' });
});

test('搜钥匙与去开门次行列出完整钥匙名，首行保留需求队号和特殊取钥匙动作', async () => {
  const { routeHeading } = await import('../renderer/common/navigation-metrics.js');
  const name = '兽医诊所 X 光室钥匙';
  for (const action of ['搜钥匙','去开门']) {
    const label = action + ' · ' + name + ' · 需①②';
    assert.deepEqual(routeHeading({ label }), { title:action + ' · 需①②', name });
  }
  const title = '一楼科学家尸体取钥匙';
  assert.deepEqual(routeHeading({ label:title, keyName:name }), { title, name });
});
