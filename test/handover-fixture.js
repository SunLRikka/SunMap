'use strict';

const { crc32, deflateSync } = require('node:zlib');
const { loadStashItemIcon } = require('../src/stash-shot-icons');

// 只拼结构色块和仓库已有图标特征，验收/提交都不带玩家截图。
function fixture(scale = 1) {
  const width = Math.round(2560 * scale), height = Math.round(1440 * scale);
  const pixels = Buffer.alloc(width * height * 4);
  function rect(x, y, w, h, b, g, r) {
    for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
      pixels.writeUInt32LE((b | g << 8 | r << 16 | 255 << 24) >>> 0, 4 * (row * width + col));
    }
  }
  const v = n => Math.round(n * scale);
  rect(v(1695), v(376), v(33), v(20), 13, 13, 72);
  const item = require('../data/economy-dump.json').items.find(i => i.short === '马宝路');
  const icon = loadStashItemIcon(item);
  for (let col = 0; col < 2; col++) {
    const x = v(851 + 84 * col), y = v(458), cell = v(84);
    for (let i = 0; i < cell; i++) for (let j = 0; j < cell; j++) {
      const p = (Math.floor(i * icon.height / cell) * icon.width + Math.floor(j * icon.width / cell)) * 4;
      rect(x + j, y + i, 1, 1, ...icon.pixels.subarray(p, p + 3));
    }
    for (const d of [0, cell]) {
      rect(x + d, y, 1, cell, 84, 81, 73);
      rect(x, y + d, cell, 1, 84, 81, 73);
    }
    for (const d of [0, v(17)]) {
      rect(x + v(2) + d, y + 1, 1, v(17), 151, 151, 151);
      rect(x + v(2), y + 1 + d, v(17), 1, 151, 151, 151);
    }
  }
  return { width, height, pixels };
}

function png({ width, height, pixels }) {
  function chunk(type, data) {
    const result = Buffer.alloc(12 + data.length);
    result.writeUInt32BE(data.length);
    result.write(type, 4);
    data.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  }
  const header = Buffer.from([0,0,0,0,0,0,0,0,8,2,0,0,0]);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  const rgb = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0, p = 0, dst = 0; y < height; y++) {
    dst++;
    for (let x = 0; x < width; x++, p += 4) {
      rgb[dst++] = pixels[p + 2];
      rgb[dst++] = pixels[p + 1];
      rgb[dst++] = pixels[p];
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(rgb)), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { fixture, png };
