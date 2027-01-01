'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {maps}=require('../data/free-doors.json');
const {maps:anchors}=require('../data/door-anchors.json');
const {freeDoorMarkers,updatedDoorNames}=require('../renderer/common/free-doors');
const {lockChoices,lockBatch}=require('../renderer/common/lock-legend');

test('普通门按真实交互组件采集，跨图独立，同名门仍可单独定位',()=>{
  assert.deepEqual(Object.keys(maps).sort(),Object.keys(anchors).sort());
  for (const [mapId,doors] of Object.entries(maps)) {
    assert.equal(doors.length,new Set(doors.map(d=>d.id)).size);
    for (const d of doors) {
      const src=anchors[mapId].find(a=>a.level===d.level && a.componentId===d.component);
      assert.ok(d.id && src.interactive && !src.requiresKey && !src.keyId);
      assert.equal(d.open?'open':'shut',src.state);
      for (const a of ['x','y','z']) assert.equal(d[a],src[a]);
      if (d.edge) assert.ok(d.edge.length===2 && d.edge.flat().every(Number.isFinite));
    }
  }
});

test('同房名分组，改名和还原只影响本图指定门，锁门总开关互不干扰',()=>{
  const detail={id:'a',freeDoors:[{id:'1',room:'311 房'},{id:'2',room:'311 房'},{id:'3'}]};
  const other={b:{1:'队友门'}};
  const names=updatedDoorNames(other,'a','1','  <后门> ');
  assert.deepEqual(other,{b:{1:'队友门'}});
  const m=freeDoorMarkers(detail,names);
  assert.deepEqual(m.map(x=>x.shortLabel),['<后门>','311 房','未命名']);
  assert.equal(m[0].door.id,'1');
  assert.deepEqual(freeDoorMarkers(detail,updatedDoorNames(names,'a','1','')),freeDoorMarkers(detail));
  assert.equal(freeDoorMarkers({...detail,id:'b'},names)[0].shortLabel,'队友门');
  const choices=lockChoices(freeDoorMarkers(detail)).map(c=>c.keyItems[0].id);
  assert.deepEqual(choices,['freeDoor:a:311 房','freeDoor:a:311 房','freeDoor:a:未命名']);
  const state={'lock:k':true,[choices[0]]:true,spawn:true};
  assert.deepEqual(lockBatch(state,false,'freeDoor'),{[choices[0]]:false});
  assert.deepEqual(lockBatch(state,false,'lock'),{'lock:k':false});
  assert.deepEqual(lockBatch(state,false),{'lock:k':false,[choices[0]]:false});
});
