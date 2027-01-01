'use strict';

const zlib = require('node:zlib');

// 普通 ZIP 解压器可顺序读完整条 Deflate 流。每段清空字典，更新时可只重建未变的块。
const BLOCK = 1024 * 1024;
function compressible(name, size) {
  return size >= 4 * BLOCK && name !== 'resources/app.pak' &&
    /\.(?:exe|dll|pak|dat|onnx|html)$/i.test(name);
}

function blockOptions(last) {
  return { level:6, finishFlush:last ? zlib.constants.Z_FINISH : zlib.constants.Z_FULL_FLUSH };
}

module.exports = { BLOCK, compressible, blockOptions };
