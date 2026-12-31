'use strict';

// node tools/build-market-supply.js [SPT_Data] [--check]
// 同一模板的散物和容器抽取可比较相对供给。没有按堆叠数、实际进图人次、拾取率或服务器倍率折算。
const fs = require('node:fs');
const path = require('node:path');
const data = path.resolve(__dirname, '../data');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const add = (map, key, value) => map.set(key, (map.get(key) || 0) + value);
const round = n => Number(n.toPrecision(7));
const top = values => [...values].sort(([a,x],[b,y]) => y-x || a.localeCompare(b)).slice(0,2);

function weight(value) {
  if (!Number.isFinite(value) || value < 0) throw new Error('物资池权重非法');
  return value;
}

function meanDraws(pool) {
  let sum = 0, total = 0;
  for (const entry of pool) {
    const w = weight(entry.relativeProbability);
    sum += w;
    total += w * weight(entry.count);
  }
  return sum ? total / sum : 0;
}

// 一次只保留一张地图。用主图 ID 而非显示名排除活动、夜图和重复难度。
function* mapTables(directory, maps) {
  const locations = path.join(directory, 'database/locations');
  const names = new Map(maps.filter(m => /^[a-f0-9]{24}$/.test(m.id)).map(m => [m.id, m.detail.name]));
  const matched = new Set();
  for (const name of fs.readdirSync(locations).sort()) {
    const dir = path.join(locations, name);
    const base = path.join(dir, 'base.json');
    if (!fs.existsSync(base)) continue;
    const id = read(base)._Id;
    if (!names.has(id)) continue;
    if (matched.has(id)) throw new Error('重复的主图 ' + name);
    matched.add(id);
    // 强制刷新含任务专属物品和剧情物资，机枪、静态附加物和这些固定物资不进入随机池。
    yield { id, name:names.get(id), boxes:read(path.join(dir, 'staticContainers.json')).staticContainers,
      pools:read(path.join(dir, 'staticLoot.json')), loose:read(path.join(dir, 'looseLoot.json')).spawnpoints };
  }
  if (matched.size !== names.size) throw new Error('SPT 主图与地图快照不完整，请核对版本');
}

function aggregateSupply(tables, { itemIds, containerNames, version, gameVersion }) {
  const maps = [], rows = new Map(), draws = new Map();
  const stats = { loosePools:0, boxes:0, emptyTables:0, unlistedEntries:0 };
  for (const { id, name, loose, boxes, pools } of tables) {
    maps.push({ id, name });
    stats.loosePools += loose.length;
    stats.boxes += boxes.length;
    function credit(item, value, box) {
      if (!value) return;
      // 未收录物品仍参与分母，不能把它们的权重分给已收录物品。
      if (!itemIds.has(item)) { stats.unlistedEntries++; return; }
      if (!rows.has(item)) rows.set(item, { loose:0, container:0, maps:new Map(), boxes:new Map() });
      const row = rows.get(item);
      if (box) {
        row.container += value;
        add(row.boxes, box, value);
      } else row.loose += value;
      add(row.maps, id, value);
    }
    for (const point of loose) {
      // composedKey 关联候选根物品，数组顺序不可靠。枪械预装配件不能再算一次独立散物。
      const roots = new Map();
      for (const i of point.template.Items) {
        if (i.parentId) continue;
        if (i.composedKey == null || roots.has(i.composedKey)) throw new Error('散物根物品关联不唯一');
        roots.set(i.composedKey, i._tpl);
      }
      const total = point.itemDistribution.reduce((n,s) => n + weight(s.relativeProbability), 0);
      if (!total) continue;
      const factor = weight(point.probability) / total;
      for (const entry of point.itemDistribution) {
        const item = roots.get(entry.composedKey?.key);
        if (!item) throw new Error('缺少散物候选根物品');
        credit(item, factor * entry.relativeProbability);
      }
    }
    const frequency = new Map();
    for (const box of boxes) {
      const type = box.template.Items.find(i => i._id === box.template.Root)?._tpl;
      if (!pools[type]) throw new Error('容器未匹配该地图的物资池');
      add(frequency, type, weight(box.probability));
    }
    for (const [type, instances] of frequency) {
      const table = pools[type];
      const total = table.itemDistribution.reduce((n,s) => n + weight(s.relativeProbability), 0);
      if (!total) { stats.emptyTables++; continue; }
      const count = instances * meanDraws(table.itemcountDistribution);
      add(draws, type, count);
      for (const entry of table.itemDistribution) credit(entry.tpl, count * entry.relativeProbability / total, type);
    }
  }
  if (!maps.length || !rows.size) throw new Error('未找到有效的主图供给数据');
  const items = {}, containers = {};
  for (const id of [...rows.keys()].sort()) {
    const r = rows.get(id);
    // 固定除以全部主图数，包括未出现该物品的主图。share 为同模板所有地图的单次抽取权重份额。
    items[id] = { loose:round(r.loose/maps.length), container:round(r.container/maps.length), maps:r.maps.size,
      topMaps:top(r.maps).map(([map]) => map), topContainers:top(r.boxes).map(([id, mass]) => {
        containers[id] = containerNames[id + ' Name'] || id;
        return { id, share:round(mass/draws.get(id)) };
      }) };
  }
  return { schema:1, source:'SPT', version, gameVersion,
    scope:'仅统计主图随机池。各图等权，未收录不代表无供给，未计堆叠、强制刷新、随身装备和运行时调整。',
    unit:'loose 和 container 为主图平均相对份数。share 是同类容器跨图按抽取量加权的单次抽取权重占比，范围 0 到 1，不能当作实际掉率。',
    maps, containers, stats, items };
}

function buildSupply(directory) {
  const deps = read(path.join(directory, '../SPT.Server.deps.json'));
  const version = Object.keys(deps.libraries).find(k => k.startsWith('SPT.Server/'))?.split('/')[1]?.split('+')[0];
  const core = read(path.join(directory, 'configs/core.json'));
  if (!version || core.projectName !== 'SPT' || !core.compatibleTarkovVersion) throw new Error('无法核验 SPT 来源与版本');
  const maps = read(path.join(data, 'maps-dump.json')).maps;
  return aggregateSupply(mapTables(directory, maps), {
    itemIds:new Set(read(path.join(data, 'economy-dump.json')).items.map(i => i.id)),
    containerNames:read(path.join(directory, 'database/locales/global/ch.json')),
    version, gameVersion:core.compatibleTarkovVersion,
  });
}

if (require.main === module) {
  const directory = process.argv.slice(2).find(s => !s.startsWith('--')) || path.resolve(__dirname, '../../SPT/SPT_Runtime/SPT_Data');
  const supply = buildSupply(directory);
  const target = path.join(data, 'market-supply.json');
  const json = JSON.stringify(supply) + '\n';
  if (process.argv.includes('--check')) {
    if (json !== fs.readFileSync(target, 'utf8')) throw new Error('供给快照与重建结果不一致');
  } else fs.writeFileSync(target, json);
  console.log(JSON.stringify({ version:supply.version, maps:supply.maps.length, items:Object.keys(supply.items).length, ...supply.stats }));
}

module.exports = { aggregateSupply, buildSupply, meanDraws };
