'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createGround, encodeGround, groundSource, restoreGround } = require('../renderer/common/atlas-ground.js');
const { mountSatellite } = require('../renderer/common/atlas-satellite.js');

const digest = bytes => createHash('sha256').update(new Uint8Array(bytes.buffer || bytes)).digest('hex');
test('地形复用逐字节保留原有高度与阻挡，材料或区块换版、旧缓存和损坏时回退重算',async()=>{
  const manifest={bounds:{min:[1,0,3],max:[8,9,10]},sectors:[{sha256:'a'}],materials:[{sh:'terrain'}]};
  const source=await groundSource(manifest,digest);
  const grid=createGround(manifest.bounds);
  grid.floor[2]=317;
  grid.walls[6]=2;
  const blob=encodeGround(grid);
  const meta={size:blob.size,source,checksum:digest(await blob.arrayBuffer())};
  const restored=await restoreGround(meta,blob,source,digest);
  assert.deepEqual(restored,grid);
  assert.equal(restored.floor.buffer,restored.walls.buffer);
  for (const change of [{sectors:[{sha256:'b'}]}, {materials:[{sh:'roof'}]}]) {
    const newer=await groundSource({...manifest,...change},digest);
    assert.equal(await restoreGround(meta,blob,newer,digest),null);
  }
  assert.equal(await restoreGround({},blob,source,digest),null);
  assert.equal(await restoreGround(meta,blob.slice(1),source,digest),null);
  grid.floor[2]++;
  assert.equal(await restoreGround(meta,encodeGround(grid),source,digest),null);
});

test('分层图切层立即取预览，平移复用在途预览，旧图迟到即释放，同帧并发瓦片只重画一次',async t=>{
  const images=[],draws=[],paints=new Map(),errors=[];
  const noop=()=>{};
  const rect={width:800,height:600};
  let resets=0;
  const canvas={dataset:{},style:{},remove:noop,
    getContext:()=>({resetTransform:noop,clearRect:noop,setTransform:noop,fillRect:noop,
      drawImage:bitmap=>draws.push(bitmap.path),createLinearGradient:()=>({addColorStop:noop})})};
  for(const key of ['width','height']) Object.defineProperty(canvas,key,{
    get(){return this['_'+key];},set(value){resets++; this['_'+key]=value;},
  });
  const view={view:{cx:5,cy:5,scale:2,rot:0},svg:{style:{}},el:{insertBefore:noop},atlasLevels:{active:'first'},
    proj:{project:(x,z)=>({x,y:z}),unproject:(x,y)=>({x,z:y})},invalidate:()=>layer.update(rect,'')};
  class Worker {
    postMessage({action,id,path}) {
      if(action==='json') {
        const data=path.endsWith('registration.json') ? {xmin:0,zmin:0,xmax:100,zmax:100} :
          {gutter:0,levels:[{density:2,span:20}],tiles:{second:{2:['0-0','0-1','1-0','1-1']}}};
        queueMicrotask(()=>this.onmessage({data:{id,data}}));
        return;
      }
      const bitmap={path,width:40,height:40,closed:0,close(){this.closed++;}};
      images.push({path,bitmap,resolve:()=>this.onmessage({data:{id,bitmap}})});
    }
    terminate(){}
  }
  const overrides={Worker,document:{createElement:()=>canvas},devicePixelRatio:1,
    requestAnimationFrame:paint=>{paints.set(1,paint); return 1;},cancelAnimationFrame:key=>paints.delete(key)};
  for(const [key,value] of Object.entries(overrides)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
    globalThis[key]=value;
  }
  const layer=mountSatellite(view,'customs',err=>errors.push(err),noop);
  const wait=()=>new Promise(resolve=>setTimeout(resolve,10));
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  try {
    await tick(); await wait();
    assert.equal(images.length,1);
    view.atlasLevels.active='second';
    layer.update(rect,'');
    await wait();
    assert.match(images[1].path,/second\.webp$/);
    view.view.cx++;
    layer.update(rect,'');
    images[0].resolve();
    images[1].resolve();
    await tick();
    assert.equal(images[0].bitmap.closed,1);
    assert.equal(images[1].bitmap.closed,0);
    assert.equal(resets,2);
    assert.equal(draws.length,1);
    assert.equal(images.length,5);
    images.slice(2).forEach(img=>img.resolve());
    await tick();
    assert.equal(images.length,6);
    images[5].resolve();
    await tick();
    assert.equal(paints.size,1);
    paints.get(1)();
    assert.equal(draws.filter(path=>path.endsWith('/second.webp')).length,2);
    assert.equal(draws.filter(path=>path.includes('/tiles/')).length,4);
    assert.deepEqual(errors,[]);
  } finally { layer.close(); }
  assert.ok(images.every(img=>img.bitmap.closed===1));
});
