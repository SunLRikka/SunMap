'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createFacilityOwners, peerFacilities } = require('../renderer/common/peer-facilities');
const { openSquadCarry } = require('../renderer/common/squad-needs');

const modules = ['workbench','heating','medstation'].map(normalizedName => ({
  normalizedName, levels:[{level:1},{level:2},{level:3}],
}));
const need = { module:'workbench', level:2, itemId:'bolt', count:3, known:true, fir:false };
const peer = { id:'teammate', name:'<队友>', levels:{ workbench:1, heating:3 },
  hideout:[{ ...need, level:3, itemId:'file', count:5, fir:true, known:false }, need] };
const read = async () => ({ mode:'pve', peers:[peer] });

test('共享等级与材料分别核算，保留缺口、总需求和没有需求的设施，不从空清单推断满级', () => {
  const { rows, levels } = peerFacilities(peer,modules);
  assert.deepEqual({...levels}, { workbench:1, heating:3, medstation:0 });
  assert.deepEqual(rows.map(r => [r.current,r.max,r.needs.length]), [[1,false,2],[3,true,0],[0,false,0]]);
  assert.deepEqual(rows[0].needs.map(n => [n.level,n.count,n.known,n.fir]),[[2,3,true,false],[3,5,false,true]]);
  assert.ok(peerFacilities({...peer,levels:{},hideout:[]},modules).rows.every(r => !r.max && r.current===0));
  assert.equal(peerFacilities({...peer,levels:{workbench:2}},modules).rows[0].needs.length,1);
  assert.equal(peer.hideout[0].level,3);
});

test('旧服无等级时只显示共享的材料，等级未知，空清单或关闭共享均不冒出本人设施', () => {
  const prev = { ...peer,levels:null };
  const { rows,levels } = peerFacilities(prev,modules);
  assert.equal(rows.length,1);
  assert.equal(rows[0].current,null);
  assert.equal(levels.workbench,null);
  assert.equal(rows[0].max,false);
  for (const hideout of [null,[]]) assert.deepEqual(peerFacilities({...prev,hideout},modules).rows,[]);
  assert.equal(peerFacilities({...peer,hideout:null},modules).rows.length,3);
});

test('非法等级按未知处理，不接收异常数量或缺少战局标志的材料', () => {
  const invalid = { levels:{workbench:'<b>3</b>'}, hideout:[{...need,count:-1},{...need,fir:null}] };
  const { rows } = peerFacilities(invalid,modules);
  assert.equal(rows[0].current,null);
  assert.equal(rows[0].needs.length,0);
});

test('只在首次加载和通知后读取，旧回包不能覆盖新模式，离线继续查看，清理后回到本人', async () => {
  const owners = createFacilityOwners();
  await owners.load('pve',read);
  owners.select(peer.id);
  await owners.load('pve',assert.fail);
  assert.equal(owners.peer,peer);
  owners.invalidate();
  let resolve;
  const delayed = owners.load('pve',() => new Promise(done => { resolve=done; }));
  owners.invalidate();
  await owners.load('pve',async () => ({mode:'pve',peers:[{...peer,offline:true}]}));
  assert.equal(owners.peer.offline,true);
  await owners.load('regular',async () => ({mode:'regular',peers:[peer]}));
  resolve(await read());
  await delayed;
  assert.equal(owners.peer,undefined);
  owners.select(peer.id);
  owners.invalidate();
  await owners.load('regular',read);
  assert.deepEqual(owners.peers,[]);
  assert.equal(owners.peer,undefined);
  await owners.load('pve',read);
  owners.select(peer.id);
  owners.invalidate();
  await owners.load('pve',async () => ({mode:'pve',peers:[]}));
  assert.equal(owners.peer,undefined);
});

const source = fs.readFileSync('renderer/library.js','utf8');
const views = source.slice(source.indexOf('function peerMaterial('),source.indexOf('function renderHideout('));

test('只读表格按升级等级显示数量，复用设施栏，战局材料禁用代带，离线可备货', async () => {
  const owners = createFacilityOwners();
  await owners.load('pve',read);
  owners.select(peer.id);
  let table, grid;
  const calls = [], status = {};
  const ctx = {
    state:{tab:'hideout',facilityOwners:owners}, peerFacilities, openSquadCarry,
    api:{ openSquadCarry: async args => { calls.push(args); return true; } },
    $:() => status, hideoutModules:()=>modules, hideoutName:mod=>mod.normalizedName, hideoutIcon:()=>'', facilityIconUrl:()=>null,
    itemById:id=>({id,name:'<材料>'}), itemIconHtml:()=>'', copyNameButton:()=>'', num:String,
    escapeHtml:v=>String(v).replaceAll('<','&lt;').replaceAll('>','&gt;'),
    queryTokens:()=>null, hideDetail(){}, bindFacilityOwner(){},
    renderList:cfg=>{table=cfg;}, mountLibraryFacilities:(...args)=>{grid=args;},
  };
  vm.runInNewContext(views,ctx);
  ctx.renderPeerHideout(peer,'');
  const html = table.rows.map(r=>table.columns.map(c=>c.cell(r)).join('')).join('');
  assert.match(html,/升至 2 级.*还缺 3.*升至 3 级.*总需 5/);
  assert.match(html,/data-squad-carry="file"[^>]* disabled/);
  assert.match(html,/data-squad-carry="bolt"[^>]*>代带/);
  assert.doesNotMatch(html,/<材料>|collection-shot|data-goal=|库存剩余/);
  assert.match(ctx.peerMaterial(need,{...peer,offline:true}),/>备货</);
  assert.equal(grid[1].heating,3);
  assert.equal(grid[3],peer.id);
  const click = id => ctx.preparePeerMaterial({dataset:{peer:peer.id,squadCarry:id}});
  await click('file');
  await click('bolt');
  owners.invalidate();
  await click('bolt');
  assert.deepEqual(calls,[{peerId:peer.id,itemId:'bolt'}]);
  assert.match(source,/if \(tab\.id === 'hideout'\) \{\s+await state\.facilityOwners\.load\(state\.collection\.mode, \(\) => api\.squadNeeds\(\)\)/);
  assert.match(source,/bindNeedOwner\(\$\('#facility-owner'\)/);
});
