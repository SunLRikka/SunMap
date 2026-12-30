'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewCandidates, feedbackPoint, networkSummary, raidFilters, recentNetwork } = require('../renderer/common/field-review');
const { pointValidator, encodePoints, mergePoints, evidenceSummary } = require('../renderer/common/field-review-points');
const detail = { id:'a'.repeat(24), bounds:[[8,9],[-12,-11]], passDocuments:[
  {uuid:'doc',type:'project',kind:{name:'文件'},x:0,y:0,z:2},
  {uuid:'other-floor',type:'project',kind:{name:'楼上'},x:0,y:3,z:0},
], passReferences:[{uuid:'old',x:0,y:0,z:-1}], lootContainers:[
  {lootContainer:{name:'抽屉'},position:{x:0,y:0,z:.5}},
  {lootContainer:{name:'背后箱子'},position:{x:0,y:0,z:-2}},
] };
const shot = { x:0,y:0,z:0,yaw:0,at:1000 };
const raid = {mapId:detail.id,shots:[shot]};

test('回顾保留原索引，筛选遵守开关，近期网络异常与缺失分开', () => {
  const rows=[{}, {shots:[shot],network:{rtt:0}}, {network:{rtt:90,timeouts:2}}, {network:{rtt:25}}, {network:{rtt:35}}];
  assert.deepEqual(raidFilters(rows,true,true).map(r=>r[1]),[[0,1,2,3,4],[1],[1,2,3,4],[2]]);
  assert.equal(raidFilters(rows,false,false).length,1);
  assert.equal(recentNetwork(rows.slice(0,3)),'');
  assert.match(recentNetwork(rows), /4 局有延迟记录，中位数 30.0 ms。共 1 局/);
  assert.equal(recentNetwork([...Array(30).fill({}), ...rows]),'');
});

test('单张定位只提示同层近点，不推断拾取；方向缺失只保留脚边候选', () => {
  const list = reviewCandidates(raid, detail);
  assert.deepEqual(list.map(p=>p.kind), ['container','reference','season2:project']);
  assert.ok(list.every(p=>p.count===1 && !p.adjacent && !p.finding));
  assert.deepEqual(reviewCandidates({...raid,shots:[{...shot,yaw:null}]},detail,false).map(p=>p.name), ['抽屉']);
  assert.deepEqual(reviewCandidates({...raid,shots:[]},detail), []);
  assert.deepEqual(reviewCandidates({...raid,mapId:'other'},detail), []);
  assert.deepEqual(reviewCandidates({...raid,shots:[{...shot,yaw:180}]},detail,false).map(p=>p.name), ['抽屉','背后箱子']);
});

test('相邻截图优先；相隔太远、夹有其他截图或重复时间不能拼出连续轨迹', () => {
  const next = {...shot,at:2000,z:1.35};
  const near = shots => reviewCandidates({ ...raid,shots },detail).find(p=>p.key==='s2-doc');
  assert.equal(near([shot,next]).adjacent,true);
  assert.equal(near([shot,{...next,at:14000}]).adjacent,false);
  assert.equal(near([shot,{...next,x:15},next]).adjacent,false);
  assert.equal(near([shot,shot]).adjacent,false);
  assert.equal(near([shot,{...next,x:15},next]).count,2);
});

test('单点反馈采用固定字段，拒绝未确认、任意文本、轨迹和无效坐标', () => {
  const input = {...shot,x:1.254,host:'private',path:'local',user:'player',file:'image.png',shots:[shot]};
  assert.deepEqual(feedbackPoint(detail.id,'container',input,'seen',true),{
    mapId:detail.id,kind:'container',finding:'seen',source:'player-position',x:1.3,y:0,z:0,
  });
  for (const args of [
    ['player','container',input,'taken'], [detail.id,'container',input,null],
    [detail.id,'name','xyz','seen'], [detail.id,'reference',input,'absent',true],
    [detail.id,'container',{...input,z:NaN},'seen'], [detail.id,'container',input,'constructor'],
  ]) assert.equal(feedbackPoint(...args),null);
  assert.equal(feedbackPoint(detail.id,'season2:project',input,'absent').source,'map-point');
});

test('网络以整局原始口径展示，0 值保留，未知值不冒充零延迟或百分比', () => {
  const line=networkSummary({rtt:41,lose:.08,sent:12,received:13,timeouts:0});
  assert.match(line,/41 ms.*0\.08.*12.*13.*0 次/);
  assert.doesNotMatch(line,/%/);
  assert.match(networkSummary(null),/没有网络统计/);
  assert.match(networkSummary({rtt:null}),/往返 —/);
});

