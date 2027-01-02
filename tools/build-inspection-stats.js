'use strict';
// 构建时合并离线快照，仅输出检视用的公开属性，客户端不接触游戏安装目录。
const fs=require('node:fs');
const path=require('node:path');
const {items,categories}=require('../data/economy-dump.json');
const effects=require('../data/item-effects.json');
const source=Object.values(require('../build/upstream/regular-items.json').data.items);
const byId=new Map(source.map(x=>[x.id,x.properties]));
const category=new Map(categories.map(c=>[c.id,c.name]));
const root=process.argv[2] || path.join(__dirname,'../../SPT/SPT_Runtime/SPT_Data/database');
const templates=JSON.parse(fs.readFileSync(path.join(root,'templates/items.json'),'utf8'));
const fields=('caliber ergonomics recoilVertical recoilHorizontal fireRate sightingRange effectiveDistance maxDurability '+
  'uses units fuse minExplosionDistance maxExplosionDistance fragments contusionRadius recoilModifier accuracyModifier '+
  'slashDamage stabDamage hitRadius speedPenalty turnPenalty ergoPenalty class durability blindnessProtection '+
  'initialSpeed penetrationPower damage armorDamage stackMaxSize projectileCount bulletMassGrams fragmentationChance '+
  'ricochetChance lightBleedModifier heavyBleedModifier loadModifier ammoCheckModifier moa').split(' ');
const stats={};
for (const i of items.slice().sort((a,b)=>a.id.localeCompare(b.id,'en'))) {
  const p=byId.get(i.id)||{}, t=templates[i.id]?._props||{}, row={};
  const names=[...new Set((i.cats||[]).map(k=>category.get(k)).filter(Boolean).reverse())];
  if (names.length) row.category=names.join(' › ');
  if (Number.isInteger(t.DiscardLimit) && t.DiscardLimit >= 0) row.dropLimit=t.DiscardLimit;
  if (t.IsUndiscardable) row.dropLimit=0;
  if (p.propertiesType==='ItemPropertiesMagazine') row.magazine=p.capacity;
  if (p.propertiesType==='ItemPropertiesFoodDrink' && t.foodUseTime>0) row.useTime=t.foodUseTime;
  const timing={};
  for (const name of effects[i.id]?.cures||[]) {
    const info=t.effects_damage?.[name];
    if (info?.duration>0) timing[name]=info.duration;
  }
  if (Object.keys(timing).length) row.timing=timing;
  for (const key of fields) if (Number.isFinite(p[key]) && p[key]!==0 || key==='caliber' && typeof p[key]==='string') row[key]=p[key];
  if (Object.keys(row).length) stats[i.id]=row;
}
fs.writeFileSync(path.join(__dirname,'../data/inspection-stats.json'),JSON.stringify(stats)+'\n');
console.log('检视属性',Object.keys(stats).length,'项，含食用时间',Object.values(stats).filter(x=>x.useTime).length,'项');
