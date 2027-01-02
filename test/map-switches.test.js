'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const maps = require('../src/maps-data');
const { switchTargetOf } = require('../renderer/common/extract-switch-links');
maps.load(require.resolve('../data/maps-dump.json'));

test('实验室对齐中文 Wiki 八个操作点，水位、警报联动和电梯口按钮不重复落点', () => {
  const lab=maps.getByKey('the-lab');
  assert.equal(lab.switches.length,8);
  assert.ok(lab.switches.every(s=>s.wikiDetails?.wikiZh.includes('?marker=') && s.wikiDetails?.wikiEn===lab.wiki));
  assert.equal(lab.switches.filter(s=>/水/.test(s.displayName)).length,1);
  assert.ok(lab.switches.some(s=>s.displayName==='关灯'));
  assert.ok(lab.wikiGuides.some(g=>g.name.includes('通过排水系统')));
  const exits=lab.extracts.filter(e=>e.switches?.length);
  assert.equal(exits.length,6);
  for(const e of exits) {
    const link=switchTargetOf(lab.key,e.name,lab.switches,e);
    assert.equal(link.source,'wiki');
    const sw=lab.switches.find(s=>s.name===link.switchName);
    assert.deepEqual(link.to,sw.position);
    if (e.name==='污水管道') assert.equal(sw.name,'Sewage Conduit Pump Button');
    if (/电梯/.test(e.name)) {
      assert.match(sw.displayName,/供电/);
      assert.match(e.condition,/呼叫.*撤离按钮/);
    }
  }
  const variant=maps.getById('halloween-laboratory');
  assert.ok(!variant.switches.some(s=>s.name==='Water Level Switch'||s.wikiDetails));
});

test('各图开关使用中文显示名，控制对象仍按稳定原名关联，独立警报点保留', () => {
  const ids = new Set([...maps.listMaps().map(m=>m.id), ...require('../data/maps-dump.json').maps.map(m=>m.detail.id)]);
  assert.ok(ids.size>=16 && ids.has('halloween-laboratory') && ids.has('halloween-factory'));
  for (const id of ids) {
    const m=maps.getById(id);
    const guides = new Set();
    for (const sw of m.switches) {
      assert.match(sw.displayName,/\p{Script=Han}/u);
      if(sw.sameMarker) assert.ok(m.switches.some(other=>other.id===sw.sameMarker && !other.sameMarker));
      if(sw.wikiDetails) {
        assert.ok(!m.wikiGuides.some(g=>g.id===sw.wikiDetails.id));
        assert.ok(!guides.has(sw.wikiDetails.id));
        guides.add(sw.wikiDetails.id);
      }
    }
  }
  const coast = maps.getByKey('lighthouse').switches;
  assert.equal(new Set(coast.map(s=>s.id)).size,2);
  assert.deepEqual(coast.filter(s=>!s.sameMarker).map(s=>s.displayName),['灯塔商人开关（相邻 2 处）']);
  assert.equal(maps.getByKey('the-labyrinth').switches.filter(s=>s.displayName==='关闭中心区警报').length,5);
  assert.equal(maps.getByKey('terminal').switches[0].wikiDetails.name,'排水');
  const mall=maps.getByKey('interchange');
  assert.equal(switchTargetOf(mall.key,'安全屋撤离点',mall.switches).switchName,'Mall Main Power Switch');
  assert.ok(mall.switches.find(s=>s.displayName.includes('11SR')).wikiDetails.items.length);
});
