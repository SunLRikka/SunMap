'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { aggregateSupply } = require('../tools/build-market-supply');

const source = {
  itemIds:new Set(['saline','other','part']), version:'sample', gameVersion:'sample',
  containerNames:{ 'bag Name':'医疗包' },
};
const box = probability => ({ probability, template:{ Root:'root',
  Items:[{_id:'other',_tpl:'part'}, {_id:'root',_tpl:'bag'}] } });
const table = (count, weights) => ({
  itemcountDistribution: count.map(([count, relativeProbability]) => ({count, relativeProbability})),
  itemDistribution: Object.entries(weights).map(([tpl, relativeProbability]) => ({tpl, relativeProbability})),
});
function fixture() {
  const first = { id:'a', name:'甲', boxes:[box(.5)], pools:{
    bag:table([[0,1],[3,2]], { saline:1, unlisted:3 }),
  }, loose:[{
    probability:.4,
    template:{ Items:[{ _tpl:'other', composedKey:'second' },{ _tpl:'saline', composedKey:'first' },
      { _tpl:'part', parentId:'x', composedKey:'first' }] },
    itemDistribution:[{composedKey:{key:'first'},relativeProbability:1},
      {composedKey:{key:'second'},relativeProbability:3}],
  }] };
  const second = { id:'b', name:'乙', boxes:[box(1)], pools:{bag:table([[3,1]],{other:1})}, loose:[] };
  return [first,second];
}

test('按根物品关联散物，不把预装件算作独立产出，地图等权且保留未收录物品的权重', () => {
  const { items, stats } = aggregateSupply(fixture(),source);
  assert.equal(items.saline.loose,.05);
  assert.equal(items.other.loose,.15);
  assert.equal(items.saline.container,.125);
  assert.equal(items.saline.maps,1);
  assert.deepEqual(items.saline.topMaps,['a']);
  assert.deepEqual(items.other.topMaps,['b','a']);
  assert.equal(items.part,undefined);
  assert.equal(items.unlisted,undefined);
  assert.equal(stats.unlistedEntries,1);
});

test('容器按生成权重和抽取次数加权，分母包括该容器在另一地图不出目标物的抽取', () => {
  const { items, containers } = aggregateSupply(fixture(),source);
  assert.equal(containers.bag,'医疗包');
  assert.deepEqual(items.saline.topContainers,[{id:'bag',share:.0625}]);
  assert.deepEqual(items.other.topContainers,[{id:'bag',share:.75}]);
  assert.equal(items.other.container,1.5);
});

test('来源关联异常时停止构建，防止把错误映射默认为稀缺', () => {
  for (const change of [
    f => { f.loose[0].itemDistribution[0].composedKey.key = 'missing'; },
    f => { f.loose[0].template.Items[0].composedKey = 'first'; },
    f => { f.boxes[0].template.Root = 'missing'; },
    f => { f.pools.bag.itemDistribution[0].relativeProbability = -1; },
    f => { f.loose[0].probability = NaN; },
  ]) {
    const tables = fixture();
    change(tables[0]);
    assert.throws(() => aggregateSupply(tables,source));
  }
});

test('离线供给快照可关联主图与物品，盐水溶液同时有散物和容器来源，不携带坐标', () => {
  const supply = require('../data/market-supply.json');
  const economy = require('../data/economy-dump.json').items;
  const primary = require('../data/maps-dump.json').maps.filter(m => /^[a-f0-9]{24}$/.test(m.id));
  const known = new Set(economy.map(i=>i.id));
  assert.equal(supply.source,'SPT');
  assert.ok(supply.version && supply.gameVersion);
  assert.deepEqual(new Map(supply.maps.map(m=>[m.id,m.name])),new Map(primary.map(m=>[m.id,m.detail.name])));
  assert.equal(supply.maps.length,primary.length);
  const saline = supply.items[economy.find(i=>i.name==='盐水溶液').id];
  assert.ok(saline.container > 0 && saline.loose > 0);
  assert.equal(saline.maps,supply.maps.length);
  assert.ok(saline.topContainers.some(c=>/医/.test(supply.containers[c.id])));
  assert.doesNotMatch(JSON.stringify(supply), /"(?:position|rotation|locationId|spawnpoints|x|y|z)":/i);
  const maps = new Set(supply.maps.map(m=>m.id));
  for (const [id, row] of Object.entries(supply.items)) {
    assert.ok(known.has(id));
    assert.ok(row.loose >= 0 && row.container >= 0 && row.loose + row.container > 0);
    assert.ok(row.maps >= 1 && row.maps <= maps.size);
    assert.equal(row.topMaps.length,Math.min(row.maps,2));
    assert.ok(row.topMaps.every(k=>maps.has(k)));
    assert.ok(row.topContainers.length <= 2);
    assert.equal(row.topContainers.length > 0, row.container > 0);
    assert.ok(row.topContainers.every(c=>supply.containers[c.id] && c.share > 0 && c.share <= 1));
  }
});
