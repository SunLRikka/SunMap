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

async function collect() {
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
      const { id, name } = matches[0];
      const { type, icon, color } = ref;
      result.types[id] = { itemId: id, type, name, shortName: type === 'employee' ? '用户' : ref.shortName, icon, color };
      points.push({ uuid, itemId: id, type, x, y, z, note: String(entry.locationNote || '').trim() });
    }
    if (points.length) result.maps[d.id] = { key: d.key, name: d.name, points };
  }
  result.total = seen.size;
  if (Object.keys(result.types).length !== 8 || new Set(Object.values(result.types).map(t => t.type)).size !== 8 ||
      !result.total || (fs.existsSync(output) && JSON.parse(fs.readFileSync(output)).total > result.total)) {
    throw Error('返回数据不完整，保留原点位');
  }
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  console.log('第二赛季', Object.keys(result.maps).length, '张地图', result.total, '个点位');
}

collect().catch(error => { console.error(error.message); process.exitCode = 1; });