const valid = pointValidator(new Map([[detail.id,detail]]));
const confirmed = feedbackPoint(detail.id,'season2:project',detail.passDocuments[0],'seen');
const absent = { ...confirmed,finding:'absent' };
const unlisted = feedbackPoint(detail.id,'document',shot,'taken',true);
const received = { ...confirmed,kind:'container',z:.5 };

test('批次重建固定字段，不含记录顺序、身份、原始路径、时间、轨迹或朋友提供的点', () => {
  const { local } = evidenceSummary([unlisted,confirmed,confirmed],[received]);
  const text = encodePoints(local,valid);
  assert.equal(text,encodePoints([confirmed,unlisted],valid));
  const batch = JSON.parse(text);
  assert.deepEqual(Object.keys(batch), ['format','points']);
  assert.equal(batch.points.length,2);
  for (const point of batch.points) {
    assert.deepEqual(Object.keys(point),['mapId','kind','finding','source','x','y','z']);
    assert.notEqual(point.kind,received.kind);
  }
  assert.deepEqual(mergePoints([],text,valid),batch.points);
  assert.throws(()=>encodePoints([],valid));
  assert.throws(()=>encodePoints([{...confirmed,raid:'raw'}],valid));
});

test('拒绝伪造点位、漂移坐标、未收录反证和额外字段，坏点不导致部分导入', () => {
  const batch = JSON.parse(encodePoints([confirmed],valid));
  const old = [received];
  for (const invalid of [
    {...confirmed,qty:4}, {...confirmed,source:'handmade'}, {...confirmed,kind:'container'},
    {...confirmed,x:.1}, {...confirmed,x:.001}, {...confirmed,x:'0'}, {...confirmed,mapId:'f'.repeat(24)},
    {...confirmed,kind:'document'}, {...confirmed,source:'player-position'},
    {...unlisted,finding:'absent'}, {...unlisted,y:301}, {...unlisted,x:9}, {...unlisted,z:-12},
    {...unlisted,x:1.04}, {...unlisted,role:'pmc'}, null, 'seen',
  ]) {
    const text = JSON.stringify({...batch,points:[confirmed,invalid]});
    assert.throws(()=>mergePoints(old,text,valid));
    assert.deepEqual(old,[received]);
  }
  for (const invalid of [
    {...batch,people:4}, {...batch,format:'other'}, {...batch,points:[]},
    {...batch,points:Array(2001).fill(confirmed)}, [confirmed], null,
  ]) assert.throws(()=>mergePoints([], JSON.stringify(invalid),valid));
  assert.throws(()=>mergePoints([], ' '.repeat(524289),valid));
});

test('相同点位只保留不同结论，转发、重复粘贴和自报次数不能增加人数或自动确认', () => {
  const initial = mergePoints([],JSON.stringify(confirmed),valid);
  const more = mergePoints(initial,encodePoints([confirmed,confirmed,unlisted],valid),valid);
  const twice = mergePoints(more,encodePoints(more,valid),valid);
  assert.deepEqual(twice,more);
  const imported = evidenceSummary([],twice);
  assert.deepEqual(imported.local,[]);
  assert.ok(imported.rows.every(r=>r.status==='待核实' && r.findings.length===1));
  const local = evidenceSummary([confirmed,unlisted],twice);
  assert.equal(local.rows.length,2);
  assert.equal(local.rows.find(r=>r.point.source==='map-point').status,'本机已确认');
  assert.equal(local.rows.find(r=>r.point.source==='player-position').status,'待核实');
  const negative = evidenceSummary([absent],[]);
  assert.equal(negative.rows[0].status,'待核实');
  const mixed = evidenceSummary([confirmed],[absent,absent,{...confirmed,finding:'taken'}]);
  assert.equal(mixed.rows.length,1);
  assert.equal(mixed.rows[0].status,'冲突');
  assert.deepEqual(mixed.rows[0].findings,['absent','seen','taken']);
  assert.deepEqual(mixed.local,[confirmed]);
});

test('同一平面位置的楼层、站位和正式点分别保留，S1 参考点不冒充本季文件', () => {
  const points = [confirmed, {...confirmed,y:3,z:0},
    feedbackPoint(detail.id,'reference',detail.passReferences[0],'taken'),
    received, {...received,source:'player-position'}];
  const result = mergePoints([],encodePoints(points,valid),valid);
  assert.equal(evidenceSummary([],result).rows.length,points.length);
  assert.ok(result.every(p=>valid(p)));
  assert.equal(valid({...points[2],kind:'season2:project'}),null);
});
