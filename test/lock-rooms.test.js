'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {load} = require('../src/maps-data');
const {attachLockRooms, matchDoor} = require('../src/lock-rooms');
const {trustLockKey} = require('../src/key-usage');
const {openingLoot, roomContents, indexKeyEconomy} = require('../src/key-economy');
const {roomData} = require('../src/key-economy-data.json');
const {maps: rooms} = require('../data/lock-rooms.json');
const {maps: original} = require('../data/maps-dump.json');
const {maps} = load(path.resolve(__dirname,'../data/maps-dump.json'));
const {makeProjection,mapPixelBounds} = require('../src/projection');
const {lockPlans,appendLockPlans,abstractLockPoint} = require('../renderer/common/lock-rooms');
const {containersAt,roomLootLines} = require('../renderer/common/key-room-loot');
const street = maps.find(m=>m.detail.key==='streets-of-tarkov').detail;
const cardinal = street.locks.filter(l=>l.key?.name.includes('Cardinal')).sort((a,b)=>a.position.x-b.position.x);

test('全图每处可信门锁都有独立场景记录，世界坐标和楼高保持不变', () => {
  let total = 0;
  assert.equal(Object.keys(rooms).length,13);
  for (const [id, {doors}] of Object.entries(rooms)) {
    const {detail:m} = maps.find(m=>m.id===id);
    const before = original.find(m=>m.id===id).detail;
    const visible = m.locks.filter(l=>trustLockKey(l.lockType,l.key?.name,m.key));
    const matched = new Set();
    for (const d of doors) {
      const lock = matchDoor(m,d);
      assert.ok(lock && !matched.has(lock), m.key+' '+d.key);
      matched.add(lock);
      assert.deepEqual(lock.position,matchDoor(before,d).position);
      assert.equal(lock.key.id,d.key);
      if (!d.centre) {
        assert.equal(lock.abstractDoor,undefined);
        continue;
      }
      const marker = {...lock.position,abstractDoor:lock.abstractDoor};
      assert.deepEqual(abstractLockPoint(marker),{x:d.centre[0],z:d.centre[1],y:lock.position.y});
      assert.equal(marker.x,d.at[0]);
      assert.equal(marker.z,d.at[2]);
      if (d.edge) for (const axis of [0,1]) {
        assert.ok(Math.abs(d.centre[axis]-(d.edge[0][axis]+d.edge[1][axis])/2)<0.0002);
      }
    }
    assert.deepEqual(matched,new Set(visible),m.key);
    total += matched.size;
  }
  assert.equal(total,234);
});

test('锁点或钥匙变更后旧快照不接管，海关与废弃工厂按实际锁显示', () => {
  const customs = maps.find(m=>m.detail.key==='customs').detail;
  const fixes = rooms[customs.id].doors.filter(d=>d.correctedKey);
  assert.deepEqual(fixes.map(d=>matchDoor(customs,d).key.name).sort(),['ZB-1013 钥匙','检查哨站钥匙']);
  assert.equal(trustLockKey('door','废弃工厂符号钥匙',street.key),true);
  assert.equal(trustLockKey('door','工厂紧急出口钥匙',street.key),false);
  const row = original.find(m=>m.id===customs.id).detail;
  const source = matchDoor(row,fixes[0]);
  for (const update of [{key:{id:'another'}},{position:{...source.position,y:source.position.y+3}}]) {
    const detail = {id:customs.id,locks:[{...source,...update}]};
    const before = structuredClone(detail);
    attachLockRooms([{detail}]);
    assert.deepEqual(detail.locks,before.locks);
  }
});

function element(localName, attrs={}) {
  return {localName,attrs,children:[],ownerDocument:{createElementNS:(_,n)=>element(n)},
    appendChild(node) { this.children.push(node); },
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name,value) { this.attrs[name]=value; }};
}

