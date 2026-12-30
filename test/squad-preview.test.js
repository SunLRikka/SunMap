'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { previewEvent, recentPush, createSquadPreview } = require('../src/squad-preview');

const at = new Date(2026,11,30,13,10,10).getTime();
const map = { id: 'shore', name: '海岸线', extra: 'local' };
const lookup = code => code === 'Shoreline' && map;
const line = (ms, side = 'Pmc', type = 'groupMatchRaidSettings', location = 'Shoreline') =>
  '2026-12-30 13:10:10.'+String(ms).padStart(3, '0')+'|1.4|Info|push|push: ' +
  JSON.stringify({ type, raidSettings: { side, location }, group: 'discard' }, null, 2) + '\n';

test('组队只预告可解析的 PMC 地图，白名单保留地图和时间', () => {
  const latest = previewEvent('broken}\n' + line(0) + line(12),lookup,at+100);
  assert.deepEqual(latest, {at:at+12,preview:{mapId:'shore',name:'海岸线',id:at+12,until:at+600012}});
  for (const stop of [line(15,'Savage'),line(15,'Pmc',undefined,'unknown'),line(15,'Pmc','groupMatchAbort'),
      line(15,'Pmc','groupMatchWasRemoved'),line(15,'Pmc','userMatchOver')]) {
    assert.equal(previewEvent(line(12)+stop,lookup,at+100).preview,null);
  }
  assert.equal(previewEvent(line(0),lookup,at+600000),undefined);
  assert.equal(previewEvent(line(0),lookup,at-3000),undefined);
  assert.equal(previewEvent(line(0).slice(0,-4),lookup,at),undefined);
});

test('轮询忽略回放、过期和重复选图，切会话后立即隐藏，进图边界阻止迟到的通知', async () => {
  let time=at+1, dir='old', body=line(0);
  const published=[];
  const preview=createSquadPreview({context:()=>dir,lookup,now:()=>time,
    read:async()=>previewEvent(body, lookup, time),publish:value=>published.push(value?.id ?? null)});
  await preview.tick();
  body=line(2); time+=2;
  await preview.tick(); await preview.tick();
  preview.boundary({type:'matching-completed',ts:at+3});
  await preview.tick();
  body=line(4); time+=3;
  await preview.tick();
  dir='next'; await preview.tick();
  assert.deepEqual(published,[at+2,null,at+4,null]);
  body=line(7); time+=5;
  await preview.tick();
  time+=600000; await preview.tick();
  assert.deepEqual(published.slice(-2),[at+7,null]);
});

test('关闭或切档时使仍在读取的预选失效', async () => {
  let done, dir='test';
  const preview=createSquadPreview({context:()=>dir,lookup,now:()=>at,read:()=>new Promise(resolve=>{done=resolve;}),
    publish:()=>assert.fail('旧请求不应发布')});
  const old=preview.tick();
  preview.reset(); dir=null;
  done(previewEvent(line(0),lookup,at)); await old;
  await preview.tick();
});

test('只读通知尾部，截断后恢复，未变化的日志不重复解析', async t => {
  const root=path.join(__dirname,'..','test-artifacts');
  await fs.mkdir(root,{recursive:true});
  const dir=await fs.mkdtemp(path.join(root,'preview-'));
  t.after(()=>require('../tools/lib/suite').hardDelete(dir));
  const file=path.join(dir,'sample push-notifications_000.log');
  const write=async text=>{await fs.writeFile(file,text);await fs.utimes(file,new Date(at),new Date(at));};
  const cache=new Map();
  await write(line(0)+' '.repeat(200000)+'\n'+line(1));
  assert.equal((await recentPush(dir,at,lookup,cache)).at,at+1);
  assert.equal(await recentPush(dir,at,lookup,cache),undefined);
  await write(line(2));
  assert.equal((await recentPush(dir,at+2,lookup,cache)).at,at+2);
});

test('预告的共用钥匙只列一次，消耗品按队员分开',async()=>{
  const {previewLines}=await import('../renderer/common/squad-preview.js');
  const member=(name,count)=>({name,bring:{items:[{name:'信标',count}]}});
  assert.deepEqual(previewLines({keys:[{names:['甲','乙']}],members:[member('我',2),member('<队友>',3)]}),
    ['共用钥匙 · 甲 或 乙','我 · 信标 ×2','<队友> · 信标 ×3']);
  assert.deepEqual(previewLines({keys:[{names:['甲','乙'],neededBy:'②'}],members:[{...member('队友',3),badge:'②'}]}),
    ['共用钥匙 · 甲 或 乙 · 需②','②队友 · 信标 ×3']);
});
