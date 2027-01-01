'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { localPlans } = require('../renderer/common/local-svg');
const { checkLocalSvg } = require('../tools/check-local-svg');
const { alignKeyGuide } = require('../src/key-guides');
const { buildKeySpawnIndex } = require('../src/key-spawns');
const { maps } = require('../data/maps-dump.json');
const merged = require('../src/maps-data').load(require.resolve('../data/maps-dump.json')).maps;
const mapId = '56f40101d2720b2a4d8b45d6';
const keyId = '5780d0532459777a5108b9a2';
const source = maps.find(m => m.detail.id === mapId).detail;
const detail = merged.find(m => m.detail.id === mapId).detail;
const read = file => fs.readFileSync(path.resolve(__dirname, '../data/maps', file), 'utf8');

test('本地矢量增量按地图 ID 与场景高度分层，门洞端点在同一段外墙上', () => {
  const plans = localPlans(detail);
  assert.equal(plans.get('Ground_Level').railcars.length, 36);
  assert.equal(plans.get('Ground_Level').cabins.length, 11);
  assert.equal(plans.get('Second_Floor').cabins.length, 1);
  assert.equal(localPlans({...detail, id: 'event'}).size, 0);
  const all = [...plans.values()].flatMap(plan => plan.cabins);
  assert.equal(new Set(all.map(([id]) => id)).size, all.length);
  const dist = ([a,b], [c,d]) => Math.hypot(a-c, b-d);
  for (const [id, ,ring,edge] of all) {
    assert.ok(dist(...edge) > .8 && dist(...edge) < 1.2, id);
    assert.ok(ring.some((a,i) => {
      const b = ring[(i+1) % ring.length];
      return edge.every(p => dist(a,p) + dist(p,b) - dist(a,b) < .001);
    }), id);
  }
});

test('海关 Tarcone 钥匙图标、图文与钥匙卡共用室内固定刷点，更新过的位置不覆盖', () => {
  const marker = detail.lootLoose.find(p => p.id === 'wiki:6acf125b28795a91065d9201');
  const [spawn] = buildKeySpawnIndex(merged, new Set([keyId])).get(keyId).filter(p => p.mapId === mapId);
  const { x, y, z } = marker.position;
  assert.deepEqual(marker.position, marker.wikiDetails.position);
  assert.deepEqual([spawn.x,spawn.y,spawn.z], [x,y,z]);
  assert.match(spawn.locationHint, /短边开门.*床头柜/);
  assert.equal(marker.wikiHeightEstimated, false);
  const inside = localPlans(detail).get('Ground_Level').cabins.filter(([, ,ring]) => {
    const signs = ring.map(([a,b],i) => {
      const [c,d] = ring[(i+1)%ring.length];
      return Math.sign((x-a)*(d-b)-(z-b)*(c-a));
    });
    return signs.every(v => v !== 0 && v === signs[0]);
  });
  assert.deepEqual(inside.map(([id]) => id), ['16:2719']);
  const revised = {...marker.wikiDetails, position: {x:1,y:2,z:3}};
  assert.equal(alignKeyGuide(revised, mapId), revised);
});

test('刷新保留本地层，兼容素材版本、换行和物资变化，拦截原图、楼层、投影与重复补绘冲突', () => {
  const original = checkLocalSvg(maps, read);
  const update = changes => [{ detail: { ...source, ...changes } }];
  const compatible = update({ svgPath: 'new-version/Customs.svg', lootLoose: [] });
  assert.deepEqual(checkLocalSvg(compatible, file => read(file).replace(/\r?\n/g, '\r\n')), original);
  assert.throws(() => checkLocalSvg([], read), /地图或楼层/);
  assert.throws(() => checkLocalSvg(maps, () => null), /缺失/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('id="Second_Floor"', 'id="changed"')), /缺少补绘楼层/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('</svg>', '<path d="M0 0L0 1"/></svg>')), /需复核/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('</svg>', '<g data-local-plan="old"/></svg>')), /已含本地补绘/);
  assert.throws(() => checkLocalSvg(update({ coordinateRotation: 0 }), read), /projection/);
});
