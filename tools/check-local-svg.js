'use strict';

// 本地轮廓以世界坐标保存。只在矢量原图或投影口径有变化时要求复核，价格、点位、资源版本可独立更新。
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { localMaps, localPlans } = require('../renderer/common/local-svg.js');
const manifest = path.join(__dirname, 'local-svg-bases.json');

function signatures(maps, readSvg) {
  const out = {};
  for (const id of Object.keys(localMaps)) {
    const detail = maps.find(m => m.detail.id === id)?.detail;
    if (!detail?.svgPath || !detail.svgLayer) throw new Error('本地补绘找不到对应地图或楼层 ' + id);
    const file = path.basename(detail.svgPath);
    const svg = readSvg(file)?.toString('utf8').replace(/\r\n/g, '\n').trim();
    if (!svg || /\bdata-local-plan\s*=/.test(svg)) throw new Error(file + ' 缺失或已含本地补绘');
    // 抓取阶段还没加载节日覆盖层，仍要核对临时补绘使用的地面层。
    for (const layer of new Set([detail.svgLayer, ...localPlans(detail).keys()])) {
      if (!svg.includes('id="' + layer + '"') && !svg.includes('data-layer="' + layer + '"'))
        throw new Error(file + ' 缺少补绘楼层 ' + layer);
    }
    const { bounds, transform, coordinateRotation, svgLayer, layers } = detail;
    const projection = { bounds, transform, coordinateRotation, svgLayer,
      layers: layers.map(({ svgLayer, extents }) => ({ svgLayer, extents })) };
    const sha = value => crypto.createHash('sha256').update(value).digest('hex');
    out[id] = { file, svg: sha(svg), projection: sha(JSON.stringify(projection)) };
  }
  return out;
}

function checkLocalSvg(maps, readSvg, expected = JSON.parse(fs.readFileSync(manifest, 'utf8'))) {
  const actual = signatures(maps, readSvg);
  for (const [id, row] of Object.entries(actual)) {
    const changes = Object.keys(row).filter(k => row[k] !== expected[id]?.[k]);
    if (changes.length) throw new Error(row.file + ' 的 ' + changes.join('、') +
      ' 已变化，需复核本地补绘。请用独立 --out 和 --svgDir 暂存上游文件，合并步骤见 docs/map-assets.md');
  }
  return actual;
}

if (require.main === module) {
  const arg = (name, fallback) => process.argv.find(s => s.startsWith('--' + name + '='))?.slice(name.length + 3) || fallback;
  const file = arg('out', 'data/maps-dump.json');
  const dir = arg('svgDir', 'data/maps');
  const { maps } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const readSvg = name => fs.readFileSync(path.join(dir, name));
  if (process.argv.includes('--accept')) {
    fs.writeFileSync(manifest, JSON.stringify(signatures(maps, readSvg), null, 2) + '\n');
  }
  for (const row of Object.values(checkLocalSvg(maps, readSvg))) console.log('[local-svg] OK', row.file);
}

module.exports = { signatures, checkLocalSvg };
