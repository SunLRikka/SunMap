'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTraderRestocks, readTimes } = require('../src/trader-restocks');
const { prapor, therapist } = require('../renderer/common/player-state').TRADER_IDS;
const start = Date.UTC(2027,0,1);
const minute = 60000;
const row = (id, delay) => ({ id, resetTime:new Date(start + delay * minute).toISOString() });
const enabled = leadMinutes => ({enabled:true,leadMinutes});

test('音效按模式保存，旧配置和仅改提醒时间保留音效，非法输入整批拒绝', t=>{
  const {manager:m,create}=setup(t);
  assert.equal(m.get('pve').volume,70);
  assert.equal(m.get('regular').traders[prapor].sound,'default');
  m.update('pve',{[prapor]:{...enabled(10),sound:'custom'}},35);
  m.update('pve',{[prapor]:enabled(5)});
  assert.equal(create().get('pve').traders[prapor].sound,'custom');
  assert.equal(m.get('regular').volume,70);
  for(const sound of ['__proto__','file:///sample.wav','',null,[]]) {
    assert.throws(()=>m.update('pve',{[prapor]:{...enabled(0),sound}},0));
  }
  for(const volume of [-1,101,1.1,'0',null]) assert.throws(()=>m.update('pve',{},volume));
  assert.equal(m.get('pve').volume,35);
  assert.equal(m.update('pve',{},0).volume,0);
  assert.equal(m.update('pve',{[prapor]:{...enabled(0),sound:'mute'}}).traders[prapor].sound,'mute');
});

function setup(t, fetchImpl = () => assert.fail('不能访问外网')) {
  const alerts=[], views=[], logs=[], settings={};
  let clock=start, saves=0;
  const create = () => {
    const manager = createTraderRestocks({ getSettings:()=>settings, now:()=>clock,
      save:()=>saves++, send:v=>views.push(v), notify:(mode,due)=>alerts.push([mode,due]),
      fetchImpl, log:msg=>logs.push(msg) });
    t.after(manager.stop);
    return manager;
  };
  return {create, manager:create(), alerts, views, logs, at:minutes=>clock=start+minutes*minute, saved:()=>saves};
}

test('只接纳有补货时间的已知商人，丢弃过期、异常、倒序与无效整批配置', t=>{
  assert.deepEqual(readTimes({traders:[row('bad',40),row(prapor,0),row(therapist,3000)]},start),{});
  const {manager:m,views,saved} = setup(t);
  assert.throws(()=>m.get('invalid'));
  for (const bad of [-1,121,0.5,NaN,'15']) assert.throws(()=>m.update('regular',{[prapor]:enabled(3),[therapist]:enabled(bad)}));
  assert.equal(m.get('regular').traders[prapor].enabled,false);
  assert.equal(saved(),0);
  assert.equal(m.accept('regular',[row(prapor,10),row(therapist,30)],start),true);
  assert.equal(m.accept('regular',[row(prapor,20)],start-5),false);
  assert.equal(m.accept('regular',[row(prapor,20)],start+2*minute),false);
  assert.equal(m.accept('regular',[row(prapor,20)],start+1),true);
  assert.equal(views.at(-1).traders[therapist].nextAt,start+30*minute);
  assert.equal(views.at(-1).traders[prapor].nextAt,start+20*minute);
});

test('提前、准点、校时和重启去重，切模式仅通知当前档案，过期不补发', t=>{
  const {manager:m,at,alerts,create}=setup(t);
  m.select('regular');
  m.update('regular',{[prapor]:enabled(5),[therapist]:enabled(0)});
  m.update('pve',{[therapist]:enabled(10)});
  m.accept('regular',[row(prapor,15),row(therapist,10)],start);
  m.accept('pve',[row(therapist,15)],start);
  at(9); m.tick();
  assert.equal(alerts.length,0);
  m.accept('regular',[row(prapor,15.1),row(therapist,80)],at(10));
  assert.deepEqual(alerts[0][1].map(t=>[t.id,t.remaining]),[[prapor,5],[therapist,0]]);
  m.stop();
  const r=create();
  r.select('regular');r.tick();
  assert.equal(alerts.length,1);
  r.select('pve');
  assert.equal(alerts.length,2);
  assert.equal(alerts[1][0],'pve');
  r.update('regular',{[therapist]:{enabled:false,leadMinutes:5}});
  at(75); r.select('regular');r.tick();
  assert.equal(alerts.length,2);
  assert.equal(r.get('regular').traders[prapor].nextAt,null);
  r.accept('regular',[row(prapor,78)],at(76));
  assert.equal(alerts.length,3);
  at(100);r.update('regular',{[therapist]:enabled(0)});
  assert.equal(alerts.length,3);
});

test('行情失效才单独同步，离线失败和重启遵守一小时限制，同模式并发合并',async t=>{
  const urls=[];
  const {manager:m,create,at,logs}=setup(t,async url=>{
    urls.push(url);
    if(urls.length===1) throw new Error('offline');
    return {ok:true,json:async()=>({data:{traders:[row(prapor,120)]}})};
  });
  await Promise.all([m.sync('pvps'),m.sync('pvps')]);
  assert.equal(urls.length,1);
  assert.match(urls[0],/pvp-season\/traders$/);
  assert.deepEqual(logs,['offline']);
  m.stop();
  const r=create();
  at(59);await r.sync('pvps');
  assert.equal(urls.length,1);
  at(60);await r.sync('pvps');
  assert.equal(r.get('pvps').traders[prapor].nextAt,start+120*minute);
  r.accept('pvps',[row(prapor,125)],at(85));
  at(123);await r.sync('pvps');
  assert.equal(urls.length,2);
});
