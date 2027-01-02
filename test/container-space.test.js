'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadStoryItems } = require('../renderer/common/story-items');
const data = require('../data/container-layouts.json');
const economy = require('../data/economy-dump.json');
const space = import('../renderer/common/container-space.js');

test('每件背包和胸挂均有单独核实的位置，分仓不重叠，外部尺寸不参与容量计算', async () => {
  const { containerInfo } = await space;
  const containers = economy.items.filter(i => /^ItemProperties(ChestRig|Backpack|Container)$/.test(i.propsType));
  assert.ok(containers.length >= 211);
  for (const item of containers) {
    const info = containerInfo(item, data);
    assert.ok(info?.capacity > 0, item.name);
    if (!info.positioned) {
      assert.equal(data.byId[item.id],'Theta');
      assert.equal(info.capacity,10);
      continue;
    }
    for (const [i,[x,y,w,h]] of info.rects.entries()) {
      assert.ok([x,y,w,h].every(Number.isInteger) && x >= 0 && y >= 0 && w > 0 && h > 0, item.name);
      for (const [a,b,u,v] of info.rects.slice(0,i)) {
        assert.ok(x >= a+u*63 || a >= x+w*63 || y >= b+v*63 || b >= y+h*63,item.name);
      }
    }
  }
  const find = name => containerInfo(containers.find(i => i.nameEn.includes(name)),data);
  const blackrock = find('BlackRock');
  assert.equal(blackrock.capacity,20);
  assert.equal(blackrock.rects.length,11);
  assert.deepEqual(blackrock.rects.slice(0,4),[0,70,140,210].map(x=>[x,0,1,2]));
  assert.equal(find('Oakley').capacity,32);
  assert.equal(find('Beta 2').capacity,30);
  assert.equal(find('Ten-Speed SF Chest Rig (Ranger Green)').capacity,24);
  assert.equal(find('Ten-Speed SF Chest Rig (MultiCam)').capacity,16);
});

test('兼容旧版缺失背包的快照，刷新后不重复，不覆盖新惩罚或容器尺寸', async () => {
  const { completeEquipment } = await space;
  const dump = { gear:economy.gear.filter(g => g.propsType !== 'ItemPropertiesBackpack').map(g=>({...g})) };
  const byId = new Map(economy.items.map(i=>[i.id,{...i}]));
  const bag = [...byId.values()].find(i=>i.nameEn.includes('Oakley Mechanism'));
  completeEquipment(dump,byId,data);
  const row = dump.gear.find(i=>i.id === bag.id);
  assert.equal(row.weight,0.997);
  assert.equal(row.container.capacity,32);
  assert.equal(row.speedPenalty,data.backpacks[row.id].speedPenalty);
  row.speedPenalty = -0.88;
  bag.storage = {capacity:8, grids:[[4,2]]};
  completeEquipment(dump,byId,data);
  assert.equal(row.speedPenalty,-0.88);
  assert.deepEqual(row.container,{capacity:8,positioned:true,rects:[[0,0,4,2]]});
  assert.equal(dump.gear.length,new Set(dump.gear.map(g=>g.id)).size);
  assert.equal(dump.gear.filter(g=>g.propsType==='ItemPropertiesBackpack').length,
    economy.items.filter(i=>i.propsType==='ItemPropertiesBackpack').length);
});

test('新快照同容量不同分仓只展示已知尺寸，拒绝无效格子，不因分仓顺序变化丢弃坐标', async () => {
  const { containerInfo } = await space;
  const id = economy.items.find(i=>i.nameEn.includes('Oakley Mechanism')).id;
  const get = grids => containerInfo({id,storage:{capacity:32,grids}},data);
  assert.ok(get([[2,2],[2,2],[2,2],[2,2],[4,4]]).positioned);
  assert.equal(get([[4,4],[4,4]]).positioned,false);
  assert.equal(get([[4,4]]),null);
  assert.equal(get([[0,0],[4,8]]),null);
  assert.equal(get([['4',8]]),null);
  assert.equal(containerInfo({id,storage:{capacity:8192,grids:[[64,64],[64,64]]}},data),null);
  assert.equal(containerInfo({id:'unknown',w:4,h:5},data),null);
});

test('行情、任务和剧情物品均有重量，保留零重量和轻物品精度', async () => {
  const { weightText } = await space;
  assert.equal(weightText(0),'0 kg');
  assert.equal(weightText(0.001),'0.001 kg');
  assert.equal(weightText(0.0119),'0.0119 kg');
  assert.equal(weightText(null),'—');
  const all = await loadStoryItems(async name => require('../data/'+name));
  for (const item of economy.items) all.set(item.id,item);
  for (const item of all.values()) assert.ok(Number.isFinite(item.weight) && item.weight>=0,item.name);
  const recorder = [...all.values()].find(i=>i.name==='坠毁飞机的飞行记录仪');
  assert.equal(recorder.weight,4.7);
  assert.deepEqual([recorder.w,recorder.h],[3,2]);
});
