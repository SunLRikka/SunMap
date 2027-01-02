'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { passPoints, passVideo, PASS_GROUPS, loadMapsWithPass, legacyPassPoints } = require('../renderer/common/pass-documents');
const { legendGroupIdOf, pickMiniLabeled, labelToggleOff, markerFontSize } = require('../renderer/common/map-view');
const { fixedLegendGroup } = require('../renderer/common/legend-navigation');
const { wikiLinks, appendWikiButtons } = require('../renderer/common/wiki-links');
const pass = require('../data/season-2.json');
const archive = require('../data/season-documents.json');
const maps = require('../data/maps-dump.json').maps.map(m => m.detail);

test('实景站仅链接有当季图片的地图页面，不把图级参考当成单点实拍', () => {
  const {passPhotoMap}=require('../renderer/common/pass-documents');
  for (const detail of maps) {
    const link=passPhotoMap(detail.key);
    if (!pass.maps[detail.id] || detail.key==='the-labyrinth') continue;
    const expected=detail.key==='streets-of-tarkov'?'streets':detail.key==='the-lab'?'lab':detail.key;
    assert.equal(link,'https://tarkovdocsmap.com/zh/maps/'+expected);
  }
  for(const key of ['terminal','halloween-factory','the-labyrinth','../maps/foo','__proto__']) assert.equal(passPhotoMap(key),null);
});

test('每个 S2 点使用本地投影和对应底图，超出瓦片范围时保留真实位置，留图键与战局回顾一致',()=>{
  const {passMapFrame,passPhotoTarget}=require('../renderer/common/pass-point-card');
  const {makeProjection,mapPixelBounds}=require('../renderer/common/map-view');
  const {localTileDirs}=require('../src/tiles');
  const {feedbackPoint}=require('../renderer/common/field-review-points');
  const {photoKey}=require('../renderer/common/field-photos');
  let total=0;
  for (const source of maps) {
    const detail={...source,passDocuments:passPoints(pass,source)};
    if (!detail.passDocuments.length) continue;
    const proj=makeProjection(detail), px=mapPixelBounds(detail,proj);
    const dirs=localTileDirs(path.join(__dirname,'..','data'),detail);
    for (const doc of detail.passDocuments) {
      total++;
      const frame=passMapFrame({detail,proj,px},doc,dirs);
      const {center,images,left,top,w,h}=frame;
      assert.deepEqual(center,proj.project(doc.x,doc.z));
      assert.ok(center.x>=left && center.x<=left+w && center.y>=top && center.y<=top+h);
      if (frame.dots) assert.ok(frame.dots.some(p=>p.x===center.x && p.y===center.y));
      else {
        assert.ok(images.every(i=>/^app:\/\/data\/(maps|tiles)\//.test(i.href)));
        assert.ok(images.some(i=>center.x>=i.x && center.x<=i.x+i.width && center.y>=i.y && center.y<=i.y+i.height &&
          fs.existsSync(path.join(__dirname,'..',i.href.slice(6)))), detail.key+' '+doc.uuid);
      }
      const marker={group:'season2:'+doc.type,sourceId:doc.uuid,x:doc.x+1};
      const target=passPhotoTarget(detail,marker,'pve');
      const point=feedbackPoint(detail.id,marker.group,doc,'seen');
      assert.equal(target.key,photoKey('pve',point));
      assert.deepEqual(target.point,{...point,finding:'reference-photo'});
      assert.notEqual(target.key,passPhotoTarget(detail,marker,'regular').key);
      assert.equal(passPhotoTarget(detail,marker,'auto'),null);
      assert.equal(passPhotoTarget(detail,{...marker,group:'season1:'+doc.type},'pve'),null);
    }
  }
  assert.equal(total,pass.total);
});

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
  for (const m of ['factory', 'ground-zero', 'customs', 'woods', 'reserve','shoreline']) {
    assert.match(passVideo(m), /^https:\/\/www\.bilibili\.com\/video\/BV\w{10}$/);
  }
  for (const m of ['__proto__', 'halloween-factory', 'terminal']) assert.equal(passVideo(m), null);
});

