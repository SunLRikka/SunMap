'use strict';
// SPT 的 Order 为十进制字符串。输出只保留分类排序，不依赖玩家安装路径。
const fs = require('node:fs');
const path = require('node:path');
const source = process.argv[2];
if (!source) throw new Error('请指定 SPT templates/handbook.json');
const { Categories } = JSON.parse(fs.readFileSync(source, 'utf8'));
const order = Object.fromEntries(Categories.map(({ Id, Order }) => [Id, Number(Order)])
  .filter(([id, n]) => /^[a-f0-9]{24}$/.test(id) && Number.isInteger(n))
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
fs.writeFileSync(path.join(__dirname, '../renderer/common/handbook-order.js'),
  '// 由 tools/build-handbook-order.js 从 SPT 手册生成。\nexport const handbookOrder = ' + JSON.stringify(order, null, 2) + ';\n');
