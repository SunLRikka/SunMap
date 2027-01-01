'use strict';

// node tools/calibrate-story-points.js [--cache=本地地图目录] [--write]
// 默认只核对快照。若有原始地图缓存，用同一套分区标定复算并核对原始像素，绝不联网。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { floorOf } = require('./export-wiki-guides');
const { calibrate } = require('./fetch-wiki-markers');
const { projectWikiPoint } = require('./calibrate-wiki-markers');
const { validPoint } = require('../src/wiki-guide-schema');
const { writeJsonAtomicSync } = require('../src/json-file');
const file = path.join(__dirname, '../data/story-point-fixes.json');

// 只有明确要求进入房间的阶段可借用门锁。按阶段、钥匙、地图和 Wiki 门标记的稳定 ID 交叉核对。
const storyDoors = [
  ['6ab78fa520b52098973d0112', '68c14b734a7e0bada00f8fd4', '5714dc692459777137212e12', '6b0f2218f3bfde89173d8501'], // 重新编码后的 A.P. 公寓门锁钥匙卡 (绿)
  ['6ab8c7bcbcf37d34a924c316', '69bb3f278af9f360ee010a7a', '69af492a4819ea4ba10a69c5', '6abcec29025330c008c13d01'], // C-1 舱室钥匙卡
  ['6ab86f5379628da6aaae8502', '59136e1e86f774432f15d133', '56f40101d2720b2a4d8b45d6', '6abc78174cfc00ecf698a701'], // 宿舍110房间钥匙
  ['6ab8324dab21830706a3ca06', '68e96180901b9b10270f1eed', '5714dc692459777137212e12', '6abcde1493b56724a87b1801'], // 邪教受害者公寓钥匙
  ['6ab88f0eca4953da69d73f03', '679b9716597ba2ed120c3d3f', '5704e554d2720bac5b8b456e', '6abcaba128bfe7ad4cebba01'], // Knossos LLC 设施钥匙
  ['6aba365a262ef12b8fcd5905', '66acd6702b17692df20144c0', '55f2d3fd4bdc2d5f408b4567', '6abc6959000f70483f525501'], // TerraGroup 仓库钥匙卡
];

function verifySource(detail, config, transform, point, guide) {
  const { markerId, layer, x, y, w, h } = point;
  const source = config.markers.find(m => m.id === markerId);
  const floor = config.floors.find(f => String(f.key) === layer);
  assert.ok(source && floor && config.mapId === detail.id, '地图缓存缺少对应剧情点 ' + markerId);
  assert.deepEqual([source.map_id, String(source.floor_key), +source.x, +source.y, floor.width, floor.height],
    [detail.id, layer, x, y, w, h], '剧情点和地图源数据不一致 ' + markerId);
  const world = projectWikiPoint(detail, transform, layer, x, y);
  // wiki-guides 的世界坐标保留三位小数。
  assert.ok(Math.hypot(world.x - guide.position.x, world.z - guide.position.z) < 0.001,
    '标定结果和 Wiki 快照不一致 ' + markerId);
}

