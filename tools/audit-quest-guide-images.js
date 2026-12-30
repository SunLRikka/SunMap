'use strict';

// 只读本地文件。node tools/audit-quest-guide-images.js [--refresh-dir=目录] [--asar=文件] [--out=报告.json]
// 图片解码使用 python + Pillow，可用 --python=路径 指定。Wiki 地图图片只取文件名作线索，绝不下载。
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const vm = require('node:vm');
const { applyQuestsOverlay } = require('../src/quests-data');
const { resolveRefreshFile } = require('../src/refresh-data');

const data = path.resolve(__dirname, '../data');
const read = file => JSON.parse(fs.readFileSync(path.join(data, file), 'utf8'));
const unique = values => [...new Set(values)].sort();
const prefix = 'app://data/task-shots/';
const shotFile = url => /^app:\/\/data\/task-shots\/[\w-]+\.webp$/.test(url) ? url.slice(prefix.length) : null;
const guideFiles = guide => [...(guide?.guideHtml || '').matchAll(/data-shot="([^"]+)"/g)].map(m => m[1] + '.webp');

function decodeShots(dir, python = 'python') {
  // Image.verify() 不能保证像素可读。强制解码每张图，包括未被当前任务引用的历史图。
  const program = [
    'from pathlib import Path', 'from PIL import Image', 'import json,sys',
    'broken={}',
    'for path in Path(sys.argv[1]).glob("*.webp"):',
    '  try:',
    '    with Image.open(path) as image:',
    '      image.load()',
    '      if image.format != "WEBP": raise ValueError(image.format)',
    '  except Exception as e: broken[path.name]=type(e).__name__',
    'print(json.dumps(broken))',
  ].join('\n');
  const result = spawnSync(python, ['-c', program, dir], { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) throw result.error || new Error(result.stderr);
  return JSON.parse(result.stdout);
}

function comparePackage(archive, files) {
  const asar = require('@electron/asar');
  const version = JSON.parse(asar.extractFile(archive, 'package.json')).version;
  const installed = new Set(asar.listPackage(archive).map(name => name.replace(/\\/g, '/'))
    .filter(name => /^\/data\/task-shots\/[^/]+\.webp$/.test(name)).map(name => path.posix.basename(name)));
  const missing = [], changed = [];
  for (const name of files) {
    if (!installed.has(name)) { missing.push(name); continue; }
    const rel = path.join('data', 'task-shots', name);
    if (!asar.extractFile(archive, rel).equals(fs.readFileSync(path.resolve(__dirname, '..', rel)))) changed.push(name);
  }
  const metadataChanged = ['task-guides.json', 'task-briefs.json', 'task-spawn-images.json',
    'wiki-guides.json', 'quests-dump.json'].filter(name =>
    !asar.extractFile(archive, path.join('data', name)).equals(fs.readFileSync(path.join(data, name))));
  return { version, files: installed.size, missing, changed, extra: [...installed].filter(f => !files.has(f)), metadataChanged };
}

function inventory(options) {
  const dir = path.join(data, 'task-shots');
  const files = new Set(fs.readdirSync(dir).filter(f => f.endsWith('.webp')));
  const broken = decodeShots(dir, options.python);
  const manifest = read('task-shots/manifest.json');
  const recorded = new Set(Object.values(manifest.files).map(v => v.file));
  const sources = {
    guide: Object.values(read('task-guides.json').guides).flatMap(guideFiles),
    brief: Object.values(read('task-briefs.json').tasks).flatMap(t => Object.values(t.points || {}).map(p => p.shot + '.webp')),
    spawn: Object.values(read('task-spawn-images.json').points).flatMap(p => p.images),
  };
  const markers = [];
  for (const [map, entries] of Object.entries(read('wiki-guides.json').maps)) {
    for (const g of entries) if (g.kind === 'task' && g.images?.length) {
      markers.push({ map, id: g.id, tasks: g.taskIds || [], files: g.images.map(url => path.posix.basename(url)) });
    }
  }
  sources.wikiMarker = markers.flatMap(m => m.files);
  const references = {};
  for (const [key, refs] of Object.entries(sources)) {
    const names = unique(refs);
    references[key] = { unique: names.length, missing: names.filter(name => !files.has(name)),
      broken: names.filter(name => broken[name]) };
  }
  const unmatchedMarkers = markers.filter(m => !m.files.some(f => files.has(f) && !broken[f]));
  const report = { files: files.size, broken, references, unmatchedMarkers,
    manifest: { declared: manifest.count, entries: recorded.size, missing: [...recorded].filter(f => !files.has(f)),
      unlisted: [...files].filter(f => !recorded.has(f)) },
    package: options.asar && comparePackage(options.asar, files) };
  return { report, files, broken, markers };
}

// 复用渲染层的取点、分页及过滤逻辑，避免将「只在下一站显示」误报成「没匹配到图」。
async function replay(dump) {
  const modules = ['customs-camera-route', 'nearby-spawn', 'quest-filter', 'fieldfix-contract', 'quest-members', 'route-planner-contract',
    'radar-navigation', 'atlas-offset', 'phase6-map-ui', 'quest-guide-points', 'quest-briefs', 'task-wiki-data'];
  const helpers = Object.assign({}, ...await Promise.all(modules.map(name => import('../renderer/common/' + name + '.js'))));
  const maps = read('maps-dump.json').maps.map(m => m.detail);
  const guides = read('task-guides.json').guides;
  applyQuestsOverlay(dump, data);
  helpers.normalizeQuestMaps(helpers.applyTaskWikiData(dump, read('task-spawn-images.json')), maps);
  helpers.orderGuideSpots(dump.tasks, guides);
  const tasks = new Map(dump.tasks.map(t => [t.id, t]));
  const guideOf = id => guides[id] || helpers.taskBriefGuide(tasks.get(id));
  const member = { id: 'self', options: { checked: new Set(tasks.keys()), hiddenObjectives: new Set() } };
  const runtime = { ...helpers, guideOf, state: { cfg: { miniSpawnGuide: true } }, view: { player: {x:0,z:0} },
    currentMapId: () => runtime.state.detail.id, quest: { dump, ui: { showKill: true, showOptional: true }, pickRoute: m => m },
    questMembers: () => [member], questLine: { done: new Set() }, selectedQuestTarget: null,
    api: { setMiniGuide() {} }, routeActive: false, radarGuide: { update: ({points}) => { runtime.automatic = points; } },
    publishRadarGuide() {}, nearbyTimer: null };
  const src = fs.readFileSync(require.resolve('../renderer/map.js'), 'utf8');
  function part(start, end) {
    const from = src.indexOf(start), to = src.indexOf(end, from);
    if (from < 0 || to < 0) throw new Error('找不到雷达回放入口 ' + start);
    return src.slice(from, to);
  }
  vm.runInNewContext(part('const spawnGuideCache =', 'function markerDestination(') +
    part('function remainingRouteTaskPoints(', 'function toggleTaskRoute(') +
    part('function routePoint(', 'function startTaskRoute(') +
    part('function renderTaskRoute(', 'function refreshRouteOptions()'), runtime);
  // 独立从原始目标列出应有的站点。「城市的解药」第 2、5 处重合但标记和照片不同。
  const expected = new Map();
  for (const task of tasks.values()) for (const [index, objective] of task.objectives.entries()) {
    for (const kind of ['zones', 'spots']) {
      const points = objective[kind] || [];
      const ordinals = new Map();
      for (const point of points) {
        const ordinal = (ordinals.get(point.map) || 0) + 1;
        ordinals.set(point.map, ordinal);
        const base = helpers.taskSpawnKey(point.map, task.id, objective.id || index, point);
        const distinct = kind === 'spots' && point.markerId && points.some(other => other.map === point.map &&
          other.markerId && other.markerId !== point.markerId && other.x === point.x && other.y === point.y && other.z === point.z);
        const key = distinct ? base + ':' + point.markerId : base;
        if (!expected.has(key)) expected.set(key, { task, objective, point, ordinal, count: 0 });
        expected.get(key).count++;
      }
    }
  }
  const rows = [];
  for (const detail of maps) {
    runtime.state.detail = detail;
    runtime.renderTaskRoute();
    const auto = new Set(runtime.automatic.map(p => p.spawnKey));
    for (const stop of runtime.remainingRouteTaskPoints(detail.id)) {
      const entry = expected.get(stop.spawnKey);
      if (!entry) throw new Error('路线包含未知点位 ' + stop.spawnKey);
      const { task, objective, point, ordinal } = entry;
      const radar = helpers.createRadarGuide();
      radar.update({ position: stop, detail, points: [stop], next: stop });
      const frames = [];
      for (let i = 0; i < Math.max(1, stop.images.length); i++) {
        const frame = radar.preview(1);
        if (!frame || frame.spawnKey !== stop.spawnKey || frame.index !== i + 1 ||
            frame.count !== Math.max(1, stop.images.length) || frame.src !== (stop.images[i] ?? null)) {
          throw new Error('雷达分页与点位不一致 ' + stop.spawnKey);
        }
        if (frame.src) frames.push(frame.src);
        radar.cycle(1);
      }
      rows.push({ key: stop.spawnKey, task: task.id, name: task.name, objective: objective.id, text: objective.text,
        type: objective.type, kind: stop.isSpawn ? 'spot' : 'zone', map: detail.id, mapName: detail.name,
        ordinal, marker: point.markerId || point.zoneGuideMarker || point.plantGuideMarker, automatic: auto.has(stop.spawnKey),
        images: frames });
    }
  }
  const routed = new Set(rows.map(r => r.key));
  if (routed.size !== rows.length) throw new Error('路线重复输出相同点位');
  const duplicates = [...expected].filter(([, e]) => e.count > 1).map(([key, e]) => ({ key, count: e.count }));
  const unrouted = [...expected.keys()].filter(key => !routed.has(key));
  return { rows, guideOf, tasks: tasks.size, fetchedAt: dump.fetchedAt, duplicates, unrouted };
}

function classify({ rows, guideOf, tasks, fetchedAt, duplicates = [], unrouted = [] }, { files, broken, markers }) {
  const byFile = new Map(), picturedTasks = new Set(), rejected = new Set(), missing = new Set();
  for (const row of rows) {
    row.files = [];
    row.invalid = [];
    for (const url of row.images) {
      const name = shotFile(url);
      if (!name) rejected.add(url);
      else if (!files.has(name)) missing.add(name);
      if (!name || !files.has(name) || broken[name]) { row.invalid.push(url); continue; }
      row.files.push(name);
      picturedTasks.add(row.task);
      if (!byFile.has(name)) byFile.set(name, new Set());
      byFile.get(name).add(row.key);
    }
    delete row.images;
  }
  const groups = {};
  for (const row of rows) {
    row.shared = row.files.some(f => byFile.get(f).size > 1);
    if (row.invalid.length) row.status = 'bad';
    else if (row.files.length) row.status = row.automatic ? 'automatic' : 'nextOnly';
    else {
      const related = markers.filter(m => m.map === row.map && m.tasks.includes(row.task));
      row.sameMapCandidates = unique(related.flatMap(m => m.files).filter(f => files.has(f) && !broken[f]));
      const taskPics = guideFiles(guideOf(row.task)).filter(f => files.has(f) && !broken[f]);
      // 同任务、同图也可能是钥匙或另一个目标。只列线索，不自动拿来当此点的攻略。
      row.status = row.sameMapCandidates.length ? 'sameMapHint' :
        taskPics.length || picturedTasks.has(row.task) ? 'sameTaskHint' : 'noTaskImage';
    }
    const group = groups[row.kind + '/' + row.type] ||= {};
    group[row.status] = (group[row.status] || 0) + 1;
  }
  const shared = [...byFile].filter(([, keys]) => keys.size > 1).map(([file, keys]) => ({ file, keys: [...keys] }));
  const count = status => rows.filter(row => row.status === status).length;
  const mixed = rows.filter(r => !r.files.length && picturedTasks.has(r.task));
  const summary = { fetchedAt, tasks, locatedTasks: unique(rows.map(r => r.task)).length, points: rows.length,
    duplicates: duplicates.reduce((sum, entry) => sum + entry.count - 1, 0), unrouted: unrouted.length,
    automatic: count('automatic'), nextOnly: count('nextOnly'), bad: count('bad'), sameMapHint: count('sameMapHint'),
    sameTaskHint: count('sameTaskHint'), noTaskImage: count('noTaskImage'), images: byFile.size,
    sharedImages: shared.length, sharedPoints: rows.filter(row => row.shared).length,
    picturesOnOtherPointsOnly: mixed.length, mixedTasks: unique(mixed.map(r => r.task)).length };
  return { summary, groups, rejected: [...rejected], missing: [...missing], shared, duplicates, unrouted, rows };
}

function diff(before, after) {
  const a = new Map(before.rows.map(r => [r.key, r])), b = new Map(after.rows.map(r => [r.key, r]));
  return { removed: [...a.keys()].filter(k => !b.has(k)), added: [...b.keys()].filter(k => !a.has(k)),
    changed: [...a.keys()].filter(k => b.has(k) && (a.get(k).status !== b.get(k).status ||
      JSON.stringify(a.get(k).files) !== JSON.stringify(b.get(k).files))) };
}

async function audit(options = {}) {
  const assets = inventory(options);
  const bundled = classify(await replay(read('quests-dump.json')), assets);
  const result = { assets: assets.report, bundled };
  if (options.refreshDir) {
    const file = resolveRefreshFile(data, options.refreshDir, 'quests-dump.json');
    if (path.resolve(file) === path.join(data, 'quests-dump.json')) throw new Error('指定目录里没有刷新包 quests-dump.json');
    result.refreshed = classify(await replay(JSON.parse(fs.readFileSync(file, 'utf8'))), assets);
    result.diff = diff(bundled, result.refreshed);
  }
  return result;
}

if (require.main === module) {
  const arg = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3);
  audit({ refreshDir: arg('refresh-dir'), python: arg('python'), asar: arg('asar') }).then(result => {
    const out = arg('out');
    if (out) fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
    const { assets, bundled, refreshed, diff } = result;
    console.log(JSON.stringify({ assets: { files: assets.files, broken: assets.broken, references: assets.references,
      package: assets.package }, bundled: bundled.summary, refreshed: refreshed?.summary,
      differences: diff && Object.fromEntries(Object.entries(diff).map(([k, v]) => [k,v.length])) }, null, 2));
    if (Object.keys(assets.broken).length || bundled.summary.bad || refreshed?.summary.bad ||
        bundled.summary.unrouted || refreshed?.summary.unrouted ||
        ['guide','brief','spawn'].some(k => assets.references[k].missing.length)) process.exitCode = 1;
  }).catch(e => { console.error(e); process.exitCode = 1; });
}

module.exports = { audit, decodeShots, classify, diff, replay };
