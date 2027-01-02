'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { createRoomServer } = require('../server/server');
const { RoomClient } = require('../src/room-client');
const { normalizeLocalRoute } = require('../server/protocol');

const route = { mapId:'woods', points:[{x:1,z:2},{x:5,z:7,label:'圣诞树'},{x:4,z:3,y:1,floor:'2',label:'出口'}], fixedExit:true };
async function until(fn) {
  for (let n = 0; n < 160; n++) {
    if (fn()) return;
    await wait(15);
  }
  assert.fail('未等到 ' + String(fn));
}

async function setup(t) {
  const server = createRoomServer({ host:'127.0.0.1', port:0, logLevel:'error', persist:false });
  const port = await new Promise(resolve => server.start(resolve));
  const clients = [];
  t.after(async () => {
    for (const c of clients) c.destroy();
    await new Promise(resolve => server.close(resolve));
  });
  return async (id, roomId = '路线') => {
    const c = new RoomClient();
    clients.push(c);
    c.config = { enabled:true, roomId, nick:id, peerId:id, url:'127.0.0.1', port };
    c.setMap('woods');
    c.applyConfig(c.config);
    await until(() => c.state.status === 'online');
    return c;
  };
}

test('独立路线仅当前队长可见，恢复跟随、隐私、换图和新局均撤回，不能修改全队路线', async t => {
  const join = await setup(t);
  const leader = await join('lead1'), member = await join('user2');
  const personal = {mapId:'woods',points:[{x:15,z:8},{x:22,z:3,label:'个人目标'}]};
  const read = c => c.snapshot().peers.find(p => p.id === 'user2')?.personalRoute;
  assert.ok(leader.syncRoute(route));
  await until(() => member.followedRoute('woods'));
  assert.equal(member.syncRoute(personal),false);
  member.routeControl('follow',false);
  const publish = async () => {
    assert.ok(member.syncRoute(personal));
    assert.equal(member.syncRoute(personal),false);
    await until(() => read(leader));
    assert.deepEqual(read(leader),personal);
  };
  await publish();
  const late = await join('late3');
  assert.equal(read(late),undefined);
  assert.deepEqual(late.followedRoute('woods'),route);
  member.routeControl('follow',true);
  await until(() => !read(leader));
  assert.deepEqual(member.followedRoute('woods'),route);
  member.routeControl('follow',false);
  for (const setting of [{sharePos:false},{shareQuests:false},{privateQuests:true}]) {
    await publish();
    member.applyConfig({...member.config,...setting});
    await until(() => !read(leader));
    assert.equal(member.syncRoute(personal),false);
    member.applyConfig(member.config);
  }
  await publish();
  member.newRaid();
  await until(() => !read(leader));
  await publish();
  member.setMap('customs');
  await until(() => !read(leader));
  member.setMap('woods');
  await publish();
  assert.equal(read(late),undefined);
  assert.deepEqual(late.followedRoute('woods'),route);
  assert.ok(leader.routeControl('transfer','late3'));
  await until(() => [leader,member,late].every(c => c.state.leaderId === 'late3'));
  assert.equal(read(leader),undefined);
  assert.ok(member.syncRoute(personal));
  await until(() => read(late));
  assert.equal(read(leader),undefined);
  member.connect();
  await until(() => member.state.status === 'online' && !read(late));
  assert.equal(member.state.followLeader,false);
  assert.ok(member.syncRoute(personal));
  await until(() => read(late));
  member.disconnect();
  await until(() => !read(late));
});

test('旧房间或旧队长不接收个人路线，其他成员忽略伪造路线', () => {
  const c = new RoomClient();
  c.cfg = {sharePos:true,shareQuests:true};
  c.routeReady = true;
  c.myMap = 'woods';
  c.send = () => assert.fail('不能发送个人路线');
  const leader = {id:'lead1',map:'woods',routeCap:true};
  Object.assign(c.state,{status:'online',self:{id:'user2'},leaderId:leader.id,peers:[leader],caps:['route-leader'],followLeader:false});
  assert.equal(c.syncRoute(route),false);
  c.state.caps.push('personal-route');
  assert.equal(c.syncRoute(route),false);
  leader.personalRouteCap = true;
  leader.sharing = {position:true,tasks:true};
  c.onMessage(JSON.stringify({t:'peer-route',id:leader.id,route}));
  assert.equal(leader.personalRoute,undefined);
});

