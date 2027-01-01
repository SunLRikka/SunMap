'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { keyRouteStep, addRouteKeys } = require('../renderer/common/key-route');
const { planRoute } = require('../renderer/common/route-planner');

const start = { x:0, z:0 };
const key = { key:'k:a', ids:['a'], names:['办公室钥匙'], objectiveIds:['office'] };
const tasks = [{ x:1, z:0, objectiveId:'office' }, { x:2, z:0, objectiveId:'other' }];
const spawns = [90, 20, 60].map(x => ({ x, z:1, keyItems:[{id:'a'}] }));
const base = { plans:[key], tasks, start, mapId:'a', spawns, locks:[{x:6,z:0,keyId:'a'}], decisions:new Map() };

test('共享钥匙由搜钥匙转为开门仍保留需求队号，队号变化不影响排查记录', () => {
  for (const found of [false, true]) {
    const first = neededBy => keyRouteStep({ ...base, plans:[{...key, found, neededBy}] }).groups[0].candidates[0];
    assert.equal(first('②③').label, first('').label + ' · 需②③');
    assert.equal(first('②③').spawnKey, first('①').spawnKey);
  }
});

function planned(args) {
  const step = keyRouteStep(args);
  return addRouteKeys(planRoute({ start, tasks:step.tasks, end:args.end }), step);
}

test('远处、身后、已越过门的刷点均不强塞进路线，未取钥匙不进屋', () => {
  const args = {...base, end:{x:100,z:0}};
  for (const [x,z] of [[20,0],[-2,0],[4,80]]) {
    const plan = planned({...args,spawns:[{x,z,keyItems:[{id:'a'}]}]});
    assert.deepEqual(plan.points,[start,tasks[1],args.end]);
  }
});

test('先走近处任务，只在对应门锁前顺路搜一次，跳过后换下一处', () => {
  const args = {...base,locks:[{x:75,z:0,keyId:'a'}],end:{x:100,z:0},decisions:new Map()};
  for (const x of [20,60]) {
    const plan = planned(args);
    assert.equal(plan.points[1],tasks[1]);
    assert.equal(plan.points[2].kind,'search');
    assert.equal(plan.points[2].x,x);
    args.decisions.set(plan.points[2].spawnKey,'inspect');
  }
  assert.deepEqual(planned(args).points,[start,tasks[1],args.end]);
  assert.deepEqual(planned({...args,mapId:'b'}).points.map(p=>p.x), [0,2,20,100]);
  assert.equal(keyRouteStep({...args,tasks:[tasks[1]]}).groups.length,0);
});

test('已找到的钥匙仅在对应任务前开门，保留本来就顺路的任务', () => {
  const plan = planned({...base,plans:[{...key,found:true}],tasks:[{...tasks[0],x:7},tasks[1]],end:{x:12,z:0}});
  assert.deepEqual(plan.points.map(p=>p.x),[0,2,6,7,12]);
});

test('持钥后优先去校对入口，缺少入口时只认唯一门锁，复用钥匙不猜门', () => {
  const opts = {...base, plans:[{...key, found:true}]};
  const step = keyRouteStep(opts);
  assert.deepEqual(step.tasks, tasks);
  assert.equal(step.groups[0].candidates[0].kind, 'door');
  assert.equal(planned(opts).points[1].x, 6);
  const locks = [...base.locks,{x:8,z:0,keyId:'a'}];
  assert.equal(keyRouteStep({...opts, locks}).groups.length, 0);
  const entrancePoint = {...locks[1],source:'auto-lock'};
  assert.equal(keyRouteStep({...opts, locks,tasks:[{...tasks[0],entrancePoint}]}).groups[0].candidates[0].x, 8);
  const alternate = { ...key, key:'k:a|b', ids:['a','b'], names:['钥匙甲','钥匙乙'] };
  const choice = keyRouteStep({...base,plans:[alternate],spawns:[{x:3,z:1,keyItems:[{id:'b'}]}]});
  assert.match(choice.groups[0].candidates[0].label, /钥匙甲 或 钥匙乙/);
});

test('救援行动以一楼科学家尸体为取钥匙点，随后去二楼门锁，不把可选踩点改成必做', () => {
  const { dump } = require('../scripts/audit-door-anchors').audit();
  const { mapBringList } = require('../renderer/common/quest-filter');
  const task = dump.tasks.find(t => t.name === '救援行动');
  const office = task.objectives.find(o => o.keyPickup);
  const mapId = office.zones[0].map;
  const detail = require('../src/maps-data').getById(mapId);
  const body = detail.lootContainers.find(c => c.lootContainer.name === '实验室技术员尸体').position;
  const opts = {itemName:id => dump.items[id],includeObjectives:true};
  const [item] = mapBringList([task],mapId,opts).keys;
  const {keyPickup} = item;
  assert.ok(task.objectives.find(o => o.id === keyPickup.visitId).optional);
  const tasks = [{...office.zones[0],objectiveId:office.id}, {x:-12,z:49,objectiveId:keyPickup.insideId}];
  const plan = {...item,key:'k:'+item.ids[0]};
  const args = {...base, mapId, start:tasks[1],tasks,plans:[plan]};
  const {groups,tasks:remaining} = keyRouteStep(args);
  const first = groups[0].candidates[0];
  assert.match(first.label,/科学家尸体/);
  assert.deepEqual([first.x,first.y,first.z], [body.x,body.y,body.z]);
  assert.deepEqual(remaining,[]);
  const found = keyRouteStep({...args,plans:[{...plan,found:true}]});
  const lock = detail.locks.find(l => l.key.id === keyPickup.keyId).position;
  assert.deepEqual([found.groups[0].door.x,found.groups[0].door.z], [lock.x,lock.z]);
  assert.deepEqual(found.tasks,tasks);
  const reverse = [tasks[1],tasks[0]];
  const dest = addRouteKeys({tasks:reverse, points:[body,...reverse]}, found);
  assert.equal(dest.tasks[0].kind, 'door');
  assert.equal(dest.tasks[1].objectiveId, keyPickup.insideId);
  assert.equal(mapBringList([task],mapId,{...opts,hiddenObjectives:new Set([office.id])}).keys.length,0);
});

test('只剩锁内目标且未选出口时，不凭空规划奔向远方钥匙的路线', () => {
  const plan = planned({...base, tasks:[tasks[0]], locks:[{x:155,z:0,keyId:'a'}]});
  assert.equal(plan?.tasks?.length || 0, 0);
});
