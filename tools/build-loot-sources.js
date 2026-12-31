'use strict';

// node tools/build-loot-sources.js [SPT_Data] [--check]
// SPT 的静态容器 Position 常为 (0,0,0)。只能按地图和模板关联已有容器坐标，不能反推坐标。
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync, gunzipSync } = require('node:zlib');
const data = path.resolve(__dirname, '../data');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const positive = x => Number.isFinite(x) && x > 0;

function positions(template) {
  const points = template.IsGroupPosition && template.GroupPositions?.length
    ? template.GroupPositions.filter(p => positive(p.Weight)).map(p => p.Position)
    : [template.Position];
  return points.filter(p => [p?.x, p?.y, p?.z].every(Number.isFinite) && (p.x || p.z));
}

function areaIndex(point, labels) {
  // 远离已标地名的点保留坐标，避免把与地标相隔几百米的野外刷点误报为室内点。
  let index = -1, distance = 80;
  for (const [i, label] of labels.entries()) {
    if (point.y < label.bottom || point.y > label.top) continue;
    const d = Math.hypot(label.position[0] - point.x, label.position[1] - point.z);
    if (d < distance) { index = i; distance = d; }
  }
  return index;
}

function collectMap({ detail, loose, boxes, pools, containerNames, types, items }) {
  const labels = (detail.labels || []).filter(l => l.text && l.position?.length >= 2);
  const points = [], byPosition = new Map(), looseByItem = new Map();
  const boxesByType = new Map(), buckets = new Map();
  const collect = (id, pos) => {
    if (!items.has(id)) return;
    const coords = [pos.x, pos.y, pos.z].map(n => Math.round(n * 10));
    const key = coords.join(',');
    if (!byPosition.has(key)) {
      byPosition.set(key, points.length);
      points.push([...coords, areaIndex(pos, labels)]);
    }
    if (!looseByItem.has(id)) looseByItem.set(id, new Set());
    looseByItem.get(id).add(byPosition.get(key));
  };
  for (const p of loose) {
    if (!positive(p.probability)) continue;
    const roots = new Map(p.template.Items.filter(i => !i.parentId).map(i => [i.composedKey, i._tpl]));
    const coords = positions(p.template);
    for (const entry of p.itemDistribution) {
      if (!positive(entry.relativeProbability)) continue;
      const id = roots.get(entry.composedKey?.key);
      if (!id) throw new Error('散物候选没有对应的根物品');
      for (const pos of coords) collect(id, pos);
    }
  }
  for (const p of detail.lootLoose || []) {
    for (const pos of positions({ Position:p.position })) {
      for (const item of p.items || []) collect(item.id, pos);
    }
  }
  for (const p of detail.lootContainers || []) {
    const type = p.lootContainer.id;
    if (!boxesByType.has(type)) boxesByType.set(type, []);
    for (const pos of positions({ Position:p.position })) boxesByType.get(type).push([pos.x, pos.y, pos.z]);
  }
  const seen = new Set();
  for (const box of boxes) {
    if (!positive(box.probability)) continue;
    const type = box.template.Items.find(i => i._id === box.template.Root)?._tpl;
    if (seen.has(type)) continue;
    seen.add(type);
    const table = pools[type];
    if (!table) throw new Error('缺失容器表 ' + type);
    if (!table.itemcountDistribution.some(e => positive(e.relativeProbability) && positive(e.count))) continue;
    const known = types.get(type);
    const name = known?.name || containerNames[type + ' Name'];
    if (!name) throw new Error('缺失容器名称 ' + type);
    const itemIds = table.itemDistribution.filter(e => positive(e.relativeProbability) && items.has(e.tpl)).map(e => e.tpl);
    if (itemIds.length) buckets.set(type, {
      group: known ? 'loot:' + known.normalizedName : null,
      name, points: boxesByType.get(type) || [], items: itemIds,
    });
  }
  // 相同池子的物品共享位置数组，避免每件食物都重复存一遍整张街区。
  const rows = {}, shared = new Map(), groups = [];
  for (const [id, refs] of looseByItem) {
    const key = [...refs].join(',');
    if (!shared.has(key)) { shared.set(key, groups.length); groups.push([...refs]); }
    rows[id] = [shared.get(key)];
  }
  const containers = [];
  for (const { items: ids, ...box } of buckets.values()) {
    for (const id of ids) (rows[id] ||= [null]).push(containers.length);
    containers.push(box);
  }
  return { id: detail.id, name: detail.name, areas: labels.map(l => l.text), points, groups, containers, rows };
}

function buildLootSources(root) {
  const db = file => read(path.join(root, 'database', file + '.json'));
  const core = read(path.join(root, 'configs/core.json'));
  const version = Object.keys(read(path.join(root, '../SPT.Server.deps.json')).libraries)
    .find(k => k.startsWith('SPT.Server/'))?.split('/')[1]?.split('+')[0];
  if (!version || core.projectName !== 'SPT' || !core.compatibleTarkovVersion) throw new Error('SPT 版本无效');
  const main = new Map(read(path.join(data, 'maps-dump.json')).maps.filter(m => /^[a-f0-9]{24}$/.test(m.id)).map(m => [m.id,m.detail]));
  const items = new Set(read(path.join(data, 'economy-dump.json')).items.map(i => i.id));
  const types = new Map([...main.values()].flatMap(d => (d.lootContainers || []).map(p => [p.lootContainer.id, p.lootContainer])));
  const containerNames = db('locales/global/ch');
  const maps = [];
  for (const dir of fs.readdirSync(path.join(root, 'database/locations')).sort()) {
    const base = 'locations/' + dir + '/';
    if (!fs.existsSync(path.join(root, 'database', base, 'base.json'))) continue;
    const detail = main.get(db(base + 'base')._Id);
    if (!detail) continue;
    maps.push(collectMap({ detail, loose:db(base + 'looseLoot').spawnpoints, boxes:db(base + 'staticContainers').staticContainers,
      pools:db(base + 'staticLoot'), containerNames, types, items }));
    main.delete(detail.id);
  }
  if (main.size || !maps.length) throw new Error('SPT 和地图快照主图不匹配');
  return { schema:1, source:'SPT', version, gameVersion: core.compatibleTarkovVersion, maps };
}

if (require.main === module) {
  const root = process.argv.slice(2).find(s => !s.startsWith('--')) || path.resolve(__dirname, '../../SPT/SPT_Runtime/SPT_Data');
  const result = buildLootSources(root);
  const target = path.join(data, 'loot-sources.json.gz');
  const json = JSON.stringify(result);
  if (process.argv.includes('--check')) {
    if (json !== gunzipSync(fs.readFileSync(target)).toString()) throw new Error('刷点索引与当前 SPT 或地图数据不符');
  } else fs.writeFileSync(target, gzipSync(json, { level:9 }));
  console.log(JSON.stringify({ version:result.version, maps:result.maps.length, items:new Set(result.maps.flatMap(m => Object.keys(m.rows))).size,
    positions:result.maps.reduce((n,m)=>n+m.points.length,0), bytes:fs.statSync(target).size }));
}

module.exports = { collectMap, buildLootSources };
