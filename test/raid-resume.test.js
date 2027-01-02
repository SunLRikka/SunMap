'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createProfileTracker } = require('../src/raid-role');
const { createRaidContinuity } = require('../src/raid-continuity');
const { raidKey, readRaidResume } = require('../src/raid-resume');

const map = 'map123456';
const identity = {sid:'same-server-raid',shortId:'abc123'};
const plan = {map,hidden:['door'],carried:['i:tool|2','k:one|two']};

test('1.4 海关首次 Create 前重连中断，连续读档保留本局勾选，超时、换图、新匹配和退出仍清理', () => {
  const {parseLogLine} = require('../src/parsers');
  function retry() {
    const tracker = createRaidContinuity();
    const track = createProfileTracker();
    const log = (time, msg) => {
      const line = '2026-12-27 ' + time + '.000|1.4.0.0|Info|application|' + msg;
      const event = parseLogLine(line);
      track(line,event);
      return tracker.feed(event).map(e=>e.type);
    };
    log('23:07:35','Matching with group id: ');
    log('23:07:37','scene preset path:maps/customs_preset.bundle rcid:bigmap');
    log('23:07:47','MatchingCompleted:10');
    assert.deepEqual(log('23:07:57','Reconnecting aborted. ErrorCode: 0'),[]);
    for (const time of ['23:08:06','23:08:13']) assert.deepEqual(log(time,'CompleteSelectedProfile ProfileId: ' + '1'.repeat(24)),[]);
    return log;
  }
  const log = retry();
  assert.deepEqual(log('23:08:24','scene preset path:maps/customs_preset.bundle rcid:bigmap'),['scene-preset']);
  assert.deepEqual(log('23:08:32',"TRACE-NetworkGameCreate profileStatus: 'Location: bigmap, Sid: raid-same'"),['network-game-create']);
  assert.deepEqual(retry()('23:08:32',"TRACE-NetworkGameCreate profileStatus: 'Location: BigMap, Sid: raid-same'"),['network-game-create']);
  for (const msg of ['Matching with group id: 1','LeaveRaid','scene preset path:maps/shoreline_preset.bundle rcid:shoreline']) {
    assert.equal(retry()('23:08:24',msg)[0],'profile-selected');
  }
  assert.equal(retry()('23:11:00','CompleteSelectedProfile ProfileId: ' + '1'.repeat(24))[0],'profile-selected');
});

test('同会话按出战档识别街区 Scav，显式 Side 优先，不对外暴露档案 ID', () => {
  const track = createProfileTracker();
  const profile = '1'.repeat(24);
  const selected = { type:'profile-selected' };
  track('CompleteSelectedProfile ProfileId: ' + profile, selected);
  assert.equal(selected.profileLoaded,true);
  for (const [id, side, role] of [[profile,null,'pmc'],['2'.repeat(24),null,'scav'],[profile,'scav','scav'],['?',null,null]]) {
    const ev = {type:'network-game-create',raidRole:side};
    const line = "TRACE-NetworkGameCreate profileStatus: 'Profileid: " + id + ", Location: TarkovStreets'";
    track(line,ev);
    assert.deepEqual(ev, {type:'network-game-create',raidRole:role});
    const fresh = {type:'network-game-create'};
    createProfileTracker()(line,fresh);
    assert.equal(fresh.raidRole,undefined);
  }
});

test('进场前回读主档和同局重试保留计划，换局、超时与明确退出能结束', () => {
  const tracker = createRaidContinuity();
  const create = (ts,sid = identity.sid) => tracker.feed({type:'network-game-create',ts,raidIdentity:{sid}});
  const load = ts => tracker.feed({type:'profile-selected',ts,profileLoaded:true});
  create(1);
  assert.deepEqual(load(56001),[]);
  create(80001);
  assert.deepEqual(load(119001),[]);
  create(152001);
  assert.equal(tracker.sessionChanged(),true);
  assert.deepEqual(load(160001),[]);
  assert.deepEqual(create(170001,'different').map(e=>e.type),['profile-selected','network-game-create']);
  assert.equal(load(400001)[0].type,'profile-selected');
  create(500001);
  assert.equal(tracker.feed({type:'profile-selected',ts:501001})[0].type,'profile-selected');
  create(600001);
  assert.equal(tracker.feed({type:'matching-start',ts:601001})[0].type,'profile-selected');
});

