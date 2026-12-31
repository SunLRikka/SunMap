'use strict';

// node tools/build-boss-gear.js [SPT_Data/database]
// 俄军的中文 Wiki 快照只有生命值，装备另列 SPT 的候选池，不把权重当掉率。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const database = path.resolve(process.argv[2] || path.join(root, '../SPT/SPT_Runtime/SPT_Data/database'));
const { inventory } = require(path.join(database, 'bots/types/sentry.json'));
const { items } = require('../data/economy-dump.json');
const index = new Set(items.map(item => item.id));
const templates = require(path.join(database, 'templates/items.json'));
const locale = require(path.join(database, 'locales/global/ch.json'));
const wiki = require('../data/wiki-boss-details.json');

function group(title, ...slots) {
  const ids = [...new Set(slots.flatMap(slot => Object.keys(slot)))].filter(id => index.has(id));
  return { title, items: ids.map(id => ({ path: '/item/' + id })) };
}
const eq = inventory.equipment;
const sentry = [
  group('武器', eq.FirstPrimaryWeapon, eq.SecondPrimaryWeapon, eq.Holster, eq.Scabbard),
  group('弹药', ...Object.values(inventory.Ammo)),
  group('装备', eq.Headwear, eq.Earpiece, eq.FaceCover, eq.ArmorVest, eq.Eyewear, eq.TacticalVest, eq.Backpack),
  group('随身物品', inventory.items.Pockets, inventory.items.TacticalVest, inventory.items.Backpack),
];
// 两件 Boss 专用武器没有市场条目。按物品模板精确匹配，独立收录，不混进估价列表。
const symbols = { weapon_scythe: 'scythe', weapon_hultafors_db5000: 'hammer' };
const unique = {};
for (const page of Object.values(wiki.entries)) {
  for (const item of page.sections.flatMap(s => s.gear || []).flatMap(g => g.items)) {
    const id = item.path?.match(/^\/item\/([a-f0-9]{24})$/)?.[1];
    const symbol = symbols[templates[id]?._name];
    if (symbol) unique[id] = { symbol, name: item.name, description: locale[id + ' Description'] };
  }
}
const source = '// 由 tools/build-boss-gear.js 从 SPT 与中文 Wiki 离线快照生成。\n' +
  'export const sentryGear = [\n' + sentry.map(group => '  ' + JSON.stringify(group) + ',').join('\n') + '\n];\n' +
  'export const bossWeapons = ' + JSON.stringify(unique, null, 2) + ';\n';
fs.writeFileSync(path.join(root, 'renderer/common/boss-gear.js'), source);
console.log('俄军装备及物品', sentry.flatMap(group => group.items).length, '专用武器', Object.keys(unique).length);
