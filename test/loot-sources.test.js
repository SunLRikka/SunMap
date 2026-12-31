'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { gunzipSync } = require('node:zlib');
const { collectMap } = require('../tools/build-loot-sources');
const { sanitizeRouteResume } = require('../src/raid-resume');
const { maps } = JSON.parse(gunzipSync(readFileSync(require.resolve('../data/loot-sources.json.gz'))));
const sources = import('../renderer/common/loot-sources.js');
const route = import('../renderer/common/loot-route.js');
const food = require('../data/economy-dump.json').items.filter(it => /咸狗牛肉肠|蛋黄酱/.test(it.name));

test('SPT 容器按当前地图模板匹配，空池和缺失坐标均不捏造位置', async () => {
  const { lootGroups } = await sources;
  const types = new Map(['small','large'].map(id => [id,{ name:'武器箱', normalizedName:'weapon-box' }]));
  const spot = (id, x) => ({ lootContainer:{id}, position:{x,y:0,z:2} });
  const table = (tpl, count=1) => ({ itemcountDistribution:[{count, relativeProbability:1}], itemDistribution:[{tpl,relativeProbability:1}] });
  const map = collectMap({
    detail:{ id:'a', lootContainers:[spot('small',1),spot('large',2)] }, loose:[], types, items:new Set(['food','gear']),
    containerNames:{'bag Name':'旅行包'},
    boxes:['small','large','bag','empty'].map(type=>({ probability:1,template:{Root:'x',Items:[{_id:'x',_tpl:type}]}})),
    pools:{small:table('food'),large:table('gear'),bag:table('food'),empty:table('food',0)},
  });
  const entries = lootGroups(map,'food');
  assert.deepEqual(entries.map(e=>e.name),['武器箱','旅行包']);
  assert.deepEqual(entries[0].points,[{x:1,y:0,z:2}]);
  assert.deepEqual(entries[1].points,[]);
});

test('散落物资按物品根节点、有效候选坐标、楼层与附近地标归组', async () => {
  const { lootGroups } = await sources;
  const point = (x,Weight) => ({ Weight,Position:{x,y:5,z:8} });
  const map = collectMap({
    detail:{id:'b', labels:[{text:'下层',position:[10,8],top:2},{text:'上层',position:[11,8],bottom:3}]},
    items:new Set(['one','two','child']), boxes:[],
    loose:[{ probability:1,template:{IsGroupPosition:true,GroupPositions:[point(10,1),point(10,2),point(22,0),point(200,1)],
      Items:[{composedKey:'b',_tpl:'two'}, {composedKey:'a',_tpl:'one'}, {parentId:'a',_tpl:'child'}]},
      itemDistribution:[{composedKey:{key:'a'},relativeProbability:1},{composedKey:{key:'b'},relativeProbability:0}] }],
  });
  assert.deepEqual(Object.keys(map.rows),['one']);
  const entries = lootGroups(map,'one');
  assert.deepEqual(entries.map(e=>e.name),['上层附近','其他散落点']);
  assert.deepEqual(entries.flatMap(e=>e.points.map(p=>p.x)),[10,200]);
});

test('离线索引覆盖所有主图，默认当前图，样例食品分别可查散物和容器', async () => {
  const { lootMapsFor, lootGroups } = await sources;
  const sourceMaps = require('../data/maps-dump.json').maps.filter(m=>/^[a-f0-9]{24}$/.test(m.id));
  assert.deepEqual(new Set(maps.map(m=>m.id)),new Set(sourceMaps.map(m=>m.id)));
  const current = maps.find(m=>m.name==='工厂').id;
  assert.equal(food.length,2);
  for (const item of food) {
    const available = lootMapsFor(maps,item.id,current);
    assert.equal(available[0].id,current);
    const entries = lootGroups(available[0],item.id);
    assert.ok(entries.some(g=>g.group==='loot:duffle-bag' && g.points.length));
    assert.ok(entries.some(g=>g.group==='loose' && g.points.length));
  }
  for (const map of maps) {
    const known = new Set(sourceMaps.find(m=>m.id===map.id).detail.lootContainers.map(p=> JSON.stringify([p.position.x,p.position.y,p.position.z])));
    assert.ok(map.containers.every(c=>c.points.every(pos=>known.has(JSON.stringify(pos)))));
    assert.ok(map.points.every(([x,y,z])=>[x,y,z].every(Number.isFinite) && !!(x||z)));
    assert.ok(map.groups.every(refs=>refs.every(i=>map.points[i])));
    assert.ok(Object.values(map.rows).every(([ref,...boxes])=>(ref===null||map.groups[ref])&&boxes.every(i=>map.containers[i])));
  }
});

test('追踪与路线偏好按存档保留，取消单项不会清空其他物品', async () => {
  const { readLootTracking, setLootTracking } = await sources;
  const data = new Map(), store = {getItem:key=>data.get(key),setItem:(key,v)=>data.set(key,v)};
  for (const {id,name} of food) setLootTracking('pve',{id,name,track:true},store);
  setLootTracking('pve',{route:'only'},store);
  setLootTracking('pve',{id:food[0].id,track:false},store);
  assert.deepEqual(readLootTracking('pve',store), { items:[{id:food[1].id,name:food[1].name}],route:'only' });
  for (const mode of ['pvps','regular']) assert.deepEqual(readLootTracking(mode,store),{items:[],route:'mix'});
});

test('顺路合并同一容器，补充排查过的点，存档可恢复排查键', async () => {
  const { lootCandidates, planLootStops } = await route;
  const map = maps.find(m=>m.name==='塔科夫街区');
  const candidates = lootCandidates(map,food);
  assert.ok(candidates.some(p=>p.itemNames.size===2));
  const first = planLootStops(candidates,{x:0,z:0},[],new Map());
  assert.equal(first.length,6);
  assert.equal(new Set(first.map(p=>p.spawnKey)).size,first.length);
  const saved = sanitizeRouteResume({map:map.id,decisions:first.map(p=>[p.spawnKey,'inspect'])},map.id);
  const decided = new Map(saved.decisions);
  assert.equal(decided.size,first.length);
  const next = planLootStops(candidates,first[0],[],decided);
  assert.equal(next.length,6);
  assert.ok(next.every(p=>p.kind==='loot' && !p.taskId && !p.objectiveId && !decided.has(p.spawnKey)));
});

test('偏好任务沿途的候选点，纯搜刮按起点就近规划', async () => {
  const { planLootStops } = await route;
  const candidates = [[0,12],[25,0]].map(([x,z])=>({x,z,source:'药包',itemNames:new Map([['x','绷带']])}));
  const start = {x:0,z:0}, goals = [{x:32,z:0}];
  assert.equal(planLootStops(candidates,start,goals,new Map(),1)[0].x,25);
  assert.equal(planLootStops(candidates,start,[],new Map(),1)[0].x,0);
});
