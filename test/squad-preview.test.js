'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { previewEvent, recentPush, createSquadPreview, squadMapPatch } = require('../src/squad-preview');

const at = new Date(2026,11,30,13,10,10).getTime();
const map = { id: 'shore', name: '海岸线', extra: 'local' };
const lookup = code => code === 'Shoreline' && map;
test('预选跟图不触发开局，拒绝过期、跨模式、已开局和重复事件',()=>{
  const preview={mapId:'woods',mode:'pve',until:at+900};
  const patch=(state,change={})=>squadMapPatch({...preview,...change},state,'pve',
    id=>id==='woods'&&{id,key:id},at);
  assert.deepEqual(patch({mapId:'customs'}),{mapId:'woods',mapKey:'woods',floor:'auto',
    lastMapSource:'squad',trail:[],position:null,quaternion:null,headingDeg:null,positionAt:null,lastFile:null});
  for(const state of [{raidActive:true},{preflight:{until:at+1}},{mapId:'woods'}]) assert.deepEqual(patch(state),{});
  for(const change of [{until:at},{mode:'regular'},{mapId:'unknown'}]) assert.deepEqual(patch({},change),{});
});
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

test('组队预选在清单上下或两侧避让，窗口缩小时仍保留滚动空间', async () => {
  const { previewPlacement } = await import('../renderer/common/squad-preview.js');
  assert.deepEqual(previewPlacement(1000,800,null), {left:315,top:64,width:370,maxHeight:400});
  for (const [w,h,left,top,width,height] of [
    [1280,720,200,40,880,220], [900,650,0,45,340,520], [900,590,570,48,330,510],
    [720,550,10,310,390,230], [740,500,70,44,600,270], [640,480,0,0,0,0],
  ]) {
    const carry = {left,top,width,height,right:left+width,bottom:top+height};
    const p = previewPlacement(w,h,carry);
    const right = p.left + p.width, bottom = p.top + p.maxHeight;
    assert.ok(p.width>=240 && p.maxHeight>=140);
    assert.ok(p.left>=10 && p.top>=64 && right<=w-10 && bottom<=h-10);
    assert.ok(right<=left || p.left>=carry.right || bottom<=top || p.top>=carry.bottom);
  }
});

test('预选只用地图的空地，避让工具栏、展开的左右侧栏和各缩放比例下的顶部清单', async () => {
  const { previewPlacement } = await import('../renderer/common/squad-preview.js');
  const cases = [
    // 用户 1920 宽的海关截图，左任务栏 487px，清单在地图顶部。
    [1920,1032,505,1902,92,997,907,1500,637],
    [1536,825,505,1274,93.6,791.2,610.2,1191.3,534.8],
    [1280,688,505,1262,92.6,653.2,591.4,1176.5,491.7],
    [860,516,330,631,94,482,134,726,322],
    [640,410,328,622,93,375,12,628,215],
  ];
  for (const [w,h,left,right,top,bottom,x,x2,y2] of cases) {
    const carry = {left:x,top:top+10,right:x2,bottom:y2,width:x2-x,height:y2-top-10};
    const p = previewPlacement(w,h,carry,{left,right,top,bottom});
    assert.ok(p.left >= left+10 && p.left+p.width <= right-10);
    assert.ok(p.top >= top+10 && p.top+p.maxHeight <= bottom-10);
    assert.ok(p.width >= 220 && p.maxHeight >= 140);
    assert.ok(p.left >= x2+10 || p.left+p.width <= x-10 || p.top >= y2+10);
  }
});

test('预选清单为每把候选钥匙和每件消耗品加载本地原图，保留队号和数量', async t => {
  const { mountSquadPreview } = await import('../renderer/common/squad-preview.js');
  const { backgrounds } = await import('../renderer/common/item-art-data.js');
  const ids = (await fs.readdir(path.join(__dirname,'../data/item-art')))
    .map(file=>path.basename(file,'.webp')).filter(id=>backgrounds[id]).slice(0,3);
  assert.equal(ids.length,3);
  const key = {ids:ids.slice(0,2),names:['甲','乙'],neededBy:'①'};
  const member = {name:'阿明',badge:'①',bring:{keys:[key],items:[{id:ids[2],name:'信标',count:3}]}};
  const node = tag=>({ tag,dataset:{},style:{},children:[],classList:{toggle(){}},
    setAttribute(k,v){this[k]=v;},append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;} });
  let carry, resize, move, limit, edge = 0;
  const elements = {
    'quest-carry':{getBoundingClientRect:()=>carry},
    'quest-edge':{getBoundingClientRect:()=>({right:edge})},
    'quest-panel':node('aside'),
    'map-root':{getBoundingClientRect:()=>({top:92,bottom:685,height:593}),
      style:{setProperty(k,v){limit=v;},removeProperty(){limit=null;}}},
  };
  const doc = {createElement:node,documentElement:node('html'),getElementById:id=>elements[id]};
  const mocks = { document:doc,innerWidth:1000,innerHeight:720,requestAnimationFrame:fn=>fn(),
    MutationObserver:class {constructor(fn){this.fn=fn;} observe(el){if(el===elements['quest-panel'])move=this.fn;} disconnect(){move=null;}},
    ResizeObserver:class {constructor(fn){resize=fn;} observe(){} disconnect(){resize=null;}} };
  const previous = Object.getOwnPropertyDescriptors(global);
  Object.assign(global,mocks);
  t.after(()=>{
    for (const key of Object.keys(mocks)) {
      if (previous[key]) Object.defineProperty(global,key,previous[key]);
      else delete global[key];
    }
  });
  const box = {...node('aside'),ownerDocument:doc,hidden:true};
  const show = mountSquadPreview(box,()=>({keys:[key],members:[member]}));
  const s = {gameMode:'pve',squadPreview:{id:1,until:Date.now()+600000,mode:'pve',mapId:'m',name:'海岸线'}};
  t.after(()=>show({}));
  show(s);
  const nodes = el=>[el,...(el.children||[]).flatMap(nodes)];
  const images = nodes(box).filter(el=>el.tag==='img');
  assert.deepEqual(images.map(img=>img.src),ids.map(id=>'app://data/item-art/'+id+'.webp'));
  assert.deepEqual(images.map(img=>img.alt),['甲','乙','信标']);
  assert.equal(nodes(box).find(el=>el.className==='carry-member').title,'阿明');
  assert.ok(nodes(box).some(el=>el.textContent==='×3'));
  show(s,true);
  assert.equal(nodes(box).find(el=>el.tag==='img'),images[0]);
  carry={left:260,top:102,width:480,height:400,right:740,bottom:502};
  resize();
  assert.equal(box.style.top,'102px');
  assert.ok(parseInt(box.style.left) >= carry.right + 10);
  assert.equal(limit,'423px');
  // 清单只平移，ResizeObserver 不会触发。
  edge = 390;
  carry={...carry,left:455,right:935};
  move();
  assert.equal(box.style.top,'512px');
  assert.ok(parseInt(box.style.left) >= edge + 10);
  assert.equal(nodes(box).find(el=>el.tag==='img'),images[0]);
  box.children[0].onclick();
  show(s,true);
  assert.ok(box.hidden);
  assert.equal(resize,null);
  assert.equal(move,null);
  assert.equal(limit,null);
});
