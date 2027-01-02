'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setTimeout:wait} = require('node:timers/promises');
const crypto = require('node:crypto');
const { testIdentity } = require('../tools/lib/quest-test-identity');
const {createRoomServer} = require('../server/server');
const {RoomClient} = require('../src/room-client');
const {taskRows} = require('../src/quest-delegation');
const P = require('../server/protocol');
const task = {id:'task001', objectives:[{id:'first'},{id:'second'}]};
const id = 'captain', member = 'teammate';
const editFor = (grant, action='skip', objective='first') => ({target:member, task:task.id, objective, token:grant.token, action});

async function until(check) {
  for (let i=0; i<200; i++) {
    if (check()) return;
    await wait(15);
  }
  assert.fail('未等到 ' + String(check));
}

async function setup(t) {
  const server = createRoomServer({host:'127.0.0.1',port:0,roomSquadsJson:'',logLevel:'error',persist:false});
  const port = await new Promise(resolve=>server.start(resolve));
  const clients = [];
  t.after(async () => {
    for (const client of clients) client.destroy();
    await new Promise(resolve=>server.close(resolve));
  });
  return async (peerId, roomId='任务') => {
    const queue = [];
    const client = new RoomClient({onQuestEdit:token=>queue.push(token)});
    client.queue = queue;
    clients.push(client);
    client.config = {enabled:true, url:'127.0.0.1', port, roomId, peerId, nick:'林瞳阳'};
    client.applyConfig(client.config);
    await until(()=>client.state.status==='online');
    return client;
  };
}

function publish(client, epoch=1, hidden=[]) {
  client.delegation.setTasks([task],new Set([task.id]),new Set(),{hidden},[],{map:'woods',mode:'pve',epoch});
}

test('授权中保留整项跳过的任务，不带私有或未接任务，数量及帧大小有界', () => {
  const rows = taskRows([task,{...task,id:'other01'}],new Set([task.id]),new Set(['second']),new Set(['first']),new Set());
  assert.deepEqual(rows,[{id:task.id,done:['second'],skip:['first']}]);
  const tasks = Array.from({length:220},(_,n)=>({id:'testTask'+n,objectives:Array.from({length:65},(_,i)=>({id:'o'.repeat(40)+i}))}));
  const many = taskRows(tasks,new Set(tasks.map(t=>t.id)),new Set(tasks[0].objectives.map(o=>o.id)),new Set(),new Set());
  assert.ok(many.length>1 && many.length<200);
  assert.ok(Buffer.byteLength(JSON.stringify(many)) < P.LIMITS.FRAME_MAX-200);
  assert.equal(P.questGrant({token:'a'.repeat(32),rows:[{id:task.id,done:[{}]}]}),null);
  assert.equal(P.questGrant({token:'a'.repeat(32),rows:[{id:task.id},{id:task.id}]}),null);
});

test('普通队长仅能调参与，重名、伪造完成、非队长、跨房间及旧快照均无效', async t => {
  const join=await setup(t);
  const leader=await join(id), owner=await join(member), other=await join('third'), outsider=await join('foreign','别房');
  publish(owner);
  const current = () => leader.snapshot().questGrants?.[member];
  await until(current);
  const grant=current(), edit=editFor(grant);
  assert.equal(other.snapshot().questGrants,undefined);
  assert.equal(leader.snapshot().canEditCompletion,false);
  assert.equal(leader.delegation.request({...edit,task:'another'}),false);
  assert.equal(leader.delegation.request({...edit,action:'complete'}),false);
  for (const client of [other,outsider]) client.send({t:'quest-edit',...edit});
  leader.send({t:'quest-edit',...edit,action:'complete',signature:'a'.repeat(88)});
  owner.delegation.receiveEdit({...edit,action:'complete',id,signature:'a'.repeat(88)});
  await wait(90);
  assert.deepEqual(owner.queue,[]);
  assert.ok(leader.delegation.request(edit));
  await until(()=>owner.queue.length);
  assert.equal(owner.delegation.take(owner.queue[0]).action,'skip');
  assert.equal(owner.delegation.take(owner.queue[0]),null);
  publish(owner,1,['first']);
  owner.delegation.finish(owner.queue[0]);
  await until(()=>current()?.token!==grant.token);
  assert.deepEqual(current().rows[0].skip,['first']);
  assert.equal(leader.delegation.request(edit),false);
  leader.send({t:'quest-edit',...edit});
  await wait(50);
  assert.equal(owner.queue.length,1);
});

