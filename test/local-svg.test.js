'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { localPlans, appendLocalPlans } = require('../renderer/common/local-svg');
const { makeProjection, mapPixelBounds } = require('../src/projection');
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

test('森林浮桥只在地面补绘一次，从岸边到箱门连续可达，树在平台内，红箱在旁边', () => {
  const woods = merged.find(m => m.detail.key === 'woods').detail;
  for (const fieldNotes of [undefined,[],[{kind:'holiday',id:'woods-2027-tree'}],[{kind:'other',id:'woods-2026-tree'}]]) {
    assert.equal(localPlans({...woods,fieldNotes,eventPoints:[{kind:'mainTree'}]}).size,0);
  }
  const plans = localPlans(woods);
  assert.deepEqual([...plans.keys()], [woods.svgLayer]);
  const { bridge, platform, boat, container } = plans.get(woods.svgLayer).pontoon;
  const inside = ([x,z], polygon) => {
    const signs = polygon.map(([a,b],i) => {
      const [c,d] = polygon[(i+1)%polygon.length];
      return Math.sign((x-a)*(d-b)-(z-b)*(c-a));
    });
    return signs.every(v => v === signs[0]);
  };
  const {x,z} = woods.fieldNotes.find(p => p.kind === 'holiday').position;
  assert.ok(inside([x,z], platform));
  assert.ok(!inside([x,z], container));
  assert.ok(inside([-17.43,165.68], container));
  assert.ok(inside([-41.6,156.1], boat));
  assert.ok(bridge[0][0] < -48 && bridge[0][1] < 156);
  assert.ok(platform.some(([x,z]) => Math.hypot(x-bridge.at(-1)[0],z-bridge.at(-1)[1]) < 1.16));
  for (const [x,z] of [[-44.2,157.2],[-40.28,159.33],[-35.96,161.24],[-33.56,162.15]]) {
    assert.ok(bridge.slice(1).some(([c,d], i) => {
      const [a,b] = bridge[i], dx = c-a, dz = d-b;
      const t = Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-a-t*dx, z-b-t*dz) < 1.16;
    }));
  }
  const element = (localName, attrs = {}) => ({
    localName, attrs, children: [], ownerDocument:{ createElementNS:(_,name) => element(name) },
    setAttribute(k,v) { attrs[k]=v; }, getAttribute(k) { return attrs[k]; },
    appendChild(child) { this.children.push(child); },
    querySelector() { return this.children.find(n => n.attrs['data-local-plan']); },
  });
  const svg = element('svg', { viewBox: read('Woods.svg').match(/viewBox="([^"]+)"/)[1] });
  svg.appendChild(element('g', { id: woods.svgLayer }));
  for (let i=0; i<2; i++) appendLocalPlans(svg, woods, makeProjection(woods), mapPixelBounds(woods), {dx:0,dy:0});
  assert.equal(svg.children.length, 2);
  const layer = svg.children[1];
  assert.equal(layer.attrs['pointer-events'], 'none');
  assert.equal(layer.attrs['data-layer'], woods.svgLayer);
  assert.equal(layer.children.filter(n => n.attrs['data-pontoon'] === 'woods').length, 1);
  assert.doesNotMatch(JSON.stringify(layer), /NaN|Infinity/);
});

test('刷新保留本地层，兼容素材版本、换行和物资变化，拦截原图、楼层、投影与重复补绘冲突', () => {
  const original = checkLocalSvg(maps, read);
  const update = changes => maps.map(row => row.detail.id === mapId ? { detail: { ...source, ...changes } } : row);
  const compatible = update({ svgPath: 'new-version/Customs.svg', lootLoose: [] });
  assert.deepEqual(checkLocalSvg(compatible, file => read(file).replace(/\r?\n/g, '\r\n')), original);
  assert.throws(() => checkLocalSvg([], read), /地图或楼层/);
  assert.throws(() => checkLocalSvg(maps, () => null), /缺失/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('id="Second_Floor"', 'id="changed"')), /缺少补绘楼层/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('</svg>', '<path d="M0 0L0 1"/></svg>')), /需复核/);
  assert.throws(() => checkLocalSvg(maps, file => read(file).replace('</svg>', '<g data-local-plan="old"/></svg>')), /已含本地补绘/);
  assert.throws(() => checkLocalSvg(update({ coordinateRotation: 0 }), read), /projection/);
});
