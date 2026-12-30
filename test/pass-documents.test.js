'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { passPoints, passVideo, PASS_GROUPS, loadMapsWithPass, legacyPassPoints } = require('../renderer/common/pass-documents');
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

test('更新点位按当前季的物品和分类沿用地图译名，不重复附加赛季号', () => {
  const { passTypeName } = require('../tools/fetch-current-season');
  const { itemId:id, type, name } = Object.values(pass.types).find(t => t.type === 'employee');
  const item = { id, name:'员工文档（第 2 赛季）（第二赛季）' };
  assert.equal(passTypeName(item,type,pass),name);
  assert.equal(passTypeName(item,type,{ ...pass,season:1 }),'员工文档（第二赛季）');
  assert.equal(passTypeName(item,'other',pass),'员工文档（第二赛季）');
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
    if (url === 'app://data/season-documents.json') return { json: () => archive };
    assert.equal(url, 'app://data/season-2.json');
    if (!source) throw Error('missing');
    return { json: () => source };
  });
  for (source of [null, archive, pass]) {
    const data = await loadMapsWithPass();
    assert.equal(data.maps[0].detail.passDocuments.length, source === pass ? pass.maps[detail.id].points.length : 0);
    assert.equal(data.maps[0].detail.passReferences.length > 0, source === pass);
  }
  for (const m of ['factory', 'ground-zero', 'customs', 'woods', 'reserve']) {
    assert.match(passVideo(m), /^https:\/\/www\.bilibili\.com\/video\/BV\w{10}$/);
  }
  for (const m of ['shoreline', '__proto__', 'halloween-factory', 'terminal']) assert.equal(passVideo(m), null);
});

test('S1 旧点独立标注，忽略旧分类和截图，同层近点让位于当前数据，楼上楼下不互相吞点', () => {
  const detail = { id:'main', key:'woods', bounds:[[10,10],[-10,-10]] };
  const old = { itemId:'old', type:'project', x:0, y:0, z:0, image:'old.png' };
  const points = [
    { ...old,uuid:'same' }, { ...old,uuid:'other-floor',y:3 },
    { ...old,uuid:'nearby',y:3,x:.1 }, { ...old,uuid:'invalid',x:11 },
  ];
  const source = {season:1,types:{old:{type:'project'}}, maps:{main:{key:'woods',points}}};
  const current = [{x:.2,y:.1,z:0,type:'pmc'}];
  assert.deepEqual(legacyPassPoints(source,detail,current), [{x:0,y:3,z:0,uuid:'other-floor'}]);
  assert.deepEqual(legacyPassPoints(source,{...detail,id:'variant'},current), []);
  assert.deepEqual(legacyPassPoints(source,detail,[]), []);
  assert.deepEqual(legacyPassPoints(pass,detail,current), []);
  assert.equal(legendGroupIdOf('passReference'), 'g-pass');
  assert.ok(labelToggleOff({'g-pass':false},'passReference'));
  assert.ok(fixedLegendGroup('passReference'));
});

test('附近 S1 参考图仅限一米内互为唯一最近邻，不使用外部地址或改写 S2 数据', () => {
  const detail = { id:'main', key:'woods', bounds:[[10,10],[-10,-10]] };
  const old = (x,n) => ({itemId:'old',type:'test',x,y:0,z:0,uuid:n.repeat(32),imageLocal:'season-images/'+n.repeat(32)+'.webp'});
  const points = [old(0,'a'),old(3,'b'),{...old(6,'c'),imageLocal:'https://example.org/old.webp'}];
  const archive = {season:1,types:{old:{type:'test'}},maps:{main:{key:'woods',points}}};
  const now = [{uuid:'first',x:.1,y:0,z:0},{uuid:'second',x:-.2,y:0,z:0}];
  const images = new Map();
  const refs = legacyPassPoints(archive,detail,now,images);
  assert.equal(images.size,1);
  assert.equal(images.get('first'),'app://data/'+points[0].imageLocal);
  assert.equal(refs[0].image,'app://data/'+points[1].imageLocal);
  assert.equal(refs[1].image,undefined);
  assert.equal(now[0].referenceImage,undefined);
  const tie = new Map();
  legacyPassPoints(archive,detail,[now[0],{...now[1],x:-.1}],tie);
  assert.equal(tie.size,0);
});