test('首位成员统一管理报点和路线，迟加入、暂停跟随、换图、隐私、断线顺延及移交', async t => {
  const join = await setup(t);
  const host = await join('host1'), captain = await join('lead2');
  assert.equal(captain.syncRoute(route), false, '自动恢复不会选举');
  assert.equal(captain.routeControl('claim'), false);
  assert.equal(host.state.leaderId, host.state.hostId);
  assert.equal(host.state.leaderId, 'host1');
  const oldScope = host.state.calloutScope;
  assert.ok(oldScope);
  const callout = { id:'room-mark', name:'测试报点', map:route.mapId, ...route.points[2] };
  const add = { op:'set', callout };
  assert.equal(host.sendCallout(oldScope, add), true);
  await until(() => captain.state.callouts.length === 1);
  assert.equal(captain.routeControl('transfer','lead2'),false);
  assert.equal(host.routeControl('transfer','lead2'),true);
  await until(() => host.state.leaderId === 'lead2' && captain.state.leaderId === 'lead2');
  assert.equal(host.state.hostId, 'lead2');
  assert.equal(host.state.calloutScope,null);
  assert.ok(captain.state.calloutScope);
  assert.deepEqual(captain.state.callouts, []);
  assert.deepEqual(host.state.callouts, []);
  assert.equal(host.sendCallout(oldScope, add), false);
  assert.equal(captain.sendCallout(captain.state.calloutScope, add), true);
  await until(() => host.state.callouts[0]?.id === callout.id);
  assert.equal(captain.syncRoute(route), true);
  assert.equal(captain.syncRoute(route), false);
  await until(() => host.followedRoute('woods'));
  assert.deepEqual(host.followedRoute('woods'), route);
  assert.equal(host.followedRoute('customs'), null);
  assert.equal(captain.followedRoute('woods'), null);
  const late = await join('late3');
  assert.deepEqual(late.followedRoute('woods'), route);
  assert.deepEqual(late.state.callouts, host.state.callouts);
  const other = await join('other4','另一房间');
  assert.equal(other.state.leaderId, 'other4');
  assert.equal(other.followedRoute('woods'), null);
  assert.equal(late.routeControl('follow',false), true);
  assert.equal(late.followedRoute('woods'), null);
  assert.deepEqual(host.followedRoute('woods'), route);
  late.routeControl('follow',true);
  assert.deepEqual(late.followedRoute('woods'), route);
  for (const key of ['sharePos','shareQuests']) {
    captain.applyConfig({...captain.config,[key]:false});
    await until(() => !host.followedRoute('woods'));
    assert.equal(captain.syncRoute(route),false);
    assert.equal(host.state.leaderId,'lead2');
    captain.applyConfig(captain.config);
    assert.equal(captain.syncRoute(route),true);
    await until(() => host.followedRoute('woods'));
  }
  captain.syncRoute(route,true);
  await until(() => !late.followedRoute('woods'));
  captain.syncRoute(route);
  await until(() => late.followedRoute('woods'));
  captain.newRaid();
  await until(() => !late.followedRoute('woods'));
  captain.syncRoute(route);
  await until(() => late.followedRoute('woods'));
  captain.setMap('customs');
  await until(() => !host.followedRoute('woods'));
  assert.equal(host.state.leaderId,'lead2');
  captain.setMap('woods');
  captain.syncRoute(route);
  await until(() => host.followedRoute('woods'));
  captain.disconnect();
  await until(() => !host.followedRoute('woods'));
  assert.equal(host.routeControl('claim'),false);
  assert.equal(host.state.leaderId, 'host1');
  assert.notEqual(host.state.calloutScope,oldScope);
  assert.deepEqual(host.state.callouts, []);
  assert.equal(host.sendCallout(oldScope, add), false);
  const returned = await join('lead2');
  assert.equal(returned.state.leaderId,'host1');
  assert.equal(host.routeControl('transfer','lead2'),true);
  await until(() => returned.state.leaderId === 'lead2');
  assert.equal(returned.syncRoute(route),true);
  await until(() => late.followedRoute('woods'));
  assert.equal(returned.routeControl('transfer','late3'),true);
  await until(() => late.state.leaderId === 'late3' && host.state.leaderId === 'late3');
  assert.equal(host.followedRoute('woods'),null);
  assert.equal(returned.syncRoute(route),false);
  late.disconnect();
  await until(() => host.state.peers.every(p => p.id !== 'late3'));
  assert.equal(host.state.hostId,'host1');
  await until(() => host.state.leaderId === 'host1');
});

