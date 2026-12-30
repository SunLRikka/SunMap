'use strict';
// node tools/build-stash-containers.js [SPT templates/items.json]
// 仅导出单块网格的尺寸和内容限制。拆格背包不能把截图中的一个分区当成完整外箱。
const fs = require('node:fs');
const path = require('node:path');
const { items } = require('../data/economy-dump.json');
const templates = JSON.parse(fs.readFileSync(process.argv[2] ||
  path.resolve(__dirname, '../../SPT/SPT_Runtime/SPT_Data/database/templates/items.json'), 'utf8'));
const paths = new Map();
const population = new Map();
for (const item of items) {
  const parents = new Set();
  for (let id = item.id; templates[id] && !parents.has(id); id = templates[id]._parent) parents.add(id);
  paths.set(item.id, parents);
  for (const type of item.types) population.set(type, (population.get(type) || 0) + 1);
}
const result = {};
for (const item of items.filter(i => i.types.includes('container'))) {
  const grids = templates[item.id]?._props.Grids;
  if (grids?.length !== 1) continue;
  const { cellsH: cols, cellsV: rows, filters } = grids[0]._props;
  if (!(cols > 0 && rows > 0)) continue;
  const allowed = items.filter(i => filters?.some(f => f.Filter?.some(id => paths.get(i.id).has(id)) &&
    !f.ExcludedFilter?.some(id => paths.get(i.id).has(id))));
  // 布洛芬同时属于药品和食物，不能由此推断医疗箱也能放罐头。常见类别压缩成类型，
  // 其余精确记录允许和排除项，确保每件物品的判定与 SPT 模板一致。
  const accepted = new Set(allowed.map(i => i.id));
  const counts = new Map();
  for (const i of allowed) for (const type of i.types) counts.set(type, (counts.get(type) || 0) + 1);
  const types = [...counts.keys()].filter(t => !['noFlea','markedOnly'].includes(t) &&
    counts.get(t) > population.get(t) * .8).sort();
  const typed = i => i.types.some(t => types.includes(t));
  const allow = allowed.filter(i => !typed(i)).map(i => i.id).sort();
  const exclude = items.filter(i => typed(i) && !accepted.has(i.id)).map(i => i.id).sort();
  result[item.id] = { cols, rows, types, allow, exclude };
}
if (!Object.keys(result).length) throw Error('没有找到单网格容器');
fs.writeFileSync(path.resolve(__dirname, '../src/stash-containers.json'), JSON.stringify(result, null, 2) + '\n');
