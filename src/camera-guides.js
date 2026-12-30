'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { readRaidPng } = require('./raid-screenshot-job');

// 「收视灵药」Wiki 的四个图钉共用地面层，①②上下重叠。图层和任务卡都用已核实的区与照片。
const pins = new Map(), photos = new Map();
for (const [task, rows] of Object.entries(require('../data/task-briefs.json').zoneMarkers || {})) {
  for (const [key, binding] of Object.entries(rows)) {
    if (!binding.camera) continue;
    const [id, type, map, x, y, z] = key.split('|');
    if (type !== 'plantItem' || !binding.shots?.length) continue;
    pins.set(binding.markerId, { task, map, position:{ x:+x, y:+y, z:+z }, ...binding });
    photos.set('data/task-shots/' + binding.shots[0] + '.webp', id);
  }
}

// 独立 Wiki 图层没有任务目录的模式过滤。只标出已核实的击杀范围，保留共用图钉和其他模式。
const killArea = { task:'675c15fbf7da9792a4059871', map:'56f40101d2720b2a4d8b45d6', marker:'6aaef57342b006cd34b3e001' };
function alignCameraGuide(guide, map) {
  if (guide.kind !== 'task') return guide;
  if (map === killArea.map && guide.id === killArea.marker &&
      guide.taskIds?.length === 1 && guide.taskIds[0] === killArea.task) {
    return { ...guide, hiddenModes:['pve'] };
  }
  const pin = pins.get(guide.id);
  if (!pin || pin.map !== map || !guide.taskIds?.includes(pin.task)) return guide;
  return { ...guide, position:{...pin.position}, wikiFloorLayer:pin.layer,
    description:pin.camera + ' 号机位 · ' + pin.landmark,
    images:['app://data/task-shots/' + pin.shots[0] + '.webp'] };
}

// 只有已登记机位的特写允许本地替换。照片留在个人数据目录，原版攻略仍是缺图时的兜底。
async function localCameraPhoto(root, rel) {
  const id = photos.get(rel);
  if (!id || !/^[a-f0-9]{24}$/.test(id)) return null;
  try {
    const dir = path.join(root, 'quest-photos');
    if (!(await fs.promises.lstat(dir)).isDirectory()) return null;
    const file = path.join(dir, id + '.png');
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.nlink > 1) return null;
    const bytes = await readRaidPng(file, stat.birthtimeMs || stat.mtimeMs);
    return bytes?.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND' ? bytes : null;
  } catch { return null; }
}

module.exports = { alignCameraGuide, localCameraPhoto };
