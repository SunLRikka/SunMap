'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { passPoints, passVideo, PASS_GROUPS, loadMapsWithPass } = require('../renderer/common/pass-documents');
const { legendGroupIdOf, pickMiniLabeled, labelToggleOff, markerFontSize } = require('../renderer/common/map-view');
const { fixedLegendGroup } = require('../renderer/common/legend-navigation');
const pass = require('../data/season-2.json');
const archive = require('../data/season-documents.json');
const maps = require('../data/maps-dump.json').maps.map(m => m.detail);

test('S2 点位按地图 ID 和文件类型加载，主图、导航、雷达共用标识和文字开关', () => {
  let total = 0;
  const types = new Set();
  for (const detail of maps) {
    const points = passPoints(pass, detail);
    assert.equal(points.length, pass.maps[detail.id]?.points.length || 0);
    if (detail.id.startsWith('halloween-') || detail.key === 'terminal') assert.equal(points.length, 0);
    for (const p of points) {
      const group = 'season2:' + p.type;
      types.add(group);
      assert.equal(legendGroupIdOf(group), 'g-pass');
      assert.ok(fixedLegendGroup(group));
      assert.ok(labelToggleOff({ 'g-pass': false }, group));
      assert.ok(!labelToggleOff({ 'g-season': false }, group));
      assert.ok(fs.existsSync(path.join(__dirname, '../data/icons', 'season_' + p.type + '.webp')));
      assert.ok(!archive.types[p.itemId]);
      total++;
    }
  }
  assert.deepEqual(types, new Set(PASS_GROUPS));
  assert.equal(total, pass.total);
  assert.ok(total >= 216);
  assert.equal(Object.keys(pass.maps).length, 12);
  const defaults = { markerMinSize: 4, markerMaxSize: 13, markerLabelScale: 1 };
  assert.ok(markerFontSize(defaults, 'season2:pmc', 0.5) >= 9);
  assert.ok(markerFontSize(defaults, 'loot:crate', 0.5) < 9);
  const markers = ['season:pmc', 'season2:pmc', 'extract_pmc', 'loot:safe'].map(group => ({ group }));
  assert.deepEqual(pickMiniLabeled(markers, 2), new Set([markers[2], markers[1]]));
  assert.deepEqual(pickMiniLabeled(markers, 1), new Set([markers[2]]));
});

test('错误季号、旧物品、无效坐标和重复记录不会混入当前通行证', () => {
  const d = maps.find(m => m.key === 'factory' && pass.maps[m.id]);
  assert.deepEqual(passPoints(archive, d), []);
  assert.deepEqual(passPoints(null, d), []);
  assert.deepEqual(passPoints(pass, { ...d, key: 'woods' }), []);
  const p = pass.maps[d.id].points[0];
  const points = [p, p, { ...p, uuid: 'a', y: null }, { ...p, uuid: 'b', type: 'other' },
    { ...p, uuid: 'c', itemId: Object.keys(archive.types)[0] }];
  assert.deepEqual(passPoints({ ...pass, maps: { [d.id]: { key: d.key, points } } }, d).map(x => x.uuid), [p.uuid]);
});

test('刷新按全局 UUID 区分迁图和撤下，其他地图新增也不能掩盖整图丢失', () => {
  const { checkCoverage } = require('../tools/fetch-current-season');
  const prev = { maps: { a: { points: [{ uuid: 'move' }, { uuid: 'remove' }] } } };
  const incoming = { ...pass, maps: { a: { points: [{ uuid: 'new' }] }, b: { points: [{ uuid: 'move' }] } } };
  assert.deepEqual(checkCoverage(incoming, prev), { missing: ['remove'], moved: ['move'] });
  delete incoming.maps.a;
  assert.throws(() => checkCoverage(incoming, prev), /缺少地图/);
});

test('通行证缺失时仍能离线切图，无旧季回退，视频只按明确收录的地图打开', async t => {
  const detail = maps.find(m => m.key === 'woods');
  let source;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'app://data/maps-dump.json') return { json: () => ({ maps: [{ detail: { ...detail } }] }) };
    assert.equal(url, 'app://data/season-2.json');
    if (!source) throw Error('missing');
    return { json: () => source };
  });
  for (source of [null, archive, pass]) {
    const data = await loadMapsWithPass();
    assert.equal(data.maps[0].detail.passDocuments.length, source === pass ? pass.maps[detail.id].points.length : 0);
  }
  for (const m of ['factory', 'ground-zero', 'customs', 'woods', 'reserve']) {
    assert.match(passVideo(m), /^https:\/\/www\.bilibili\.com\/video\/BV\w{10}$/);
  }
  for (const m of ['shoreline', '__proto__', 'halloween-factory', 'terminal']) assert.equal(passVideo(m), null);
});