test('同时开启仅产生一个队长，非队长不能伪造路线、清除或移交', async t => {
  const join = await setup(t);
  const a = await join('aaaa'), b = await join('bbbb');
  a.routeControl('claim');
  b.routeControl('claim');
  await until(() => a.state.leaderId && a.state.leaderId === b.state.leaderId);
  const [owner,other] = a.state.leaderId === 'aaaa' ? [a,b] : [b,a];
  owner.syncRoute(route);
  await until(() => other.followedRoute('woods'));
  for (const msg of [{op:'set',route:null},{op:'set',route:{...route,points:route.points.slice(0,2)}},
    {op:'transfer',target:other.state.self.id},{op:'claim'}]) other.send({t:'route',...msg});
  await wait(90);
  const late = await join('cccc');
  assert.equal(late.state.leaderId,owner.state.self.id);
  assert.deepEqual(late.followedRoute('woods'),route);
  owner.syncRoute(null);
  await until(() => !late.followedRoute('woods'));
  assert.equal(late.state.leaderId,owner.state.self.id);
});

test('成员申请、撤回、队长拒绝只改变申请队列，批准移交清空队列和上一任路线', async t => {
  const join = await setup(t);
  const leader = await join('lead1'), member = await join('user2');
  assert.ok(member.state.caps.includes('leader-request'));
  assert.ok(leader.syncRoute(route));
  await until(() => member.followedRoute('woods'));
  const scope = leader.state.calloutScope;
  assert.equal(leader.routeControl('request'),false);
  assert.equal(member.routeControl('cancel'),false);
  assert.equal(member.routeControl('request'),true);
  await until(() => [leader,member].every(c => c.state.leaderRequests.includes('user2')));
  assert.equal(member.routeControl('request'),false);
  assert.equal(member.routeControl('decline','user2'),false);
  assert.equal(leader.routeControl('decline','none'),false);
  const late = await join('late3');
  assert.deepEqual(late.snapshot().leaderRequests,['user2']);
  assert.equal(late.routeControl('request'),true);
  await until(() => [leader,member,late].every(c => c.state.leaderRequests.length === 2));
  assert.equal(member.routeControl('cancel','late3'),true);
  await until(() => [leader,member,late].every(c => c.state.leaderRequests.length === 1 && c.state.leaderRequests[0] === 'late3'));
  assert.equal(leader.routeControl('decline','late3'),true);
  await until(() => [leader,member,late].every(c => !c.state.leaderRequests.length));
  assert.equal(leader.state.calloutScope,scope);
  assert.deepEqual(member.followedRoute('woods'),route);
  assert.ok(member.routeControl('request'));
  assert.ok(late.routeControl('request'));
  await until(() => leader.state.leaderRequests.length === 2);
  assert.equal(late.routeControl('transfer','user2'),false);
  assert.ok(leader.routeControl('transfer','user2'));
  await until(() => [leader,member,late].every(c => c.state.leaderId === 'user2' && c.state.hostId === 'user2'));
  for (const c of [leader,member,late]) {
    assert.deepEqual(c.state.leaderRequests,[]);
    assert.equal(c.state.squadRoute,null);
  }
  assert.equal(leader.state.calloutScope,null);
  assert.ok(member.state.calloutScope);
  assert.equal(member.routeControl('request'),false);
  assert.ok(member.routeControl('transfer','late3'));
  await until(() => [leader,member,late].every(c => c.state.leaderId === 'late3'));
});

test('申请人断线撤回，重进不自动申请，队长离开时新队长不继承待批列表', async t => {
  const join = await setup(t);
  const leader = await join('lead1'), first = await join('user2'), another = await join('late3');
  assert.ok(first.routeControl('request'));
  await until(() => leader.state.leaderRequests.includes('user2'));
  first.destroy();
  await until(() => !leader.state.leaderRequests.length && !leader.state.peers.some(p => p.id === 'user2'));
  const back = await join('user2');
  assert.deepEqual(back.snapshot().leaderRequests,[]);
  assert.ok(back.routeControl('request'));
  await until(() => another.state.leaderRequests.includes('user2'));
  leader.destroy();
  await until(() => another.state.leaderId === 'late3' && back.state.leaderId === 'late3');
  assert.deepEqual(another.snapshot().leaderRequests,[]);
  assert.deepEqual(back.snapshot().leaderRequests,[]);
  assert.equal(another.routeControl('decline','user2'),false);
});

