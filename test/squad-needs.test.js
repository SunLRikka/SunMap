'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { squadNeeds, peerNeedRows, backpackPeerHints } = require('../src/squad-needs');
const { mergePeerRequests, openSquadCarry, localPreparations } = require('../renderer/common/squad-needs');
const { carryHelp, carryHelpKey } = require('../renderer/common/quest-carry-view');
const { carryRequestRecord } = require('../renderer/common/carry-request');
const { sanitizeHideoutNeeds, sanitizeQuestPlan, sharedQuestPlan } = require('../server/protocol');
const { RoomClient } = require('../src/room-client');

const itemId = 'b'.repeat(24);
const rows = [[itemId,'workbench',2,3,false,true],[itemId,'workbench',3,5,true,false]];
const snapshot = {mode:'pve',levels:{workbench:1},rows};
const player = {id:'mate',nick:'同伴'};
const room = {state:{status:'online',peers:[player]},peerHideouts:new Map([[player.id,snapshot]])};

test('背包区分目标总量、材料缺口与代带剩余，撤回共享、切换模式和离线都不再显示旧提示', () => {
  const task = {id:'task',name:'交付',objectives:[{id:'one',type:'giveItem',itemIds:[itemId],count:2,foundInRaid:true}]};
  const request = carryRequestRecord({source:'hideout',itemId,count:3,token:'a'.repeat(12)});
  const peer = {...player,plan:{map:'woods',carried:[request]}};
  const online = {status:'online',peers:[peer],quests:{mate:[task.id]}};
  const claim = carryHelpKey('mate','request-'+'a'.repeat(12),itemId);
  const args = {room:online,hideouts:room.peerHideouts,mode:'pve',map:'woods',mine:[claim+'|2'],
    ids:new Set([itemId]),tasks:[task],items:new Map([[itemId,{name:'样品'}]])};
  const lines = options => (backpackPeerHints({...args,...options}).get(itemId)||[]).join('\n');
  assert.match(lines(),/同伴 · 本图请求代带 ×1/);
  assert.match(lines(),/交付 · 任务共需 ×2 · 需本人战局中找到 √/);
  assert.match(lines(),/升级共需 ×5/);
  assert.doesNotMatch(lines(),/还缺 ×3/);
  assert.doesNotMatch(lines({mine:[claim+'|3']}),/请求代带/);
  assert.match(lines({map:'other'}),/还缺 ×3/);
  peer.plan.hidden=['one'];
  assert.doesNotMatch(lines(),/交付/);
  peer.sharing = {tasks:false};
  assert.equal(lines({mode:'regular'}),'');
  assert.equal(lines({ids:new Set()}),'');
  assert.equal(lines({room:{...online,status:'off'}}),'');
  assert.equal(lines({room:{...online,peers:[]}}),'');
  assert.equal(lines({hideouts:new Map()}),'');
});

test('备货留在本机可单独撤销，不影响同物品任务，也不随开启共享或重连发送', () => {
  const scope = 'd'.repeat(64);
  const key = ['i:prep',scope,player.id,'hideout',itemId].join('|');
  const record = key + '|3', carried = [record,'i:mine|2'];
  assert.deepEqual(localPreparations(carried,scope),[{record,key,peerId:player.id,source:'hideout',itemId,count:3}]);
  assert.deepEqual(localPreparations(carried,'other'),[]);
  assert.deepEqual(localPreparations([key+'|0',record+'|extra'],scope),[]);
  const plan = {map:'customs',carried};
  assert.ok(sanitizeQuestPlan(plan).carried.includes(record));
  assert.deepEqual(sharedQuestPlan(['task'],plan).carried,['i:mine|2']);
  assert.equal(sharedQuestPlan([],plan),null);
});

