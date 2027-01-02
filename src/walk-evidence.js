'use strict';

const { createHash } = require('node:crypto');
const { routeFloorKey } = require('../renderer/common/radar-navigation');
const { cell } = require('../renderer/common/atlas-ground');
const { floorGrid, restrictLocks, accessEdges } = require('../renderer/common/indoor-route');
const { routeGrid, terrainLeg } = require('../renderer/common/atlas-route');

// 只保留能回到两次真实观测的短段。时间间隔、垂直误差和距离上限都不是通行许可。
const limits = { minMs:200, maxMs:5000, maxMeters:8, maxRise:1.2, maxMps:9, maxDetour:3 };
const anonymous = value => createHash('sha256').update(String(value)).digest('hex').slice(0,24);
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const xyz = p => ({ x:p.x, y:p.y, z:p.z });
const valid = p => [p.x,p.y,p.z].every(v => Number.isFinite(v) && Math.abs(v)<10000);

function shotTime(name, modified) {
  const m = /^(\d{4}-\d\d-\d\d)\[(\d\d)-(\d\d)\]/.exec(name);
  if (!m) return null;
  const minute = Date.parse(m[1]+'T'+m[2]+':'+m[3]);
  // 文件名精度只有分钟，修改时间补充秒数。复制后写入时间错位时不猜局次。
  return modified >= minute-2000 && modified < minute+62000 ? Math.round(modified) : null;
}

function segmentBlocker(a, b) {
  const ms = b.ts-a.ts, meters = distance(a,b);
  if (a.floor !== b.floor || Math.abs(a.y-b.y) > limits.maxRise) return 'layer';
  if (ms < limits.minMs || ms > limits.maxMs) return 'gap';
  if (meters < .2) return 'still';
  if (meters > limits.maxMeters || meters*1000 > limits.maxMps*ms) return 'jump';
  return null;
}

// 不能用主图的「只有危险区时画方向」回退，也不允许把点吸到墙对面最近的落脚格。
function sampledPath(detail, rows) {
  const doors = accessEdges(detail);
  return (a,b) => {
    const grid = floorGrid(rows,a,b);
    if (!grid) return null;
    routeGrid(grid, detail.hazards, [a,b]);
    restrictLocks(grid, doors, []);
    let height;
    for (const p of [a,b]) {
      const i = cell(grid,p.x,p.z);
      if (i < 0 || grid.walls[i]&5) return null;
      // 截图给出相机高度，本地样本通常高于可走面约 1.4 米。只核对，保留原始 Y。
      const above = p.y-grid.floor[i]/100;
      if (above < -.25 || above > 1.85 || (height != null && Math.abs(above-height) > .75)) return null;
      height = above;
    }
    return terrainLeg(grid,a,b);
  };
}

function buildWalkEvidence(raids, lookup, pathFor) {
  const maps = new Map(), ids = new Set();
  const stats = { raids:0, parts:0, points:0, inferred:0, invalid:0, layer:0, gap:0, still:0, jump:0, unverified:0 };
  for (const raid of raids) {
    const detail = lookup(raid.map);
    if (!detail) { stats.invalid += raid.points.length; continue; }
    if (!maps.has(detail.id)) maps.set(detail.id, { id:detail.id, key:detail.key, floors:new Map(), path:pathFor(detail) });
    const map = maps.get(detail.id);
    const id = anonymous(raid.identity || [map.id,raid.start]);
    const part = anonymous([id,raid.start]);
    ids.add(id);
    stats.parts++;
    // 按原时间顺序断开后才分层，同一楼层离开又返回也不拼接。
    let previous = null;
    const groups = new Map();
    for (const p of raid.points) {
      if (!valid(p) || !Number.isFinite(p.ts)) { stats.invalid++; previous = null; continue; }
      const floor = routeFloorKey(detail,p);
      const point = { ...xyz(p), floor, ts:p.ts };
      if (!map.floors.has(floor)) map.floors.set(floor,{ key:floor, parts:[] });
      if (!groups.has(floor)) {
        const group = { raid:id, part, observed:[], inferred:[] };
        groups.set(floor,group);
        map.floors.get(floor).parts.push(group);
      }
      const group = groups.get(floor);
      const to = group.observed.push({ ...xyz(p), ms:Math.round(p.ts-raid.start) })-1;
      stats.points++;
      const a = previous;
      previous = point;
      if (!a) continue;
      const reason = segmentBlocker(a,point);
      if (reason) { stats[reason]++; continue; }
      const path = map.path(a,point);
      const length = path?.slice(1).reduce((s,b,i)=>s+distance(path[i],b),0);
      if (!path || path.length<2 || path.some(q=>!valid(q) || routeFloorKey(detail,q)!==floor) ||
          !(length<=Math.min(distance(a,point)+limits.maxDetour, (point.ts-a.ts)*limits.maxMps/1000))) {
        stats.unverified++;
        continue;
      }
      // 中间点仅来自已有 SPT 可走面，不能提升为截图实测或把整条线刷成可通行。
      group.inferred.push({ from:to-1, to, via:path.slice(1,-1).map(xyz) });
      stats.inferred++;
    }
  }
  stats.raids = ids.size;
  return { schema:1, units:'m', source:{observed:'screenshot-filename', inferred:'spt-navmesh'}, limits, stats,
    maps:[...maps.values()].map(({id,key,floors})=>({id,key,floors:[...floors.values()]})) };
}

function* candidatePaths(report, { mapId, floor, raid } = {}) {
  if (report?.schema !== 1) throw Error('不支持的行走证据版本');
  for (const map of report.maps) {
    if (mapId && map.id!==mapId) continue;
    for (const layer of map.floors) {
      if (floor && layer.key!==floor) continue;
      for (const group of layer.parts) {
        if (raid && group.raid!==raid) continue;
        for (const edge of group.inferred) {
          const start = group.observed[edge.from], end = group.observed[edge.to];
          yield { mapId:map.id, floor:layer.key, raid:group.raid, part:group.part, inferred:true,
            from:edge.from, to:edge.to, durationMs:end.ms-start.ms, points:[xyz(start),...edge.via,xyz(end)] };
        }
      }
    }
  }
}

module.exports = { anonymous, shotTime, segmentBlocker, sampledPath, buildWalkEvidence, candidatePaths };
