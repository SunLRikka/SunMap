'use strict';

// node tools/build-ammo-pack-bases.js [SPT_Data/database] [--check]
// 只提取包装、子弹、数量和用于识别空盒的手册价，不将 SPT 交易价带入正式服。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const positive = n => Number.isSafeInteger(n) && n > 0;

function packTable(items, templates, handbook) {
  const prices = new Map(handbook.Items.map(row=>[row.Id,row.Price]));
  const ammo = items.filter(i=>i.types?.includes('ammo'));
  const known = new Set(ammo.map(i=>i.id));
  const table = {}, named = [];
  for (const item of items.filter(i=>i.types?.includes('ammoBox'))) {
    const slots = templates[item.id]?._props?.StackSlots;
    const slot = slots?.[0], filters = slot?._props?.filters;
    let id, count, shell;
    if (slots?.length === 1 && slot._name === 'cartridges' && filters?.length === 1 && filters[0].Filter?.length === 1) {
      id = filters[0].Filter[0];
      count = slot._max_count;
      shell = prices.get(item.id);
    } else if (!templates[item.id]) {
      // 例如 SPT 5.0.1 之后新增的 SS201，只接受英文全名唯一吻合、双语数量一致的包装。
      const match = item.nameEn?.match(/^(.+) ammo pack \((\d+) pcs\)$/);
      const bullets = match && ammo.filter(i=>i.nameEn === match[1]);
      if (bullets?.length === 1 && Number(item.name?.match(/(\d+)发装/)?.[1]) === Number(match[2])) {
        id = bullets[0].id;
        count = Number(match[2]);
        shell = 1000;
        named.push(item.id);
      }
    }
    if (!known.has(id) || !positive(count) || !positive(shell) || item.p?.regular?.base !== shell) {
      throw new Error('需核实弹药包子弹、容量或包装价 ' + item.id);
    }
    table[item.id] = [id,count,shell];
  }
  return { table,named };
}

if (require.main === module) {
  const db = path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--')) || path.join(root,'../SPT/SPT_Runtime/SPT_Data/database'));
  const {table,named} = packTable(read(path.join(root,'data/economy-dump.json')).items,
    read(path.join(db,'templates/items.json')),read(path.join(db,'templates/handbook.json')));
  const file = path.join(root,'renderer/common/ammo-pack-bases.js');
  const before = fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
  const lines = Object.keys(table).sort().map(id=>'  "'+id+'":'+JSON.stringify(table[id])+',').join('\n');
  const after = before.replace(/(  \/\/ BEGIN AMMO PACKS\n)[\s\S]*?(  \/\/ END AMMO PACKS)/, '$1'+lines+'\n$2');
  if (!lines || !after.includes(lines)) throw new Error('没有生成弹药包目录');
  if (process.argv.includes('--check')) {
    if (before !== after) throw new Error('弹药包目录需更新');
  } else if (before !== after) fs.writeFileSync(file,after);
  console.log(JSON.stringify({packs:Object.keys(table).length,matchedByName:named}));
}

module.exports = { packTable };
