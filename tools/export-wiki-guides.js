'use strict';

// node tools/export-wiki-guides.js --cache=build/wiki-guides [--fetch] [--exits] [--check|--write]
// Offline by default. Reuses map-<id>.html from build-task-spawn-images or
// map-<id>.json from fetch-wiki-markers. Only --fetch contacts the Wiki.
const fs = require('node:fs');
const { wikiFetch } = require('./lib/wiki-fetch');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { parseMapConfig, calibrate, floorMappings, extentHeight } = require('./fetch-wiki-markers');
const { regions, calibrateRegion, projectWikiPoint } = require('./calibrate-wiki-markers');
const { guideMarkers } = require('./build-task-spawn-images');
const { validPoint } = require('../src/wiki-guide-schema');
const data = path.join(__dirname, '..', 'data');
const origin = 'https://www.eftarkov.com';
const { wikiBossKey } = require('../renderer/common/display-names');
const validId = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
const unique = values => [...new Set(values)];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clean = s => typeof s === 'string' ? s.trim().replace(/\r\n?/g, '\n') : '';

function imagesOf(marker) {
  // Accept the two forms present in the map API. No credentials, redirects via
  // other origins, path traversal, query strings, or executable file formats.
  const urls = Array.isArray(marker.image_urls) ? [...marker.image_urls] : [];
  urls.push(marker.image_url);
  return unique(urls.flatMap(u => {
    if (typeof u !== 'string') return [];
    const file = u.startsWith(origin) ? u.slice(origin.length) : u;
    return /^\/uploads\/infoImg\/[a-z0-9_-]+\.(webp|jpe?g|png)$/i.test(file) ? [origin + file] : [];
  }));
}

function kindOf(marker, taskIds) {
  const category = String(marker.category_path);
  const [group, type] = category.split(' - ');
  if (group === '出生点' && type === '狙击手Scav') return 'sniperScav';
  if (group === '出生点' && type === '邪教徒') return 'cultist';
  if (group === '撤离点') return 'extract';
  if (group === '钥匙刷新点' || category.endsWith('钥匙刷点')) return 'key';
  if (group === '限定玩偶刷点' || type === '塔科夫玩偶') return 'doll';
  if (group === '任务相关' || marker.task_id) return 'task';
  if (group === '剧情相关' || taskIds.length) return 'other';
  // Do not import advertising, plain map text or the generic spawn layer.
  if (!['出生点', '可互动', '物品刷新点', '通行证文件', 'BTR'].includes(group) && !/^[一二三四五]号密室解密$/.test(group)) return;
  if (clean(marker.description) || imagesOf(marker).length || validId(marker.key_item_id)) return 'other';
}

function makeItemResolver(items) {
  const byId = new Map(items.map(i => [i.id, i.name]));
  const byName = Object.groupBy(items, i => i.name);
  return marker => {
    const ids = marker.item_ids_json ? JSON.parse(marker.item_ids_json) : [];
    if (!Array.isArray(ids)) throw new Error('Bad Wiki item list: ' + marker.id);
    const all = unique([...ids, marker.item_id, marker.key_item_id].filter(Boolean));
    const [group, name] = marker.category_path.split(' - ');
    if (!all.length && ['钥匙刷新点', '通行证文件'].includes(group)) {
      const matches = [...(byName[name] || []), ...(byName['RSP-30 ' + name] || [])];
      if (matches.length === 1) all.push(matches[0].id);
    }
    return all.map(id => {
      // The port armoury key exists on the Wiki before the economy dump.
      const label = byId.get(id) || (all.length === 1 && id === marker.key_item_id &&
        (group === '钥匙刷新点' ? name : clean(marker.title)));
      if (!validId(id) || !label) throw new Error('Unresolved Wiki item: ' + marker.id);
      return { id, name: label };
    });
  };
}

