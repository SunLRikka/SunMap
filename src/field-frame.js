'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { observation } = require('./field-events');

// 只接受回顾记录中已有的帧。不给渲染层文件路径，也不允许它传入路径。
function createFrameReader() {
  let cache;
  async function index(directory) {
    const minutes = new Map();
    for (const entry of await fs.readdir(directory, { withFileTypes:true })) {
      if (!entry.isFile() || !/\.(png|jpe?g)$/i.test(entry.name)) continue;
      const match = /^(\d{4}-\d\d-\d\d)\[(\d\d)-(\d\d)\]/.exec(entry.name);
      if (!match) continue;
      const minute = Date.parse(match[1] + 'T' + match[2] + ':' + match[3]);
      if (!minutes.has(minute)) minutes.set(minute, []);
      minutes.get(minute).push(entry.name);
    }
    return minutes;
  }
  return async function readFrame(directory, point, consume) {
    if (!directory || !Number.isFinite(point?.at)) return null;
    if (!cache || cache.directory !== directory || Date.now() > cache.until) {
      cache = { directory, until: Date.now() + 60000, names: index(directory) };
    }
    const minutes = await cache.names;
    const at = Math.floor(point.at / 60000) * 60000;
    // 和 observation 一样允许落盘时间跨越分钟边界。切帧无需反复遍历整个截图目录。
    for (const name of [at,at-60000,at+60000].flatMap(m => minutes.get(m) || [])) {
      const match = observation(name, point.at);
      if (!match || ['x','y','z','yaw'].some(k => point[k] !== match[k])) continue;
      const file = path.join(directory,name);
      const info = await fs.lstat(file).catch(() => null);
      if (!info?.isFile() || info.mtimeMs !== point.at || info.size < 8 || info.size > 32 * 1024 * 1024) continue;
      const bytes = await fs.readFile(file);
      const signature = bytes.toString('hex',0,8);
      const mime = signature.startsWith('ffd8ff') ? 'jpeg' : signature === '89504e470d0a1a0a' ? 'png' : '';
      if (mime && consume) return consume(file);
      if (mime) return 'data:image/' + mime + ';base64,' + bytes.toString('base64');
    }
    return null;
  };
}

module.exports = { createFrameReader };
