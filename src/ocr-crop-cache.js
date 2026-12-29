'use strict';

// 每批只缓存像素完全一致的文字。数量、对勾、置信度和绝对坐标依赖本张截图，不能复用。
function createTextReader(limit = 512) {
  const cache = new Map();
  return async (pixels, width, box, read) => {
    if (!pixels || !box || box.x < 0 || box.y < 0 || box.w <= 0 || box.h <= 0 ||
        box.x + box.w > width || (box.y + box.h) * width * 4 > pixels.length) return read(box);
    const hash = require('node:crypto').createHash('sha256').update(box.w + 'x' + box.h);
    for (let y = box.y; y < box.y + box.h; y++) {
      const start = (y * width + box.x) * 4;
      hash.update(pixels.subarray(start, start + box.w * 4));
    }
    const key = hash.digest('base64');
    if (cache.has(key)) return cache.get(key);
    const text = await read(box);
    if (typeof text === 'string' && text.trim() && cache.size < limit) cache.set(key, text);
    return text;
  };
}

module.exports = { createTextReader };