function buildIndexes() {
  const tasks = new Map(), shots = new Map();
  for (const guide of Object.values(require('../data/task-guides.json').guides)) {
    for (const { mapId, markerId } of guideMarkers(guide.guideHtml)) {
      const key = `${mapId}:${markerId}`;
      if (!tasks.has(key)) tasks.set(key, new Set());
      tasks.get(key).add(guide.id);
    }
  }
  for (const [key, shot] of Object.entries(require('../data/task-spawn-images.json').points)) {
    const [mapId, taskId, , x, y, z] = JSON.parse(key);
    const id = `${mapId}:${shot.markerId}`;
    // The original match was reciprocal and unique. Refuse ambiguous later edits.
    shots.set(id, shots.has(id) ? null : { taskId, x, y, z, images: shot.images });
  }
  return { tasks, shots, itemsOf: makeItemResolver(require('../data/economy-dump.json').items) };
}

// The old overlay only needed floors containing dolls and keys. Additional
// floors follow the named layers and height intervals in maps-dump. Heights
// represent the layer, never a claim about a player's exact altitude.
const extraFloors = {
  'streets-of-tarkov': { '-1': ['Underground_Level', -3], 3: ['Third_Floor', 10.58], 4: ['Fourth_Floor', 12.76], 5: ['Fifth_Floor', 14.6] },
  'the-lab': { '-1': ['Technical', -2.81], 2: ['Second Level', 5.16] },
  reserve: { '-1': ['Bunkers', -11.1], 1: ['Ground_Level', -5.6], 2: ['Second_Floor', -2.36], 4: ['Fourth_Floor', 3.44] },
  shoreline: { '-1': ['Underground_Level', -5.96] },
  // 1..9 correspond to tile decks 06..14. Below Storage/Security the two
  // Peaceful Atom world spots (11.29 and 8.64) register Wiki -3 and -4.
  icebreaker: {
    '-4': ['Engine Room (upper)', 8.64], '-3': ['Fuel Pumps (lower)', 11.29],
    '-2': ['Fuel Pumps', 13.4], '-1': ['Storage/Security', 16.76], 2: ['Helipad', 20.835],
    5: ['Accommodation (mid)', 30.24], 6: ['Accommodation (upper)', 32.9], 7: ["Officers' Deck", 35.64],
  },
};

function floorOf(detail, key) {
  const extra = extraFloors[detail.key]?.[key];
  const floor = extra ? { layer: extra[0], y: extra[1], extentY: true } : floorMappings[detail.id]?.[key];
  if (!floor || !['__base__', detail.svgLayer, ...(detail.layers || []).map(l => l.svgLayer || l.name)].includes(floor.layer)) return;
  return floor;
}

