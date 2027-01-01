'use strict';

// 原版使用效果随物品属性发布，离线构建时核对三模式，避免把不同规则的效果混用。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { MODES } = require('../src/game-mode');
const kinds = new Set(['FoodDrink','MedicalItem','Painkiller','Stim','MedKit','SurgicalKit'].map(name=>'ItemProperties'+name));

function effectsFor(mode) {
  const { data } = require('../build/upstream/' + mode + '-items.json');
  return Object.fromEntries(Object.values(data.items)
    .filter(item=>kinds.has(item.properties?.propertiesType))
    .map(({id,properties:{propertiesType,locale,...effects}})=>[id,effects])
    .sort(([a],[b])=>a.localeCompare(b,'en')));
}

const effects = effectsFor('regular');
assert.ok(Object.keys(effects).length);
for (const mode of MODES) {
  if (mode !== 'regular') assert.deepEqual(effectsFor(mode), effects, mode + ' 使用效果有差异，请先分模式维护');
}
fs.writeFileSync(path.join(__dirname,'../data/item-effects.json'), JSON.stringify(effects) + '\n');
console.log('已收录使用效果', Object.keys(effects).length, '种');