function buildStoryFixes({
  stories = require('../data/storylines.json').storylines,
  variants = require('../data/storylines-branches.json').variants,
  guides = require('../data/wiki-guides.json').maps,
  maps = require('../data/maps-dump.json').maps,
  manual = require('../data/story-point-fixes.json')._manual || {},
  cache,
} = {}) {
  const fixes = { _note: '剧情主线和分支复用 Wiki 地图标定。人工实测值写入 _manual，运行 node tools/calibrate-story-points.js --write 更新。' };
  const details = new Map(maps.map(m => [m.detail.id, m.detail]));
  const seen = new Map(), sources = new Map();
  let total = 0, verified = 0;
  for (const story of [...stories, ...Object.values(variants).flat()]) {
    for (const step of story.steps) {
      const { objId } = step;
      if (step.map) assert.deepEqual(step.map, step.maps[0], '首个剧情点不一致 ' + objId);
      for (const p of step.maps) {
        total++;
        const { mapId, markerId, layer, x, y, w, h } = p;
        const key = objId + ':' + markerId;
        const raw = [mapId, layer, x, y, w, h];
        if (seen.has(key)) {
          assert.deepEqual(raw, seen.get(key), '分支剧情点冲突 ' + key);
          continue;
        }
        seen.set(key, raw);
        const detail = details.get(mapId);
        assert.ok(detail && [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && x <= w && y <= h,
          '无效剧情点 ' + key);
        // 海岸线的不同步骤共用同一个标记，标题也会改。只按地图和稳定标记 ID 匹配。
        const matches = (guides[mapId] || []).filter(g => g.id === markerId);
        const [guide] = matches;
        assert.ok(matches.length === 1 && validPoint(guide) && guide.kind === 'other',
          '缺少唯一的 Wiki 剧情点 ' + key);
        const wikiFloorLayer = floorOf(detail, layer)?.layer;
        assert.ok(wikiFloorLayer && wikiFloorLayer === guide.wikiFloorLayer, '剧情楼层不符 ' + key);
        if (cache && !sources.has(mapId)) {
          const name = path.join(cache, 'map-' + mapId + '.json');
          const config = fs.existsSync(name) && JSON.parse(fs.readFileSync(name, 'utf8'));
          sources.set(mapId, config && { config, transform: calibrate(detail, config).transform });
        }
        const source = sources.get(mapId);
        if (source) {
          verifySource(detail, source.config, source.transform, p, guide);
          verified++;
        }
        // Wiki 的 y 是楼层代表高度，只有人工实测的 worldY 可以作定位高度。
        const fix = { worldX: guide.position.x, worldZ: guide.position.z, wikiFloorLayer, ...manual[objId]?.[markerId] };
        assert.ok([fix.worldX, fix.worldZ, fix.worldY ?? 0].every(Number.isFinite), '无效人工坐标 ' + key);
        (fixes[objId] ||= {})[markerId] = fix;
      }
    }
  }
  if (cache) assert.ok(verified, '指定目录中没有对应的地图缓存');
  const stages = new Map([...stories, ...Object.values(variants).flat()].flatMap(s => s.steps.map(t => [t.objId, t])));
  fixes._entrances = {};
  for (const [id, key, mapId, markerId] of storyDoors) {
    const step = stages.get(id);
    if (!step || step.maps.some(m => m.mapId === mapId)) continue;
    assert.ok(step.items.some(k => k.id === key), '剧情门锁需求已变更 ' + id);
    const locks = details.get(mapId).locks.filter(l => l.lockType === 'door' && l.key?.id === key);
    const guide = guides[mapId].find(g => g.id === markerId && g.kind === 'other');
    const p = locks[0]?.position;
    assert.ok(locks.length === 1 && guide?.wikiFloorLayer && p && [p.x,p.y,p.z].every(Number.isFinite) &&
      Math.hypot(p.x - guide.position.x, p.z - guide.position.z) <= 4, '请重新核对剧情入口 ' + id);
    fixes._entrances[id] = { mapId, markerId, worldX: p.x, worldY: p.y, worldZ: p.z, wikiFloorLayer: guide.wikiFloorLayer };
  }
  fixes._manual = manual;
  fixes._offset = { x: 0, z: 0 };
  return { fixes, total, unique: seen.size, verified };
}

function run(write, cache) {
  const { fixes, total, unique, verified } = buildStoryFixes({ cache });
  if (write) writeJsonAtomicSync(file, JSON.stringify(fixes, null, 1) + '\n');
  else assert.deepEqual(fixes, require(file), '剧情坐标已过期，请用 --write 更新');
  console.log(`[story] ${write ? '更新' : '核对'} ${total} 处引用，${unique} 组剧情点` +
    (cache ? `，原图复算 ${verified} 组` : ''));
}

const writeStoryFixes = cache => run(true, cache);
module.exports = { buildStoryFixes, writeStoryFixes };
if (require.main === module) {
  const cache = process.argv.find(s => s.startsWith('--cache='))?.slice('--cache='.length);
  run(process.argv.includes('--write'), cache);
}