function prepareProjection(detail, config) {
  if (detail.id !== config.mapId || !floorMappings[detail.id]) throw new Error('Unregistered map: ' + config.mapId);
  const sizes = new Set(config.floors.map(f => `${f.width}x${f.height}`));
  if (sizes.size !== 1) throw new Error('Inconsistent Wiki floors: ' + detail.key);
  for (const region of regions.filter(r => r.mapId === detail.id)) {
    const svg = fs.readFileSync(path.join(data, 'maps', region.baseSvg));
    if (!sizes.has(region.sourceSize.join('x')) || crypto.createHash('sha256').update(svg).digest('hex') !== region.baseSha256) {
      throw new Error('Regional calibration changed: ' + region.id);
    }
    calibrateRegion(detail, region);
  }
  const { transform, validation } = calibrate(detail, config);
  const refs = validation.filter(p => Number.isFinite(p.y));
  // Reuse registered dorm and terrain heights only for unchanged source points.
  const old = require('../data/custom_markers.json').maps[detail.id]?.lootLoose || [];
  const prior = new Map(old.map(p => [p.id, p]));
  const local = (floor, p) => {
    const same = refs.filter(r => r.sourceFloor === floor);
    return (same.length ? same : refs).reduce((a, b) => distance(a, p) < distance(b, p) ? a : b).y;
  };
  function height(marker, layer, point) {
    const key = String(marker.floor_key);
    const previous = prior.get('wiki:' + marker.id);
    if (previous?.wikiSourceFloor === key && previous.wikiFloorLayer === layer.layer &&
        distance(previous.position, point) < 0.001 && Math.abs(previous.position.y) < 100) return previous.position.y;
    if (layer.localY) return local(key, point);
    const y = extentHeight(detail, layer, point.x, point.z);
    if (Math.abs(y) < 100) return y;
    // Open-ended floor ranges use ±1000/10000 as sentinels. Their midpoint
    // would put Customs on a 503 m roof or Reserve 5 km underground.
    const target = detail.layers.find(l => (l.svgLayer || l.name) === layer.layer);
    const inside = ([[a, b], [c, d]], p) => p.x >= Math.min(a, c) && p.x <= Math.max(a, c) &&
      p.z >= Math.min(b, d) && p.z <= Math.max(b, d);
    const extent = target.extents.find(e => !e.bounds?.length || e.bounds.some(b => inside(b, point)));
    const [low, high] = extent.height;
    const anchors = [...detail.locks, ...detail.extracts, ...detail.spawns, ...detail.lootContainers]
      .map(o => o.position).filter(p => p.y >= low && p.y <= high && (!extent.bounds?.length || extent.bounds.some(b => inside(b, p))));
    if (!anchors.length) throw new Error('No measured layer height: ' + marker.id);
    return anchors.reduce((a, b) => distance(a, point) < distance(b, point) ? a : b).y;
  }
  return { transform, validation, height };
}

function referencePoint(detail, marker, kind, projected, images, indexes) {
  if (marker.marker_type !== 'point') return;
  if (kind === 'task') {
    const shot = indexes.shots.get(`${detail.id}:${marker.id}`);
    if (shot && shot.taskId === marker.task_id && distance(projected, shot) <= 3 &&
        shot.images.some(file => images.some(url => url.endsWith('/' + file)))) return shot;
  }
  if (kind === 'extract') {
    // Exits have a trigger volume. The Wiki label can be offset from its centre.
    // Never match on proximity alone or accept a namesake on another map.
    const candidates = marker.category_path === '撤离点 - 转移点' ? detail.transits : detail.extracts;
    const matches = candidates.filter(e => (e.name || e.description) === marker.title && distance(projected, e.position) <= 12);
    if (matches.length === 1) return matches[0].position;
  }
}

function inWorld(detail, point) {
  const [[x1, z1], [x2, z2]] = detail.bounds;
  if (point.x >= Math.min(x1, x2) && point.x <= Math.max(x1, x2) &&
      point.z >= Math.min(z1, z2) && point.z <= Math.max(z1, z2)) return true;
  // bounds describes the drawing. Some genuine transits and the Icebreaker
  // helipad are beyond its edge. Require an independent nearby world record.
  return [...detail.spawns, ...detail.extracts, ...detail.transits].some(p => distance(p.position, point) <= 10);
}

const isExit = m => /^撤离点 - /.test(m.category_path) && /^(PMC|SCAV)$/.test(m.category);
const exitKey = m => JSON.stringify([m.category, m.floor_key, +m.x, +m.y]);