test('抽象图门洞与标记共用投影，抵消储备站旧图偏移，不凭空新增楼层', () => {
  assert.equal(cardinal.length,2);
  const openings = lockPlans(street).get('Second_Floor').openings;
  for (const door of cardinal) {
    const {edge,rooms} = door.abstractDoor;
    assert.ok(rooms.length>0);
    assert.ok(openings.includes('M'+edge.join('L')));
  }
  for (const [m,layer] of [[street,'Second_Floor'],[maps.find(m=>m.detail.key==='reserve').detail,'Ground_Level']]) {
    const proj = makeProjection(m), bounds = mapPixelBounds(m,proj);
    const offset = {dx:0,dy:m.key==='reserve' ? 25*m.transform[2] : 0};
    const svg = element('svg',{viewBox:'-25 37 2048 1024'});
    svg.appendChild(element('g',{id:layer}));
    appendLockPlans(svg,m,proj,bounds,offset);
    assert.equal(svg.children.length,2);
    const plan = svg.children[1];
    assert.equal(plan.attrs['data-layer'],layer);
    assert.equal(plan.attrs['pointer-events'],'none');
    const [a,b,c,d,e,f] = plan.attrs.transform.slice(7,-1).split(' ').map(Number);
    for (const {centre} of rooms[m.id].doors.filter(d=>d.centre)) {
      const [x,z] = centre;
      const p = proj.project(x,z);
      const px = (a*x+c*z+e+25)*bounds.width/2048+bounds.minX+offset.dx;
      const py = (b*x+d*z+f-37)*bounds.height/1024+bounds.minY+offset.dy;
      assert.ok(Math.hypot(px-p.x,py-p.y)<1e-7);
    }
  }
});

test('Cardinal 公寓外门和卧室分开查找，同一把钥匙不能合算两间的收益', () => {
  const id = cardinal[0].key.id;
  const info = {roomContents:roomContents(id)};
  const [inside,outside] = cardinal.map(l=>containersAt(info,street.id,l.position));
  assert.deepEqual(inside.map(b=>[b.name,b.count]),[['旅行包',2]]);
  assert.deepEqual(outside.map(b=>[b.name,b.count]).sort(),[['工具箱',2],['旅行包',2]]);
  assert.ok(roomLootLines(outside).every(line=>line.includes('可能有')));
  assert.deepEqual(containersAt(info,'another',cardinal[0].position),[]);
  assert.deepEqual(containersAt(info,street.id,cardinal[0].abstractDoor),[]);
  assert.equal(openingLoot(new Map(roomData.ids.map(k=>[k,{sell:1000}])),id,40),null);
});

test('门后容器来自同图同坐标的实物，抽取分母包含无价项', () => {
  for (const [mapId,{doors}] of Object.entries(rooms)) {
    const m = original.find(m=>m.id===mapId).detail;
    const positions = new Set(m.lootContainers.map(c=>[c.lootContainer.id,c.position.x,c.position.y,c.position.z].join()));
    for (const door of doors.filter(d=>d.containers)) {
      const [x,,z] = door.at;
      const info = {roomContents:roomContents(door.key)};
      const boxes = containersAt(info,mapId,{x,z});
      assert.equal(boxes.reduce((n,b)=>n+b.count,0),door.containers.length);
      for (const pos of door.containers) assert.ok(positions.has(pos.join()));
    }
  }
  for (const t of Object.values(roomData.tables)) {
    assert.equal(t.sum,t.weights.filter((_,i)=>i%2).reduce((s,n)=>s+n,0));
    assert.ok(t.draws>0 && t.examples.length<=3);
  }
  const id = '591382d986f774465a6413a7';
  const table = roomData.tables[Object.keys(roomData.rooms[id][0].counts)[0]];
  const [rubles,rubleWeight,tpl,weight] = table.weights;
  assert.equal(roomData.ids[rubles],'5449016a4bdc2d6f028b456f');
  const expected = Math.floor(table.draws*(rubleWeight*roomData.rubles+weight*10000)/table.sum);
  const key = {id,item:{types:['keys']},q:{last:100000}};
  const rows = new Map([[id,key],[roomData.ids[tpl],{item:{},sell:10000}]]);
  indexKeyEconomy(rows,[{id,uses:10}],'regular',true);
  assert.equal(key.key.loot.kind,'room');
  assert.equal(key.key.loot.perUse,expected);
  assert.equal(key.key.loot.total,expected*10);
  assert.equal(openingLoot(rows,id,0),null);
});