test('共享等级不依赖材料，拒绝异常输入，旧房间仅收到材料且空缺口可撤回', () => {
  assert.deepEqual(sanitizeHideoutNeeds({...snapshot,inventory:{},rows:[]}),{...snapshot,rows:[]});
  for (const levels of [[],null,{constructor:2},{stash:-1},{stash:0.5},{stash:101},{stash:'1'}]) {
    assert.equal(sanitizeHideoutNeeds({...snapshot,levels}),null);
  }
  assert.equal(sanitizeHideoutNeeds({mode:'pve',rows:[]}),null);
  const client = new RoomClient({WebSocketImpl:class {}});
  client.cfg={shareHideout:true};
  client.state={status:'online',caps:['hideout-needs']};
  const frames=[];
  client.send = m => !!frames.push(m);
  assert.ok(client.sendHideout(snapshot));
  assert.deepEqual(frames.at(-1).needs,{mode:'pve',rows});
  assert.ok(client.sendHideout({...snapshot,rows:[]}));
  assert.equal(frames.at(-1).needs,null);
  client.state.caps.push('hideout-levels');
  assert.ok(client.sendHideout({...snapshot,rows:[]}));
  assert.deepEqual(frames.at(-1).needs.levels,snapshot.levels);
});

test('材料不混档，离线只读引用带时间戳的房间记录，实时关闭不回退', () => {
  const [peer] = squadNeeds(room,null,'pve').peers;
  assert.equal(peer.levels.workbench,1);
  assert.deepEqual(peer.hideout.map(r=>[r.count,r.fir,r.known]),[[3,false,true],[5,true,false]]);
  const other = squadNeeds(room,null,'pvps').peers[0];
  assert.equal(other.levels,null);
  assert.equal(other.hideout,null);
  const history = {offlineHideouts:(_cfg,people) => people.length ? [] : [{...player,...snapshot,at:12,scope:'room'}],offline:()=>[]};
  const off = squadNeeds({...room,state:{status:'off'}},history,'pve').peers[0];
  assert.equal(off.record.at,12);
  assert.equal(off.offline,true);
  const withdrawn = squadNeeds({...room,peerHideouts:new Map()},history,'pve').peers[0];
  assert.equal(withdrawn.hideout,null);
  assert.equal(withdrawn.record,undefined);
});

test('设施和任务各自保留带勾与普通需求，认领优先使用明确请求，禁止把旧金勾算作代带', async () => {
  const [peer] = squadNeeds(room,null,'pve').peers;
  const tasks = ['plain','fir','done','other'].map(id => ({id,name:id,objectives:[
    {id,type:'giveItem',itemIds:[itemId],count:2,foundInRaid:id==='fir'}]}));
  const base = peerNeedRows({peer, tasks, checked:['plain','fir','done'],hidden:['done'],items:new Map([[itemId,{name:'软管'}]])});
  assert.equal(base.length,4);
  assert.deepEqual(base.filter(r=>r.source==='task').map(r=>[r.label,r.known]).sort(),[['fir',false],['plain',false]]);
  const ordinary = carryRequestRecord({source:'hideout',itemId,count:1,token:'a'.repeat(12)});
  const legacy = carryRequestRecord({source:'hideout',itemId,count:4,token:'f'.repeat(12),fir:true});
  const selected = mergePeerRequests(base,[ordinary,legacy],()=>null);
  assert.equal(selected.length,4);
  const [first, second] = selected;
  assert.equal(first.missing,1);
  assert.equal(first.request.record,ordinary);
  assert.equal(second.missing,5);
  assert.equal(second.request,undefined);
  const target = 'request-'+'f'.repeat(12);
  const key = carryHelpKey('mate',target,itemId);
  const context = {self:'me',people:[{id:'me',records:new Set([key+'|1'])},{id:'mate',records:new Set()}]};
  const help = carryHelp({request:{fir:true},id:itemId,taskCounts:new Map([[target,1]])},'peer:mate',context);
  assert.equal(help.assigned,0);
  assert.deepEqual(help.edits,[]);
  assert.equal(await openSquadCarry({},peer,second),false);
  assert.deepEqual(await openSquadCarry({openSquadCarry:arg=>arg},peer,first),{peerId:'mate',itemId});
});
