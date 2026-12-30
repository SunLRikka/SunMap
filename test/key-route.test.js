'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { keyRouteStep } = require('../renderer/common/key-route');
const { planRoute } = require('../renderer/common/route-planner');

const start = { x:0, z:0 };
const key = { key:'k:a', ids:['a'], names:['办公室钥匙'], objectiveIds:['office'] };
const tasks = [{ x:1, z:0, objectiveId:'office' }, { x:2, z:0, objectiveId:'other' }];
const spawns = [90, 20, 60].map(x => ({ x, z:1, keyItems:[{id:'a'}] }));
const base = { plans:[key], tasks, start, mapId:'a', spawns, locks:[{x:6,z:0,keyId:'a'}], decisions:new Map() };

test('共享钥匙由搜钥匙转为开门仍保留需求队号，队号变化不影响排查记录', () => {
  for (const found of [false, true]) {
    const first = neededBy => keyRouteStep({ ...base, plans:[{...key, found, neededBy}] }).first;
    assert.equal(first('②③').label, first('').label + ' · 需②③');
    assert.equal(first('②③').spawnKey, first('①').spawnKey);
  }
});

test('先搜指定钥匙，逐个排查后提示重置，不进入锁门目标，排查记录按图隔离', () => {
  const decisions = new Map();
  for (const x of [20,60,90]) {
    const step = keyRouteStep({...base, decisions});
    assert.deepEqual(step.tasks, [tasks[1]]);
    const plan = planRoute({start,...step});
    assert.equal(plan.points[1].kind, 'search');
    assert.equal(plan.points[1].x, x);
    assert.deepEqual(plan.points.slice(2), [tasks[1]]);
    assert.deepEqual(planRoute({start,...step,exitOnly:true}).points, [start]);
    decisions.set(step.first.spawnKey, 'inspect');
  }
  const last = keyRouteStep({...base, decisions});
  assert.equal(last.first, undefined);
  assert.deepEqual(last.exhausted, key.names);
  assert.equal(keyRouteStep({...base, decisions, mapId:'b'}).first.x, 20);
  assert.equal(keyRouteStep({...base, tasks:[tasks[1]]}).first, undefined);
});

test('持钥后优先去校对入口，缺少入口时只认唯一门锁，复用钥匙不猜门', () => {
  const opts = {...base, plans:[{...key, found:true}]};
  const step = keyRouteStep(opts);
  assert.deepEqual(step.tasks, tasks);
  assert.equal(step.first.kind, 'door');
  assert.equal(planRoute({start,...step}).points[1].x, 6);
  const locks = [...base.locks,{x:8,z:0,keyId:'a'}];
  assert.equal(keyRouteStep({...opts, locks}).first, undefined);
  const entrancePoint = {...locks[1],source:'auto-lock'};
  assert.equal(keyRouteStep({...opts, locks,tasks:[{...tasks[0],entrancePoint}]}).first.x, 8);
  const alternate = { ...key, key:'k:a|b', ids:['a','b'], names:['钥匙甲','钥匙乙'] };
  const choice = keyRouteStep({...base,plans:[alternate],spawns:[{x:3,z:1,keyItems:[{id:'b'}]}]});
  assert.match(choice.first.label, /钥匙甲 或 钥匙乙/);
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
  const {first,tasks:remaining} = keyRouteStep(args);
  assert.match(first.label,/科学家尸体/);
  assert.deepEqual([first.x,first.y,first.z], [body.x,body.y,body.z]);
  assert.deepEqual(remaining,[]);
  const found = keyRouteStep({...args,plans:[{...plan,found:true}]});
  const lock = detail.locks.find(l => l.key.id === keyPickup.keyId).position;
  assert.deepEqual([found.first.x,found.first.z], [lock.x,lock.z]);
  assert.deepEqual(found.tasks,tasks);
  assert.equal(mapBringList([task],mapId,{...opts,hiddenObjectives:new Set([office.id])}).keys.length,0);
});