// 普通页的 3 表示仅 PvP/PvE。赛季替代点有独立 ID，必须同阵营、同层、同坐标且名称吻合。
// 赛季新点保留单独的坐标和 ID，不能拿最近的常规出口替代。
function seasonMarkers(config, season) {
  if (!season) return config.markers;
  assert.equal(season.mapId, config.mapId, '赛季地图不匹配');
  const normal = config.markers.filter(isExit);
  const seasonal = season.markers.filter(isExit);
  const shared = rows => rows.filter(m => Number(m.mode_mask) === 7).map(m => [m.id, exitKey(m), m.title]).sort();
  assert.ok(normal.length && seasonal.length, '撤离点页面不完整');
  assert.deepEqual(shared(normal), shared(seasonal), '两种模式的通用撤离点不一致，请核对缓存');
  const replacements = new Map(), additions = [];
  for (const m of seasonal) {
    if (+m.mode_mask === 7) continue;
    assert.equal(+m.mode_mask, 4, '赛季撤离点模式错误');
    assert.ok(validId(m.id) && m.map_id === config.mapId, '赛季撤离点来源错误');
    const match = clean(m.title).match(/^(.+?)[（(]([^（）()]+)[）)]$/);
    const name = match ? match[1].trim() : clean(m.title);
    const rule = match?.[2].trim();
    // 街区的赛季载具名省略了「出租车」，仍须同层、同阵营和坐标完全一致。
    const baseName = name.replace(/^UN /, '').replace(/^Primorsky 大道载具/, 'Primorsky大道出租车载具');
    const base = normal.filter(n => n.category === m.category && +n.mode_mask === 3 &&
      (n.title === name || n.title === baseName));
    const variant = { season: rule, seasonId: m.id, seasonName: name };
    if (!base.length) {
      additions.push({ ...m, title: name, season: rule });
      continue;
    }
    const candidates = base.filter(n => exitKey(n) === exitKey(m));
    assert.equal(candidates.length, 1, '请核对赛季撤离点位置 ' + m.title);
    const n = candidates[0];
    assert.ok(!replacements.has(n.id), '重复的赛季撤离点 ' + m.title);
    replacements.set(n.id, { ...n, ...variant, mode_mask: 7 });
  }
  return [...config.markers.map(m => replacements.get(m.id) || m), ...additions];
}

function mergeExits(rows) {
  const exits = new Map(), result = [];
  for (const { guide, marker } of rows) {
    if (guide.kind !== 'extract') { result.push(guide); continue; }
    const key = JSON.stringify([guide.name, marker.floor_key, +marker.x, +marker.y]);
    if (!exits.has(key)) exits.set(key, []);
    exits.get(key).push({ guide, side: marker.category, marker });
  }
  for (const group of exits.values()) {
    // 赛季条件改变了 Wiki 标题排序。按阵营合并，避免共享出口因附注不同拆成两个点。
    group.sort((a, b) => a.guide.id.localeCompare(b.guide.id));
    const guide = group[0].guide;
    const sides = unique(group.map(g => g.side).filter(s => s === 'PMC' || s === 'SCAV'));
    if (sides.length) guide.faction = sides.length === 2 ? 'shared' : sides[0].toLowerCase();
    for (const { side, marker } of group) {
      if (!isExit(marker)) continue;
      const key = side.toLowerCase();
      if (group.length > 1 && marker.id !== guide.id) (guide.sideIds ??= {})[key] = marker.id;
      if (marker.sideName) (guide.sideNames ??= {})[key] = marker.sideName;
      if (marker.season) (guide.season ??= {})[key] = marker.season;
      if (marker.seasonId) (guide.seasonIds ??= {})[key] = marker.seasonId;
      if (marker.seasonName && marker.seasonName !== guide.name) (guide.seasonNames ??= {})[key] = marker.seasonName;
      if (marker.mode_mask != null && +marker.mode_mask !== 7) (guide.modeMasks ??= {})[key] = +marker.mode_mask;
    }
    if (group.length > 1) {
      if (new Set(group.map(g => g.guide.description)).size > 1) {
        guide.description = group.filter(g => g.guide.description).map(g => `${g.side}：${g.guide.description}`).join('\n');
      }
      for (const key of ['taskIds', 'images']) {
        const values = unique(group.flatMap(g => g.guide[key] || []));
        if (values.length) guide[key] = values;
      }
      const items = new Map(group.flatMap(g => g.guide.items || []).map(i => [i.id, i]));
      if (items.size) guide.items = [...items.values()];
    }
    result.push(guide);
  }
  return result;
}