test('即时撤回、关闭共享、换局、队长移交和断线重进使在途操作失效', async t => {
  const join=await setup(t);
  const leader=await join(id), owner=await join(member), other=await join('third');
  publish(owner);
  const current = () => leader.snapshot().questGrants?.[member];
  await until(current);
  leader.delegation.request(editFor(current()));
  await until(()=>owner.queue.length);
  owner.applyConfig({...owner.config,allowLeaderEdits:false});
  assert.equal(owner.delegation.take(owner.queue[0]),null);
  await until(()=>!current());
  owner.applyConfig(owner.config);
  publish(owner);
  await until(current);
  leader.delegation.request(editFor(current()));
  await until(()=>owner.queue.length===2);
  publish(owner,2);
  assert.equal(owner.delegation.take(owner.queue[1]),null);
  owner.delegation.finish(owner.queue[1]);
  await until(()=>current()?.token!==owner.queue[1]);
  owner.applyConfig({...owner.config,privateQuests:true});
  await until(()=>!current());
  owner.applyConfig(owner.config);
  publish(owner);
  await until(current);
  const before=editFor(current());
  leader.routeControl('transfer','third');
  await until(()=>other.snapshot().questGrants?.[member] && !current());
  assert.equal(leader.delegation.request(before),false);
  assert.equal(other.delegation.request(before),false);
  const old=other.snapshot().questGrants[member].token;
  owner.disconnect();
  await until(()=>!other.snapshot().questGrants[member]);
  owner.connect();
  await until(()=>other.snapshot().questGrants?.[member]);
  assert.notEqual(other.snapshot().questGrants[member].token,old);
});

test('临时签名密钥验证完成、撤销、操作防篡改及指定队长身份',async t=>{
  // 用随机公钥替换隔离测试进程的信任锚，不读取开发机身份文件。
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  const binding = testIdentity(publicKey.export({type:'spki',format:'der'}).toString('base64'),id);
  for (const name of ['verifyLeaderEdit','isBoundLeader']) t.mock.method(P,name,binding[name]);
  const join=await setup(t);
  const leader=await join(id), owner=await join(member);
  leader.delegation.key=privateKey;
  publish(owner);
  const current=()=>leader.snapshot().questGrants?.[member];
  await until(current);
  assert.ok(leader.snapshot().canEditCompletion);
  const edit=editFor(current(),'complete');
  const signature=crypto.sign(null,P.editBytes(id,edit),privateKey).toString('base64');
  assert.ok(P.verifyLeaderEdit(id,edit,signature));
  for (const change of [{target:'other'},{objective:'second'},{action:'reopen'},{task:'task002'},{token:'0'.repeat(32)}]) {
    assert.equal(P.verifyLeaderEdit(id,{...edit,...change},signature),false);
  }
  assert.equal(P.verifyLeaderEdit('third',edit,signature),false);
  assert.equal(leader.delegation.request({...edit,objective:''}),false);
  for (const action of ['complete','reopen']) {
    const request=editFor(current(),action);
    assert.ok(leader.delegation.request(request));
    await until(()=>owner.queue.includes(request.token));
    assert.equal(owner.delegation.take(request.token).action,action);
    owner.delegation.finish(request.token);
    await until(()=>current()?.token!==request.token);
  }
});

test('编辑范围严格限制在指定任务、未完成子目标及获授权在线人员', async()=>{
  const {editTargets,eligiblePeers}=await import('../renderer/common/leader-quests.js');
  const done=new Set(['second']);
  assert.deepEqual(editTargets(task,{action:'pause',objective:''},done),['first']);
  assert.deepEqual(editTargets(task,{action:'skip',objective:'other'},done),[]);
  assert.deepEqual(editTargets(task,{action:'reopen',objective:'second'},done),['second']);
  assert.deepEqual(editTargets(task,{action:'complete',objective:''},done),[]);
  assert.deepEqual(editTargets(task,{action:'reopen',objective:'first'},done),[]);
  const room={status:'online',self:{id},leaderId:id,caps:['quest-edit'],peers:[{id:member}],questGrants:{[member]:{rows:[task]}}};
  assert.equal(eligiblePeers(room).length,1);
  assert.equal(eligiblePeers({...room,caps:[]}).length,0);
  assert.equal(eligiblePeers({...room,leaderId:'other'}).length,0);
  assert.equal(eligiblePeers({...room,peers:[]}).length,0);
});
