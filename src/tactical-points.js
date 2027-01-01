'use strict';
const fs = require('node:fs');
const path = require('node:path');

const fields = {
  'event-points.json': ['eventPoints'],
  'boss-tactical-points.json': ['bossStays', 'guardPosts', 'patrolRoutes'],
};

function validateLayer(layer, file) {
  const ids = new Set();
  if (layer?.schema !== 1 || !layer.maps || Array.isArray(layer.maps) || typeof layer.maps !== 'object') {
    throw Error('无效点位版本或地图表');
  }
  function check(p, route = false) {
    if (!p || !p.id || typeof p.id !== 'string' || ids.has(p.id) || p.source !== 'extracted' ||
        !['high', 'medium'].includes(p.confidence) || !p.evidence || !p.name ||
        (!route && (!p.position || !['x','y','z'].every(k => Number.isFinite(p.position[k]))))) {
      throw Error('无效或重复的点位 ' + p?.id);
    }
    ids.add(p.id);
  }
  for (const [id, map] of Object.entries(layer.maps)) {
    if (!id || !map || Object.keys(map).some(k => !fields[file].includes(k))) throw Error('无效地图字段 ' + id);
    for (const field of fields[file]) {
      if (!Array.isArray(map[field])) throw Error('缺少点位数组 ' + field);
      const route = field === 'patrolRoutes';
      for (const p of map[field]) {
        check(p, route);
        if (field === 'eventPoints' ? !['mainTree','tree'].includes(p.kind) : !p.bossId || !p.zone) {
          throw Error('缺少点位归属 ' + p.id);
        }
        if (route) {
          if (!/^[a-z0-9_-]+$/.test(p.bossKey || '')) throw Error('路径缺少 Boss 图例归属 ' + p.id);
          if (!Array.isArray(p.points) || p.points.length < 2) throw Error('路径缺少节点 ' + p.id);
          for (const pt of p.points) check(pt);
        }
      }
    }
  }
  return layer;
}

// 普通 overlay 按同名 + 150 米去重，会误删同一路线上的相邻节点。这里严格按地图 ID 关联。
function applyTacticalPoints(maps, dataRoot) {
  for (const file of Object.keys(fields)) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dataRoot, file), 'utf8'));
      const layer = validateLayer(raw, file);
      for (const { detail } of maps) {
        if (!detail || !Object.hasOwn(layer.maps, detail.id)) continue;
        // 实测、Wiki 和社区确认记录在独立 overlay 内，自动导出只填空白图。
        if (file === 'event-points.json' && (detail.fieldNotes?.some(p => p.kind === 'holiday') ||
            detail.eventPoints?.some(p => p.source !== 'extracted'))) continue;
        Object.assign(detail, layer.maps[detail.id]);
      }
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('[maps-data] 忽略 ' + file, e.message);
    }
  }
}

module.exports = { applyTacticalPoints, validateLayer };
