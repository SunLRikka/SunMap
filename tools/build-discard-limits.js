'use strict';
// node tools/build-discard-limits.js [SPT_Data/database] [--check]
const fs = require('node:fs');
const path = require('node:path');

function buildDiscardLimits(templates, config) {
  // RestrictionsInRaid 管带入和持有数量。队友能收到几件看物品的 DiscardLimit。
  if (typeof config.DiscardLimitsEnabled !== 'boolean') throw Error('缺少丢弃限制开关');
  const limits = {};
  for (const [id, item] of Object.entries(templates).sort()) {
    if (item._type !== 'Item') continue;
    const p = item._props;
    if (p?.IsUndiscardable || p?.DiscardingBlock) limits[id] = 'blocked';
    else if (Number.isSafeInteger(p?.DiscardLimit) && p.DiscardLimit >= -1) {
      limits[id] = config.DiscardLimitsEnabled ? p.DiscardLimit : -1;
    }
  }
  return { source:'SPT globals.json / templates/items.json', limits };
}

if (require.main === module) {
  const db = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) ||
    path.join(__dirname, '../../SPT/SPT_Runtime/SPT_Data/database'));
  const read = name => JSON.parse(fs.readFileSync(path.join(db, name), 'utf8'));
  const output = path.join(__dirname, '../data/discard-limits.json');
  const data = buildDiscardLimits(read('templates/items.json'), read('globals.json').config);
  const text = JSON.stringify(data) + '\n';
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(output, 'utf8') !== text) throw Error('丢弃限制快照与本地资料不一致');
  } else fs.writeFileSync(output, text);
  console.log('已核对丢弃限制', Object.keys(data.limits).length);
}
module.exports = { buildDiscardLimits };