function exportMap(detail, config, indexes, { exitsOnly = false, season } = {}) {
  const { transform, validation, height } = prepareProjection(detail, config);
  const stats = { map: detail.key, anchors: validation.length, maxError: Math.max(...validation.map(a => a.error)),
    regional: 0, shots: 0, exits: 0, areas: 0, skipped: [] };
  const floors = new Map(config.floors.map(f => [String(f.key), f]));
  const rows = [], seen = new Set();
  const markers = seasonMarkers(config, season);
  for (let marker of markers) {
    if (!['point', 'area'].includes(marker.marker_type)) continue;
    const taskIds = unique([marker.task_id, ...(indexes.tasks.get(`${detail.id}:${marker.id}`) || [])].filter(Boolean));
    const kind = kindOf(marker, taskIds);
    if (!kind || (exitsOnly && kind !== 'extract')) continue;
    // 标题用于匹配游戏里的触发区。只拆掉赛季附注，保留信号弹、合作、地堡编号等名称部分。
    if (kind === 'extract' && /^(PMC|SCAV)$/.test(marker.category)) {
      const match = clean(marker.title).match(/^(.+?)[（(]赛季[：:]\s*(.+)[）)]$/);
      if (match) marker = { ...marker, title: match[1].trim(), season: match[2].trim() };
      // 仅对已核实的共用触发区归并异名。森林的 RUAF 大门和路障虽然图标重叠，仍是两处。
      const scavName = { customs: '十字路口', interchange: 'Emercom 检查点' }[detail.key];
      if (scavName && marker.category === 'SCAV' && marker.title === scavName &&
          markers.some(m => m.category === 'PMC' && m.title === 'UN 检查站' &&
            exitKey(m) === exitKey({ ...marker, category: 'PMC' }))) {
        marker = { ...marker, title: 'UN 检查站', sideName: marker.title };
      }
      if (detail.key === 'interchange' && marker.title === '走私者隧道（暂不可用）') {
        marker = { ...marker, title: '走私者隧道' };
      }
    }
    if (!validId(marker.id) || seen.has(marker.id) || marker.map_id !== detail.id || !taskIds.every(validId)) {
      throw new Error('Invalid or duplicate Wiki marker: ' + marker.id);
    }
    seen.add(marker.id);
    const key = String(marker.floor_key), layer = floorOf(detail, key), source = floors.get(key);
    const px = Number(marker.x), py = Number(marker.y);
    if (!layer || !source || !String(marker.x ?? '').trim() || !String(marker.y ?? '').trim() ||
        !(px >= 0 && px <= source.width && py >= 0 && py <= source.height)) {
      stats.skipped.push({ id: marker.id, reason: 'floor or source coordinates' });
      continue;
    }
    const projected = projectWikiPoint(detail, transform, key, px, py);
    if (!inWorld(detail, projected)) {
      stats.skipped.push({ id: marker.id, reason: 'outside verified map' });
      continue;
    }
    const images = imagesOf(marker), items = indexes.itemsOf(marker);
    const reference = referencePoint(detail, marker, kind, projected, images, indexes);
    if (reference) stats[kind === 'task' ? 'shots' : 'exits']++;
    else if (projected.region) stats.regional++;
    const { x, z } = reference || projected;
    const y = reference?.y ?? height(marker, layer, projected);
    const position = { x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3) };
    let description = clean(marker.description);
    let areaPoints;
    if (marker.marker_type === 'area' && detail.key === 'customs' &&
        /^出生点 - (Knight|Reshala|邪教徒)$/.test(marker.category_path)) {
      // 边界整体沿用海关底图变换，避免跨宿舍局部校准区时折断边线。
      areaPoints = marker.area_points?.map(p => {
        if (!(p.x >= 0 && p.x <= source.width && p.y >= 0 && p.y <= source.height)) throw new Error('Invalid area: ' + marker.id);
        const pos = transform(+p.x, +p.y);
        if (!inWorld(detail, pos)) throw new Error('Outside map: ' + marker.id);
        return { x: +pos.x.toFixed(3), z: +pos.z.toFixed(3) };
      });
      if (!(areaPoints?.length >= 3)) throw new Error('Missing area: ' + marker.id);
      stats.areas++;
    } else if (marker.marker_type === 'area') {
      description = [description, 'Wiki 标记为区域，图钉仅表示该区域的大致位置。'].filter(Boolean).join('\n');
      stats.areas++;
    }
    const guide = { id: marker.id, kind, name: clean(marker.title), position, wikiFloorLayer: layer.layer,
      ...(areaPoints && { areaPoints }), ...(description && { description }), ...(images.length && { images }), ...(items.length && { items }),
      ...(taskIds.length && { taskIds }) };
    if (!validPoint(guide)) throw new Error('Invalid Wiki guide: ' + marker.id);
    rows.push({ guide, marker });
  }
  const guides = mergeExits(rows).sort((a, b) => a.id.localeCompare(b.id));
  stats.merged = rows.length - guides.length;
  return { guides, stats };
}

