'use strict';

// 剧情坐标和楼层由 tools/calibrate-story-points.js 离线生成。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { buildStoryFixes } = require('../tools/calibrate-story-points');
const stories = require('../data/storylines.json').storylines;
const { variants } = require('../data/storylines-branches.json');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');

test('Paradigm 航运文件：手工锚点原样保留', () => {
  const fix = JSON.parse(read('data/story-point-fixes.json'));
  const m = fix['6ab8c58e3b2a387d2b35fd05']['6ab8d738f8b26407a6927201'];
  assert.deepStrictEqual(
    { x: m.worldX, y: m.worldY, z: m.worldZ },
    { x: 34.2, y: 13.3, z: -849.8 },
  );
  // 每个点都单独换算过，再叠一个全局偏移就是二次修正
  assert.deepStrictEqual(fix._offset, { x: 0, z: 0 }, '全局偏移应该归零');
});

test('主线、所有选择分支及多位置目标逐点核对坐标和楼层，离线重建不丢人工锚点', () => {
  const { fixes, total, unique } = buildStoryFixes();
  assert.deepStrictEqual(fixes, require('../data/story-point-fixes.json'));
  const guides = require('../data/wiki-guides.json').maps;
  const seen = new Set();
  let refs = 0;
  for (const story of [...stories, ...Object.values(variants).flat()]) {
    for (const { objId, maps } of story.steps) {
      for (const { mapId, markerId } of maps) {
        const fix = fixes[objId][markerId];
        const g = guides[mapId].find(m => m.id === markerId);
        assert.deepStrictEqual(fix, {
          worldX: g.position.x, worldZ: g.position.z, wikiFloorLayer: g.wikiFloorLayer,
          ...fixes._manual[objId]?.[markerId],
        });
        seen.add(objId + ':' + markerId);
        refs++;
      }
    }
  }
  assert.strictEqual(total, refs);
  assert.strictEqual(unique, seen.size);
  assert.ok(unique >= 126 && total >= 276);
  assert.match(read('tools/build-coords.js'), /require\('\.\/calibrate-story-points'\)\.writeStoryFixes\(/);
});

test('缺失或重复标记、楼层不符、分支原始坐标冲突时拒绝覆盖修正表', () => {
  const step = stories.find(s => s.name === '陨落星辰').steps[6];
  const { mapId, markerId } = step.map;
  const guide = require('../data/wiki-guides.json').maps[mapId].find(g => g.id === markerId);
  const one = { stories: [{ steps: [step] }], variants: {} };
  for (const bad of [[], [guide, guide], [{ ...guide, wikiFloorLayer: 'Second_Floor' }]]) {
    assert.throws(() => buildStoryFixes({ ...one, guides: { [mapId]: bad } }), /唯一|楼层/);
  }
  const changed = { ...step.map, x: step.map.x + 1 };
  const branch = { steps: [{ ...step, map: changed, maps: [changed] }] };
  assert.throws(() => buildStoryFixes({ ...one, variants: { test: [branch] } }), /分支剧情点冲突/);
});

test('陨落星辰第 7 步的记录仪在森林飞机轮廓旁，默认和两种选择使用相同点位', async () => {
  const { makeProjection, mapPixelBounds, distToSegment } = await import('../renderer/common/map-view.js');
  const { detail } = require('../data/maps-dump.json').maps.find(m => m.detail.key === 'woods');
  const story = stories.find(s => s.name === '陨落星辰');
  const fixes = require('../data/story-point-fixes.json');
  const svg = read('data/maps/Woods.svg');
  const [, , width, height] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const proj = makeProjection(detail), bounds = mapPixelBounds(detail, proj);
  // Plane 的第一条路径以绝对起点、相对三次曲线和三段直线开始。第三段是记录仪旁的机身边缘。
  const path = svg.match(/<g id="Plane"[^>]*>\s*<path d="(M[^c]+c[^l]+l[^a-z]+)/i)[1];
  const [x, y, , , , , dx, dy, ax, ay, bx, by, cx, cy] = path.match(/-?(?:\d*\.)?\d+/g).map(Number);
  const x1 = x + dx + ax + bx, y1 = y + dy + ay + by;
  assert.ok(variants[story.id].length >= 3);
  for (const { steps } of [story, ...variants[story.id]]) {
    const step = steps.find(s => s.index === 7);
    assert.strictEqual(step.title, '从飞机上回收飞行记录仪');
    assert.strictEqual(step.map.mapId, detail.id);
    const fix = fixes[step.objId][step.map.markerId];
    assert.strictEqual(fix.wikiFloorLayer, '__base__');
    const p = proj.project(fix.worldX, fix.worldZ);
    const point = { x: (p.x - bounds.minX) * width / bounds.width, y: (p.y - bounds.minY) * height / bounds.height };
    assert.ok(distToSegment(point.x, point.y, x1, y1, x1 + cx, y1 + cy) < 0.5, JSON.stringify(point));
  }
});

test('换算结果落在合理范围：实验室/森林的点贴着同名地标', () => {
  const fix = JSON.parse(read('data/story-point-fixes.json'));
  const dump = JSON.parse(read('data/maps-dump.json'));
  const nearest = (mapName, x, z) => {
    const d = dump.maps.find((m) => m.name === mapName).detail;
    let best = null;
    for (const l of d.labels || []) {
      const dd = Math.hypot(l.position[0] - x, l.position[1] - z);
      if (!best || dd < best.d) best = { d: dd, t: l.text };
    }
    return best;
  };
  const stories = JSON.parse(read('data/storylines.json'));
  const find = (title) => {
    for (const sl of stories.storylines || []) {
      for (const st of sl.steps || []) {
        if (st.title !== title) continue;
        const m = (st.maps || [])[0];
        const w = m && fix[st.objId] && fix[st.objId][m.markerId];
        if (w) return { map: m.mapName, ...w };
      }
    }
    return null;
  };
  const room = find('搜查实验室机房');
  assert.ok(room, '没找到「搜查实验室机房」');
  assert.ok(nearest(room.map, room.worldX, room.worldZ).d < 60, '机房点离「机房」地标太远');
  const plane = find('在森林找到坠毁的飞机');
  assert.ok(plane, '没找到「在森林找到坠毁的飞机」');
  assert.ok(nearest(plane.map, plane.worldX, plane.worldZ).d < 60, '坠机点离「坠机点」地标太远');
});

test('渲染层加载剧情时合并修正，并优先用世界坐标落点', () => {
  const js = read('renderer/map.js');
  assert.match(js, /story-point-fixes\.json/, '没有加载修正文件');
  assert.match(js, /story\.data = prepareStorylines\(data, branches, fixes\)/, '没有合并分支和修正数据');
  assert.match(js, /fixes\._offset/, '没有读取全局偏移');
  assert.match(js, /story\.worldOffset\.x/, '没有给像素反投影结果加全局偏移');
  assert.match(js, /worldX: m\.worldX, worldY: m\.worldY, worldZ: m\.worldZ/, '跳转参数没带世界坐标');
  assert.match(js, /Number\.isFinite\(Number\(p\.worldX\)\)/, '没有优先使用修正后的世界坐标');
});
