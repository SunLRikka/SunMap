'use strict';

// node tools/audit-map-assets.js [--details]。只读本地快照和便携包输入，不连网、不删除。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const data = path.join(root, 'data');
const read = name => fs.readFileSync(path.join(data,name),'utf8');
const snapshot = file => require(path.join(data,file + '.json'));
const { load } = require('../src/maps-data');
const { tileBaseOf } = require('../src/tiles');
const { satelliteLayout } = require('../renderer/common/map-view');
const { passPoints, legacyPassPoints } = require('../renderer/common/pass-documents');

function taskImages(guides, spawn, briefs) {
  const shots = new Set(), covers = new Set(), archived = new Set();
  function walk(value) {
    if (typeof value === 'string') {
      for (const [,name] of value.matchAll(/data-shot="([\w.-]+)"/g)) shots.add(name + '.webp');
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) walk(item);
    }
  }
  for (const guide of Object.values(guides.guides)) {
    walk(guide);
    if (guide.illustration) covers.add(guide.illustration + '.webp');
    for (const name of guide.shots || []) archived.add(name + '.webp');
  }
  for (const record of Object.values(spawn.points)) for (const file of record.images || []) shots.add(file);
  for (const task of Object.values(briefs.tasks)) {
    for (const p of Object.values(task.points || {})) if (p.shot) shots.add(p.shot + '.webp');
  }
  return { shots, covers, archived };
}

function dependencies() {
  const db = load(path.join(data,'maps-dump.json'));
  const current = snapshot('season-2'), archive = snapshot('season-documents');
  const maps = new Set(), tiles = new Set(), legacy = new Set(), covered = new Set(), nearby = new Set();
  for (const detail of db.byId.values()) {
    if (detail.svgPath) maps.add(path.basename(detail.svgPath));
    for (const layer of detail.layers || []) if (layer.image) maps.add(layer.image);
    const layout = satelliteLayout(detail);
    // 用快照列出所有图层。只查本地 tileDirs 会漏掉被整层误删的资源。
    const dirs = new Set([detail.tilePath, ...(detail.layers || []).map(l=>l.tilePath)].filter(Boolean).map(tileBaseOf));
    if (layout) for (const dir of dirs) {
      for (let x=layout.x0; x<=layout.x1; x++) for (let y=layout.y0; y<=layout.y1; y++) {
        tiles.add(`${dir}/${layout.zoom}/${x}/${y}.png`);
      }
    }
    const images = new Map(), overlaps = [];
    const refs = legacyPassPoints(archive, detail, passPoints(current,detail), images, overlaps);
    for (const p of refs) if (p.image) legacy.add(path.basename(p.image));
    // 关闭本季同位置的标记后会显示旧点，即使它没有通过一米内互为最近邻的借图条件。
    for (const p of overlaps) if (p.image) covered.add(path.basename(p.image));
    for (const image of images.values()) nearby.add(path.basename(image));
  }
  // 实验室的抽象图还会通过嵌套 image 加载三份楼层底图。
  for (const file of maps) {
    if (!fs.existsSync(path.join(data,'maps',file))) continue;
    for (const [,name] of read('maps/'+file).matchAll(/app:\/\/data\/maps\/([\w.-]+\.svg)/g)) maps.add(name);
  }
  const stories = new Set(), icons = new Set();
  for (const line of [...snapshot('storylines').storylines, ...Object.values(snapshot('storylines-branches').variants).flat()]) {
    if (line.icon) icons.add(path.basename(line.icon));
    for (const step of line.steps) {
      for (const image of step.images || []) stories.add(path.basename(image));
      for (const [,image] of (step.guideHtml || '').matchAll(/storyline-images\/([\w.-]+\.webp)/g)) stories.add(image);
    }
  }
  const tasks = taskImages(snapshot('task-guides'),snapshot('task-spawn-images'),snapshot('task-briefs'));
  const season = new Set(Object.values(archive.maps).flatMap(m=>m.points.map(p=>path.basename(p.imageLocal))));
  const renderer = path.join(root,'renderer');
  const source = fs.readdirSync(renderer,{recursive:true}).filter(f=>/\.(js|css|html)$/.test(f))
    .map(f=>fs.readFileSync(path.join(renderer,f),'utf8')).join('\n');
  const manifest = new Set(Object.entries(snapshot('icons/manifest').files)
    .map(([name,meta])=>name + (meta.from?.endsWith('.webp') ? '.webp' : '.png')));
  const usedIcons = new Set(fs.readdirSync(path.join(data,'icons')).filter(f=>
    /\.(png|webp|svg)$/i.test(f) && (/^(container_|boss_|cos_|season_)/.test(f) || source.includes(f))));
  for (const f of manifest) if (source.includes(f)) usedIcons.add(f);
  for (const type of Object.values(current.types)) usedIcons.add('season_' + type.type + '.webp');
  return {
    maps, tiles, icons: usedIcons, 'task-shots':tasks.shots, 'season-images':new Set([...legacy,...covered,...nearby]),
    'storyline-images':stories, 'storyline-icons':icons,
    historical:{icons:manifest,'task-shots':new Set([...tasks.covers,...tasks.archived]),'season-images':season},
    legacy:legacy.size, covered:covered.size, nearby:nearby.size,
    nearbyCovered:[...nearby].filter(image=>covered.has(image)).length,
  };
}

function audit() {
  const { historical, legacy, covered, nearby, nearbyCovered, ...references } = dependencies();
  const result = {};
  for (const [dir,used] of Object.entries(references)) {
    const here = path.join(data,dir);
    const names = fs.readdirSync(here,{recursive:true}).filter(f=>/\.(png|webp|svg)$/i.test(f))
      .map(f=>f.replaceAll('\\','/')).sort();
    const bySize = Object.groupBy(names,f=>fs.statSync(path.join(here,f)).size);
    const duplicates = Object.values(bySize).filter(group=>group.length>1).flatMap(group=>
      Object.values(Object.groupBy(group,f=>createHash('sha256').update(fs.readFileSync(path.join(here,f))).digest('hex'))))
      .filter(group=>group.length>1);
    const files = new Set(names);
    const missing = [...used].filter(f=>!files.has(f)).sort();
    const inactive = names.filter(f=>!used.has(f));
    const reserved = inactive.filter(f=>historical[dir]?.has(f));
    const candidates = inactive.filter(f=>!historical[dir]?.has(f));
    const bytes = list => list.reduce((sum,f)=>sum + fs.statSync(path.join(here,f)).size,0);
    result[dir] = {
      files:names.length, matched:names.length-inactive.length, missing, reserved:reserved.length,
      reservedFiles:reserved,
      reservedBytes:bytes(reserved), candidates, candidateBytes:bytes(candidates),
      duplicateGroups:duplicates.length, copies:duplicates.flatMap(g=>g.slice(1)).length,
      duplicateBytes:bytes(duplicates.flatMap(g=>g.slice(1))),
    };
  }
  return { result, legacy, covered, nearby, nearbyCovered };
}

function table(report) {
  const out = ['| data 下的目录 | 图片数 | 运行时引用或动态保留 | 仅快照保留 | 未匹配 | 缺图 | 同内容副本 |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const [name,d] of Object.entries(report.result)) {
    out.push(`| \`${name}\` | ${d.files} | ${d.matched} | ${d.reserved} | ${d.candidates.length} | ${d.missing.length} | ${d.copies} |`);
  }
  return out.join('\n');
}

module.exports = { audit, dependencies, taskImages, table };
if (require.main === module) {
  const report = audit();
  console.log(process.argv.includes('--details') ? JSON.stringify(report, null, 2) : table(report));
}