function exportBossRanges(detail, config) {
  const { transform, height } = prepareProjection(detail, config);
  const floors = new Map(config.floors.map(floor => [String(floor.key), floor]));
  const labelMarkers = config.markers.filter(marker => marker.category_path === '地图标注' && /[\p{L}]/u.test(clean(marker.title)));
  const eligible = config.markers.filter(marker => /^出生点 - /.test(marker.category_path));
  return eligible.flatMap(marker => {
    const category = marker.category_path.slice('出生点 - '.length);
    const key = category === 'BOSS' && detail.key === 'terminal' ? 'terminal-boss' : wikiBossKey(category);
    if (!key || !['area', 'point'].includes(marker.marker_type)) return [];
    const floor = String(marker.floor_key), layer = floorOf(detail, floor), source = floors.get(floor);
    if (!validId(marker.id) || marker.map_id !== detail.id || !layer || !source) throw new Error('Invalid boss marker: ' + marker.id);
    const project = (x, y) => {
      if (!(+x >= 0 && +x <= source.width && +y >= 0 && +y <= source.height)) throw new Error('Invalid boss coordinate: ' + marker.id);
      const point = transform(+x, +y);
      // Icebreaker bounds cover the base deck, while the register covers the entire
      // tile canvas including the offset Storage/Security stern below the base deck.
      if (detail.key !== 'icebreaker' && !inWorld(detail, point)) throw new Error('Boss coordinate outside ' + detail.key + ': ' + marker.id);
      return { x: +point.x.toFixed(3), z: +point.z.toFixed(3) };
    };
    const areaPoints = marker.marker_type === 'area' ? marker.area_points?.map(point => project(point.x, point.y)) : null;
    if (marker.marker_type === 'area' && !(areaPoints?.length >= 3)) throw new Error('Missing boss area: ' + marker.id);
    const centre = project(marker.x, marker.y);
    const position = { ...centre, y: +height(marker, layer, centre).toFixed(3) };
    const named = labelMarkers
      .filter(label => String(label.floor_key) === floor)
      .map(label => ({ title: clean(label.title), metres: distance(centre, transform(+label.x, +label.y)) }))
      .filter(label => label.metres <= 55)
      .sort((a, b) => a.metres - b.metres)[0];
    const bossKeys = key === 'terminal-boss' ? ['tagilla', 'reshala', 'sanitar', 'killa', 'glukhar'] : [key];
    const description = clean(marker.description);
    return [{ id: marker.id, kind: key === 'cultist-priest' ? 'cultist' : 'other',
      bossKey: key, bossKeys, name: clean(marker.title) || category, position,
      wikiFloorLayer: layer.layer, ...(validId(marker.boss_id) && { wikiId: marker.boss_id }),
      ...(areaPoints && { areaPoints }), ...(description && { description }),
      ...(named && { landmark: named.title }) }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

async function readSource(cache, id, refresh, mode = '') {
  const base = 'map-' + id + (mode ? '-' + mode : '');
  const html = path.join(cache, base + '.html');
  if (refresh) {
    const response = await wikiFetch(origin + '/map/' + id + (mode ? '?mode=' + mode : ''),
      { timeoutMs: 30000, ...(mode && { headers: { Cookie: 'tarkov_mode=' + mode } }) });
    if (!response.ok) throw new Error(`${id} HTTP ${response.status}`);
    const text = await response.text();
    const config = parseMapConfig(text);
    assert.equal(config.mapId, id);
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(html, text);
    return config;
  }
  if (fs.existsSync(html)) return parseMapConfig(fs.readFileSync(html, 'utf8'));
  return JSON.parse(fs.readFileSync(path.join(cache, base + '.json'), 'utf8').replace(/^\uFEFF/, ''));
}

async function main(args) {
  const write = args.includes('--write'), check = args.includes('--check');
  if (write && check) throw new Error('--check and --write are mutually exclusive');
  const cache = args.find(a => a.startsWith('--cache='))?.slice(8) || path.join(__dirname, '..', 'build', 'wiki-guides');
  const bosses = args.includes('--boss-ranges');
  const exitsOnly = args.includes('--exits');
  if (bosses && exitsOnly) throw new Error('--exits and --boss-ranges are mutually exclusive');
  const output = path.join(data, bosses ? 'wiki-boss-ranges.json' : 'wiki-guides.json');
  const current = exitsOnly && JSON.parse(fs.readFileSync(output, 'utf8')).maps;
  const details = require('../data/maps-dump.json').maps.map(m => m.detail);
  const maps = {}, indexes = buildIndexes(), reports = [];
  for (const id of Object.keys(floorMappings).sort()) {
    const detail = details.find(d => d.id === id);
    const config = await readSource(cache, id, args.includes('--fetch'));
    if (bosses) {
      maps[id] = exportBossRanges(detail, config);
      console.log(detail.key, maps[id].length, 'markers,', maps[id].filter(g => g.areaPoints).length, 'polygons');
      continue;
    }
    const separate = config.markers.some(m => isExit(m) && +m.mode_mask === 3);
    const season = separate ? await readSource(cache, id, args.includes('--fetch'), 'season') : null;
    const { guides, stats } = exportMap(detail, config, indexes, { exitsOnly, season });
    assert.ok(config.markers.some(isExit), '缺少撤离点 ' + detail.key);
    assert.ok(guides.length, `Empty Wiki map: ${detail.key}`);
    if (write && stats.skipped.length) throw new Error(`${detail.key}: inspect ${stats.skipped.length} unverified markers before writing`);
    maps[id] = exitsOnly
      ? [...current[id].filter(g => g.kind !== 'extract'), ...guides].sort((a, b) => a.id.localeCompare(b.id))
      : guides;
    reports.push(stats);
    console.log(detail.key, guides.length, JSON.stringify(stats.skipped));
  }
  const all = Object.values(maps).flat();
  const examples = all.filter(g => g.kind === 'extract' && g.name === 'Tartowers销售办公室');
  if (!bosses) assert.ok(examples.length === 1 && examples[0].images?.length >= 2 && examples[0].description && examples[0].items?.length,
    'Missing Tartowers guide, images or item');
  const totals = Object.fromEntries(['anchors', 'regional', 'shots', 'exits', 'areas', 'merged'].map(k => [k, reports.reduce((sum, s) => sum + s[k], 0)]));
  const kinds = Object.fromEntries(Object.entries(Object.groupBy(all, g => g.kind)).map(([k, v]) => [k, v.length]));
  if (!bosses) console.log(JSON.stringify({ maps: reports.length, count: all.length, kinds, maxError: Math.max(...reports.map(s => s.maxError)), ...totals }));
  const snapshot = JSON.stringify({ maps }, null, 1) + '\n';
  if (check) assert.ok(fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n') === snapshot, 'Wiki snapshot mismatch');
  if (write) {
    const temp = `${output}.${process.pid}.tmp`;
    fs.writeFileSync(temp, snapshot, { flag: 'wx' });
    fs.renameSync(temp, output);
  }
}

module.exports = { exportMap, exportBossRanges, imagesOf, makeItemResolver, buildIndexes, floorOf };
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
