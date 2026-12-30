'use strict';

// 第二赛季的点位接口仍沿用原分类 ID，物品库却已换成独立 ID。两者必须按英文全名核对。
const fs = require('node:fs');
const path = require('node:path');
const { maps } = require('../data/maps-dump.json');
const previous = require('../data/season-documents.json');
const { items } = require('../data/economy-dump.json');
const source = 'https://member.kaedeori.com/api/tarkov/season-document/location/list';
const output = path.resolve(__dirname, '../data/season-2.json');
const cache = process.argv.find(arg => arg.startsWith('--cache='))?.slice(8);

function checkCoverage(result, saved) {
  if (Object.keys(result.types).length !== 8 || new Set(Object.values(result.types).map(t => t.type)).size !== 8 ||
      !result.total || saved?.total > result.total) throw Error('返回数据不完整，保留原点位');
  // 同一 UUID 可能更正地图（本次森林两点迁回工厂）。按全局 ID 查丢失，并单独检查整图空响应。
  const current = new Map(Object.entries(result.maps).flatMap(([id, map]) => map.points.map(p => [p.uuid, id])));
  const missing = [], moved = [];
  for (const [id, map] of Object.entries(saved?.maps || {})) {
    if (!result.maps[id]?.points.length) throw Error('缺少地图，保留原点位 ' + map.key);
    for (const p of map.points) {
      if (!current.has(p.uuid)) missing.push(p.uuid);
      else if (current.get(p.uuid) !== id) moved.push(p.uuid);
    }
  }
  return { missing, moved };
}

// 物价源曾给每类名称附上两次赛季后缀。点位刷新不应把已核对的地图用词也改掉。
function passTypeName(item, type, saved) {
  const known = saved?.season === 2 && saved.types?.[item.id];
  if (known?.type === type && known.itemId === item.id && known.name?.endsWith('（第二赛季）')) return known.name;
  return item.name.replace(/(?:（第\s*2\s*赛季）|（第二赛季）)+$/, '（第二赛季）');
}

async function collect() {
  const saved = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output)) : null;
  const result = { season: 2, source, fetchedAt: new Date().toISOString(), types: {}, maps: {}, total: 0 };
  const seen = new Set();
  // 码头无通行证点位接口，活动地图不与主图共用数据。
  for (const { detail: d } of maps) {
    if (d.id.startsWith('halloween-') || d.key === 'terminal') continue;
    const reply = cache ? JSON.parse(fs.readFileSync(path.join(cache, 'season-' + d.id + '.raw'))) :
      await fetch(source + '?mapId=' + d.id, { signal: AbortSignal.timeout(25000) }).then(r => r.json());
    if (reply.data?.currentSeason !== 2 || !Array.isArray(reply.data.list)) throw Error('赛季响应异常 ' + d.key);
    const points = [];
    for (const entry of reply.data.list) {
      const { uuid, item, position: { x, y, z } } = entry;
      const ref = previous.types[item.id];
      const matches = items.filter(i => i.nameEn === item.name + ' (Season 2)');
      const [[a, b], [c, e]] = d.bounds;
      // 中心区 21 级以上变体共用坐标，接口按主图查询时返回变体 ID。
      const sameMap = entry.mapId === d.id || (d.key === 'ground-zero' && entry.mapId === '65b8d6f5cdde2479cb2a3125');
      if (!uuid || seen.has(uuid) || !sameMap || entry.season !== 2 || !ref || matches.length !== 1 ||
          ![x,y,z].every(Number.isFinite) || (a-x)*(c-x) > 0 || (b-z)*(e-z) > 0) throw Error('点位待核实 ' + d.key + ' ' + uuid);
      seen.add(uuid);
      const { id } = matches[0];
      const { type, icon, color } = ref;
      const name = passTypeName(matches[0], type, saved);
      result.types[id] = { itemId: id, type, name, shortName: type === 'employee' ? '用户' : ref.shortName, icon, color };
      points.push({ uuid, itemId: id, type, x, y, z, note: String(entry.locationNote || '').trim() });
    }
    if (points.length) result.maps[d.id] = { key: d.key, name: d.name, points };
  }
  result.total = seen.size;
  const { missing, moved } = checkCoverage(result, saved);
  if (missing.length || moved.length) console.log('撤下', missing.length, '更正地图', moved.length);
  if (process.argv.includes('--check')) {
    require('node:assert/strict').deepStrictEqual({ ...result, fetchedAt: saved?.fetchedAt }, saved, '当前 S2 点位与来源不一致');
  } else {
    fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  }
  console.log('第二赛季', Object.keys(result.maps).length, '张地图', result.total, '个点位');
}

module.exports = { checkCoverage, passTypeName };
if (require.main === module) collect().catch(error => { console.error(error.message); process.exitCode = 1; });
