'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { hideoutShortages, trackedPeers, peerHideoutDemands } = require('../src/squad-hideout');
const { sanitizeHideoutNeeds } = require('../server/protocol');

const id = 'a'.repeat(24), unrecorded = 'b'.repeat(24);
const list = [
  {module:'stash',level:1,count:5},
  {module:'security',level:2,count:4},
  {module:'workbench',level:3,count:3,fir:true},
];
const index = new Map([[id, list],[unrecorded, [{module:'vents',level:1,count:2}]]]);
test('已建成不分享，带√缺口先扣，未录入与已知零库存区分，不发送库存和原始设施表', () => {
  const snapshot = hideoutShortages('pve',index,{stash:1},{[id]:{total:3,fir:1}});
  assert.deepEqual(snapshot, {mode:'pve',rows:[
    [id,'workbench',3,2,true,true],[id,'security',2,2,false,true],[unrecorded,'vents',1,2,false,false],
  ]});
  assert.equal(list[0].module,'stash');
  assert.deepEqual(sanitizeHideoutNeeds({...snapshot,inventory:{},position:{}}),snapshot);
  assert.equal(hideoutShortages('pve',index,{vents:1},{[id]:{total:12,fir:3}}),null);
  assert.equal(hideoutShortages('pve',index,{},null),null);
  assert.equal(hideoutShortages('pve',index,{}, {[id]:{total:0,fir:0}}).rows[0][5],true);
  for (const bad of [[],[...snapshot.rows[0],1],[id,'<b>',1,1,false,true],[id,'vents',1,0,false,true],
    ['fake','vents',1,1,false,false],[id,'vents',1,1,'false',false]]) {
    assert.equal(sanitizeHideoutNeeds({mode:'pve',rows:[bad]}),null);
  }
  assert.equal(sanitizeHideoutNeeds({...snapshot,mode:'all'}),null);
  assert.equal(sanitizeHideoutNeeds({mode:'pve',rows:Array(513).fill(snapshot.rows[0])}),null);
});
test('F3 只取同模式、在线、选中且共享材料的队友，无须共享任务', () => {
  const snapshot = hideoutShortages('pve',index,{stash:1},{});
  const room = {status:'online',peers:[{id:'aaaa',nick:'甲'},{id:'bbbb',nick:'乙'},{id:'cccc'}]};
  const snapshots = new Map([['aaaa',snapshot],['bbbb',{...snapshot,mode:'pvps'}]]);
  const read = (members,display={peerHideout:true}) => peerHideoutDemands(id,'pve',trackedPeers(room,members),snapshots,display);
  assert.deepEqual(read(undefined,{}),[]);
  assert.equal(read().length,2);
  assert.deepEqual(read([]),[]);
  assert.deepEqual(read(['peer:bbbb','peer:cccc']),[]);
  const [row] = read(['peer:aaaa']);
  assert.match(row.text,/甲.*Lv3/);
  assert.equal(row.category,'peerHideout');
  assert.equal(row.known,false);
  room.status='offline';
  assert.deepEqual(read(),[]);
});