test('森林 S1 参考点及 S2 邻点按实拍所属赛季分别链接双语 Wiki，归档错配不串用文件', async t => {
  const detail = maps.find(m => m.key === 'woods');
  const entries = new Map(require('../data/economy-dump.json').items.map(i => [i.id, i.wiki]));
  const oldPoints = archive.maps[detail.id].points;
  let source = archive;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'app://data/maps-dump.json') return { json: () => ({ maps: [{ detail: { ...detail } }] }) };
    if (url === 'app://data/season-documents.json') return { json: () => source };
    assert.equal(url, 'app://data/season-2.json');
    return { json: () => pass };
  });
  const check = (kind, id, season) => {
    assert.equal(kind.itemId, id);
    const [zh, en] = wikiLinks({ type: 'item', id, en: entries.get(id) });
    assert.equal(zh.url, 'https://www.eftarkov.com/item/' + id);
    assert.equal(en.url, entries.get(id));
    assert.ok(en.url.endsWith('_(Season_' + season + ')'));
    assert.ok(!zh.fallback && !en.fallback);
  };
  const { passReferences, passDocuments } = (await loadMapsWithPass()).maps[0].detail;
  const nearby = passDocuments.filter(p => p.referenceImage);
  assert.ok(passReferences.length && nearby.length);
  for (const ref of passReferences) check(ref.legacyItem, oldPoints.find(p => p.uuid === ref.uuid).itemId, 1);
  for (const doc of nearby) {
    check(doc.legacyItem, oldPoints.find(p => 'app://data/' + p.imageLocal === doc.referenceImage).itemId, 1);
    check(doc.kind, doc.itemId, 2);
  }
  const [, fallback] = wikiLinks({ type:'item', id:passReferences[0].legacyItem.itemId });
  assert.ok(fallback.fallback && fallback.url.endsWith('/wiki/Loot'));
  source = { ...archive, types:Object.fromEntries(Object.entries(archive.types)
    .map(([key, kind]) => [key, { ...kind, itemId:nearby[0].itemId }])) };
  const bad = (await loadMapsWithPass()).maps[0].detail;
  assert.equal(bad.passReferences.length, passReferences.length);
  assert.equal(bad.passDocuments.filter(p => p.referenceImage).length, nearby.length);
  assert.ok([...bad.passReferences, ...bad.passDocuments].every(p => !p.legacyItem));
});

test('S1 双语按钮触发的链接与标注一致，缺英文条目明确提示分类页', () => {
  const doc = { createElement: () => ({
    dataset:{}, children:[], append(node) { this.children.push(node); },
    addEventListener(name, fn) { this[name] = fn; },
  }) };
  const id = Object.values(archive.types)[0].itemId;
  const item = require('../data/economy-dump.json').items.find(it => it.id === id);
  for (const en of [item.wiki, null]) {
    const row = doc.createElement('div'), captured = [];
    appendWikiButtons(row, { type:'item', id, en }, url => captured.push(url), doc);
    const buttons = row.children[0].children;
    assert.deepEqual(buttons.map(b => b.textContent), ['中文 Wiki', en ? '英文 Wiki' : '英文 Wiki（分类）']);
    for (const button of buttons) button.click();
    assert.deepEqual(captured, buttons.map(b => b.dataset.url));
    assert.deepEqual(captured, ['https://www.eftarkov.com/item/' + id, en || 'https://escapefromtarkov.fandom.com/wiki/Loot']);
  }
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

test('文档按类型成对列出 S1/S2，保留重叠点及遮盖它的全部新季分类', () => {
  const { DOCUMENT_GROUPS } = require('../renderer/common/pass-documents');
  assert.deepEqual(DOCUMENT_GROUPS, PASS_GROUPS.flatMap(k=>[k.replace('season2:', 'season1:'), k]));
  const detail = {id:'a',key:'woods',bounds:[[10,10],[-10,-10]]};
  const point = {x:1,y:2,z:3,type:'project',itemId:'a',uuid:'example'};
  const old = {season:1,types:{a:{type:'project',itemId:'a'}},maps:{a:{key:'woods',points:[point]}}};
  const overlap = [];
  const now = [ {...point,type:'pmc'}, {...point,type:'test'}, {...point,type:'test'} ];
  assert.deepEqual(legacyPassPoints(old,detail,now,new Map(),overlap),[]);
  assert.deepEqual(overlap[0].coveredBy,['season2:pmc','season2:test']);
  assert.equal(overlap[0].legacyItem.type,'project');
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