test('旧统一队长服务端忽略申请字段与新动作，直接移交和暂停跟随仍可用', t => {
  const c = new RoomClient();
  t.after(() => c.destroy());
  const sent = [];
  c.send = msg => { sent.push(msg); return true; };
  Object.assign(c.state,{status:'online', caps:['room-leader','route-leader'],self:{id:'user2'},peers:[{id:'lead1',routeCap:true}]});
  const frame = {t:'room-route', leaderId:'lead1', leaderRequests:['user2'], squadName:'旧房间', defaultLeaderId:'lead1'};
  c.onMessage(JSON.stringify(frame));
  assert.deepEqual(c.snapshot().leaderRequests,[]);
  assert.equal(c.state.squadName,'');
  assert.equal(c.state.defaultLeaderId,null);
  for (const op of ['request','cancel','decline']) assert.equal(c.routeControl(op,'user2'),false);
  assert.equal(c.routeControl('follow',false),true);
  assert.deepEqual(sent,[]);
  c.onMessage(JSON.stringify({...frame,leaderId:'user2'}));
  assert.equal(c.routeControl('transfer','lead1'),true);
  assert.deepEqual(sent,[{t:'route',op:'transfer',target:'lead1'}]);
  c.state.caps.push('leader-request');
  c.onMessage(JSON.stringify(frame));
  assert.deepEqual(c.state.leaderRequests,['user2']);
  c.onClose(1006);
  assert.deepEqual(c.state.leaderRequests,[]);
  assert.equal(c.state.defaultLeaderId,null);
  assert.equal(c.state.squadName,'');
  assert.equal(c.routeControl('request'),false);
  c.onMessage(JSON.stringify(frame));
  assert.deepEqual(c.state.leaderRequests,[]);
});

test('无能力的旧服务端不发新帧，拒绝越界、异图和私有信息', () => {
  const client = new RoomClient();
  client.state.status = 'online';
  client.state.caps = ['quests'];
  client.send = () => assert.fail('不应发送新协议');
  assert.equal(client.routeControl('claim'),false);
  assert.equal(client.syncRoute(route),false);
  client.onMessage(JSON.stringify({t:'room-route',leaderId:'lead2',squadRoute:route}));
  assert.equal(client.state.leaderId,null);
  assert.equal(normalizeLocalRoute(route,'customs'),null);
  assert.equal(normalizeLocalRoute({...route,points:Array(129).fill(route.points[0])},'woods'),null);
  assert.deepEqual(normalizeLocalRoute({...route,private:'secret',points:route.points.map(p=>({...p,taskId:'private'}))},'woods'),route);
});

test('房间藏身处需求独立开关、更新、撤销、迟加入及断线清理', async t => {
  const join = await setup(t);
  const sender = await join('needs1'), reader = await join('needs2');
  const needs = {mode:'pve',levels:{security:1,stash:3},rows:[['a'.repeat(24),'security',2,3,true,true]]};
  assert.equal(sender.cfg.shareHideout,true);
  sender.applyConfig({...sender.config,shareHideout:false});
  assert.equal(sender.sendHideout(needs),false);
  sender.applyConfig({...sender.config,shareQuests:false,shareHideout:true});
  assert.equal(sender.sendHideout(needs),true);
  assert.equal(sender.sendHideout(needs),false);
  await until(()=>reader.peerHideouts.has('needs1'));
  const late = await join('needs3');
  await until(()=>late.peerHideouts.has('needs1'));
  assert.deepEqual(late.peerHideouts.get('needs1'),needs);
  assert.equal(JSON.stringify(late.snapshot()).includes(needs.rows[0][0]),false);
  assert.equal(sender.sendHideout({...needs,levels:{security:3},rows:[]}),true);
  await until(()=>reader.peerHideouts.get('needs1')?.levels?.security===3);
  assert.deepEqual(reader.peerHideouts.get('needs1').rows,[]);
  assert.equal(sender.sendHideout({...needs,mode:'pvps'}),true);
  await until(()=>reader.peerHideouts.get('needs1')?.mode==='pvps');
  sender.applyConfig({...sender.config,shareHideout:false});
  await until(()=>!late.peerHideouts.size && !reader.peerHideouts.size);
  sender.applyConfig({...sender.config,shareHideout:true});
  assert.equal(sender.sendHideout(needs),true);
  await until(()=>reader.peerHideouts.size);
  sender.disconnect();
  await until(()=>!reader.peerHideouts.size);
  const back = await join('needs1');
  back.applyConfig({...back.config,shareHideout:true});
  assert.equal(back.sendHideout(needs),true);
  await until(()=>reader.peerHideouts.size);
  reader.disconnect();
  assert.equal(reader.peerHideouts.size,0);
});