test('本局恢复仅匹配完整战局编号、地图、模式及时限，复用共享计划的字段校验', () => {
  const key = raidKey(identity,'pve',map);
  const saved = {key,at:1000,plan:{...plan,hidden:['door','door','<bad>']},role:'scav'};
  assert.equal(key.includes(identity.sid),false);
  assert.deepEqual(readRaidResume(saved,key,map,2000), {plan,role:'scav'});
  for (const other of [raidKey({shortId:identity.shortId},'pve',map),raidKey(identity,'pve','other'),
    raidKey(identity,'regular',map),raidKey({...identity,sid:'another-server'},'pve',map)]) {
    assert.equal(readRaidResume(saved,other,map,2000),null);
  }
  for (const now of [999,1001+90*60_000]) assert.equal(readRaidResume(saved,key,map,now),null);
  assert.equal(readRaidResume(saved,key,'other',2000),null);
});

test('仅有撤离点也能独立恢复，隔离不同战局、模式、地图和过期记录', () => {
  const key = raidKey(identity,'pve',map);
  const extracts = {mapId:map,entries:[{id:'dock',status:'conditional'},{id:'tunnel',status:'available'}],transitIds:['factory']};
  const saved = {key,at:1000,extracts:{...extracts,entries:[...extracts.entries,null,{id:'x',status:'unknown'}]}};
  assert.deepEqual(readRaidResume(saved,key,map,2000).extracts,extracts);
  for (const other of [raidKey({sid:'another-server'},'pve',map),raidKey(identity,'regular',map),null])
    assert.equal(readRaidResume(saved,other,map,2000),null);
  assert.equal(readRaidResume(saved,key,'other',2000),null);
  assert.equal(readRaidResume(saved,key,map,1001+90*60_000),null);
});

test('程序重启同局回读一次，重复连接不清已搜点，主动重置后不再恢复', () => {
  const source = fs.readFileSync(require.resolve('../main.js'),'utf8');
  const body = source.slice(source.indexOf('function forgetRaidPlan('),source.indexOf('let ocrOnlyRaid'));
  const now = Date.now();
  const extracts = {mapId:map,entries:[{id:'gate',status:'available'}]};
  const settings = {raidResume:{key:raidKey(identity,'pve',map),at:now,plan,role:'scav',extracts}};
  const state = {gameMode:'pve',mapId:map,raidMapId:map,questEpoch:4};
  const ctx = { settings,state,raidKey,readRaidResume,questPlan:null,currentRaidKey:null,
    mapsData:{getById(){}},raidPreflight:{reset(){}},broadcast: patch => Object.assign(state,patch),
    saveSettings(){},pushQuests(){},appLog(){} };
  vm.runInNewContext(body,ctx);
  ctx.resumeRaidPlan(identity,now);
  assert.equal(state.questEpoch,5);
  assert.deepEqual(state.questSkipped,plan.hidden);
  assert.deepEqual(state.questCarried,plan.carried);
  assert.equal(state.raidRoleOverride,'scav');
  assert.deepEqual(state.raidExtracts,extracts);
  assert.deepEqual(settings.raidResume.extracts,extracts);
  state.raidExtracts = null;
  ctx.rememberRaidPlan();
  assert.equal(settings.raidResume.extracts,undefined);
  ctx.resumeRaidPlan(identity,now);
  assert.equal(state.questEpoch,5);
  ctx.forgetRaidPlan();
  assert.equal(settings.raidResume,undefined);
});
