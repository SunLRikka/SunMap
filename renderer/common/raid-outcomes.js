import { pointInPolygon } from './point-in-polygon.js';

export const outcomeNames = { survived:'幸存撤离', runthrough:'匆匆逃离', death:'阵亡', mia:'失踪' };
export const escaped = status => status === 'survived' || status === 'runthrough';
const finitePoint = p => p && [p.x,p.y,p.z,p.at].every(Number.isFinite);
const belongs = (exit, role) => !role || role === exit.faction || exit.faction === 'shared';
export function raidExits(raid, map) {
  if (!map || map.id !== raid.mapId) return [];
  const exits = new Map();
  for (const e of map.extracts || []) {
    if (!e.id || !e.name || !belongs(e,raid.role)) continue;
    // 工厂 3 号门、森林郊区等各有两个角色轮廓，但实际是同一出口。
    const prev = exits.get(e.id);
    exits.set(e.id, prev && prev.faction !== e.faction ? {...prev, faction:'shared'} : e);
  }
  return [...exits.values()];
}

// 即使落在出口轮廓内也可能在读秒时死亡。这里只做候选，不写进统计。
export function exitCandidate(raid, map) {
  const p = raid.shots?.at(-1);
  if (raid.transit || !finitePoint(p) || !(p.at >= raid.start && p.at < raid.end && raid.end - p.at <= 90000)) return null;
  const choices = [];
  if (!map || map.id !== raid.mapId) return null;
  for (const exit of map.extracts || []) {
    if (!exit.id || !exit.name || !belongs(exit,raid.role)) continue;
    const c = exit.position;
    if (!c || ![c.x,c.y,c.z].every(Number.isFinite)) continue;
    if (p.y < (exit.bottom ?? c.y)-5 || p.y > (exit.top ?? c.y)+5) continue;
    const distance = Math.hypot(p.x-c.x,p.z-c.z);
    const inside = !!exit.outline?.length && pointInPolygon(exit.outline.map(({x,z})=>({x,y:z})),p.x,p.z);
    if (inside || distance <= 35) choices.push({exit,distance,inside,seconds:Math.ceil((raid.end-p.at)/1000)});
  }
  choices.sort((a,b)=>Number(b.inside)-Number(a.inside) || a.distance-b.distance);
  const best = choices[0];
  const other = choices.find(c=>c.exit.id !== best.exit.id);
  if (!best || other && other.inside === best.inside &&
      (best.inside || other.distance - best.distance < 5)) return null;
  return best;
}

export function outcomeRecord(raid, map, status, exitId, shotIndex) {
  if (!Object.hasOwn(outcomeNames,status) || raid.transit || !Number.isFinite(raid.start) ||
      !Number.isFinite(raid.end) || raid.end <= raid.start) return null;
  const {id,mapId,start,end,role} = raid;
  const entry = {id,mapId,start,end,role,status};
  if (escaped(status) && exitId) {
    const exit = raidExits(raid,map).find(e=>e.id === exitId);
    if (!exit) return null;
    entry.exitId = exit.id;
    entry.exitName = exit.name;
  }
  if (status === 'death' && shotIndex != null) {
    const p = Number.isInteger(shotIndex) ? raid.shots?.[shotIndex] : shotIndex;
    if (!finitePoint(p) || p.at < start || p.at >= end) return null;
    const {x,y,z,at} = p;
    entry.point = {x,y,z,at};
  }
  return entry;
}

// 以归档战局的稳定摘要去重。原日志轮转后，已核对的战局仍保留。与点位反馈完全分开。
export function raidBook(storage, mode) {
  const prefix = 'sunmap.raid-outcome.v1.' + mode + '.';
  const entries = new Map();
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(prefix)) continue;
    try {
      const row = JSON.parse(storage.getItem(key));
      if (row && row.id === key.slice(prefix.length) && typeof row.mapId === 'string' &&
          Number.isFinite(row.start) && Number.isFinite(row.end) && row.start < row.end &&
          Object.hasOwn(outcomeNames,row.status) && (!row.point || (finitePoint(row.point) &&
            row.start <= row.point.at && row.point.at < row.end))) entries.set(row.id,row);
    } catch { /* 单条损坏不影响其他战局 */ }
  }
  return {
    entries,
    put(row) {
      storage.setItem(prefix + row.id,JSON.stringify(row));
      entries.set(row.id,row);
    },
    remove(id) {
      storage.removeItem(prefix+id);
      entries.delete(id);
    },
  };
}

export function outcomeStats(book, raids, maps, mapId = '', role = '') {
  const selected = r => (!mapId || r.mapId === mapId) && (!role || role === r.role);
  const result = {survived:0, runthrough:0, death:0, mia:0, pending:0, transit:0, unknownExit:0, deaths:[], exits:[]};
  const exits = new Map();
  const key = (m,id)=>m+'/'+id;
  for (const [id, map] of maps) {
    if (mapId && id !== mapId) continue;
    for (const e of raidExits({mapId:id,role},map)) {
      exits.set(key(id,e.id),{mapId:id,exit:e,count:0});
    }
  }
  const transfers = new Set();
  for (const r of raids) {
    if (!selected(r)) continue;
    if (r.transit) { result.transit++; transfers.add(r.id); }
    else if (!book.entries.has(r.id)) result.pending++;
  }
  for (const r of book.entries.values()) {
    if (!selected(r) || transfers.has(r.id)) continue;
    result[r.status]++;
    if (r.status === 'death') result.deaths.push(r);
    if (escaped(r.status)) {
      const match = r.exitId && exits.get(key(r.mapId,r.exitId));
      if (match) match.count++;
      else result.unknownExit++;
    }
  }
  result.deaths.sort((a,b)=>b.end-a.end);
  result.exits = [...exits.values()].sort((a,b)=>b.count-a.count || a.mapId.localeCompare(b.mapId) ||
    a.exit.name.localeCompare(b.exit.name,'zh-CN'));
  return result;
}
