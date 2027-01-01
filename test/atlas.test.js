'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { atlasUrl, fetchAtlas } = require('../src/atlas-source');
const { makeProjection } = require('../src/projection');
const math = import('../renderer/common/atlas-math.js');
const tools = import('../renderer/common/map-tools.js');
const maps = require('../src/maps-data').load(require.resolve('../data/maps-dump.json')).maps;

test('图源仅开放指定地图的数据、瓦片、材质与有界分块，不转发脚本或其他域名', async () => {
  const { atlasId } = await math;
  const ids = maps.map(m=>atlasId(m.detail)).filter(Boolean);
  assert.equal(new Set(ids).size,14);
  assert.ok(ids.includes('end_of_line'));
  for (const id of ids) {
    const path = '/data/geometry-quality/'+id+'/low/manifest.json';
    assert.equal(atlasUrl(path),'https://tarkovlootmap.com'+path);
    assert.ok(atlasUrl('/data/'+id+'-atlas.json'));
  }
  assert.equal(atlasId({id:'halloween-factory',key:'factory'}),null);
  const chunk = '/api/woods-geometry/low/s_-1_2?offset=0&length=4194304&version='+'a'.repeat(64);
  assert.ok(atlasUrl(chunk));
  assert.ok(atlasUrl('/images/map-floors/reserve/tiles/first/16/2-3.webp'));
  assert.ok(atlasUrl('/images/factory-floors/first.webp'));
  for (const path of ['/data/atlas/../site.js','/site/index.html','//example.org','/data/unknown-atlas.json',
    chunk+'&token=1',chunk.replace('4194304','4194305'),chunk.slice(0,-1),'/images/factory-floors/tiles.json?x']) {
    assert.equal(atlasUrl(path),null);
  }
  let called = false;
  const denied = await fetchAtlas(new Request('app://atlas/site.js'),{fetch(){called=true;}});
  assert.equal(denied.status,403); assert.equal(called,false);
  const html = await fetchAtlas(new Request('app://atlas/data/woods-atlas.json'),{fetch(_,o){
    assert.equal(o.credentials,'omit'); assert.equal(o.redirect,'error');
    return new Response('bad',{headers:{'content-type':'text/html'}});
  }});
  assert.equal(html.status,502);
});

test('13 张图的 SVG、模型顶点与拾取坐标在旋转、俯仰和高度变化后重合', async () => {
  const { cameraFrame } = await math;
  for (const {detail} of maps) {
    const proj = makeProjection(detail);
    const center = proj.project(-18,45);
    const frame = cameraFrame({cx:center.x,cy:center.y,scale:2.7,rot:.3},proj,1200,750,{yaw:1,pitch:1.1,elevation:7});
    const p = proj.project(32,-47);
    const s = frame.screen(p.x,p.y,16);
    const q = frame.pixel(s.x,s.y,16);
    const back = proj.unproject(q.px,q.py);
    assert.ok(Math.hypot(back.x-32,back.z+47)<1e-6,detail.key);
    const sx = frame.right[0]*50-frame.right[1]*92+600;
    const sy = (frame.down[0]*50-frame.down[1]*92)*frame.cp-9*frame.ppm*frame.sp+375;
    assert.ok(Math.hypot(s.x-sx,s.y-sy)<1e-6,detail.key);
    const delta = frame.delta(-65,30);
    const moved = frame.screen(p.x+delta.x,p.y+delta.y,16);
    assert.ok(Math.hypot(moved.x-s.x+65,moved.y-s.y-30)<1e-6);
  }
});

test('模型贴图按地图、版本、原图摘要、下载内容摘要关联，只开放对应资源', async () => {
  const {textureCatalog} = await math;
  const sha='a'.repeat(64);
  const geometry={geometryQuality:{sourceManifestSha256:sha},materials:[{tex:'tree'}],textures:{tree:{sha256:sha}}};
  const tree={file:'medium/'+sha+'.webp',sourceSha256:sha,sha256:sha};
  const data={mapId:'woods',sourceManifestSha256:sha,variants:{medium:{textures:{tree}}}};
  const [mat]=textureCatalog('woods',geometry,data);
  assert.equal(mat.file,tree.file);
  assert.ok(atlasUrl('/data/model-quality/woods/'+tree.file));
  assert.ok(atlasUrl('/data/model-quality/woods/manifest.json'));
  assert.equal(atlasUrl('/data/model-quality/woods/medium/test.webp'),null);
  assert.throws(()=>textureCatalog('streets',geometry,data));
  tree.sourceSha256='b'.repeat(64);
  assert.throws(()=>textureCatalog('woods',geometry,data));
});

test('外部容器按来源和坐标筛选，排除缺失、重复和场景禁用记录',async()=>{
  const {atlasContainers,layerName}=await math;
  const item={position:{x:2,y:3,z:5},kind:'container',joinStatus:'matched',containerTpl:'a'};
  const result=atlasContainers({points:[item,item,{...item,joinStatus:'missing'},{...item,position:{x:NaN}}, {...item,sceneActive:false,position:{x:8,y:9,z:10}}],items:{a:{zh:'工具箱'}}});
  assert.deepEqual(result,[{x:2,y:3,z:5,name:'工具箱'}]);
  assert.equal(layerName(null,'Second_Floor'),'second');
  assert.equal(layerName([{id:'b1'},{id:'first'}],'Bunkers'),'b1');
});

test('卫星图与当地楼层配准，不支持的楼层保留本地图', async () => {
  const { layerName } = await math;
  const floors = ['b1','first','l2','l3','l4','l5'].map(id=>({id}));
  for (const name of ['Ground_Level','__base__',null,'一层']) assert.equal(layerName(floors,name),'first');
  assert.equal(layerName(floors,'First_Floor','interchange'),'l2');
  assert.equal(layerName(floors,'Second_Floor','interchange'),'l3');
  assert.equal(layerName(floors,'Second Level','labs'),'l2');
  assert.equal(layerName(floors,'Technical','labs'),'b1');
  assert.equal(layerName(floors,'4th Floor'),'l4');
  assert.equal(layerName(floors,'Fifth_Floor'),'l5');
  assert.equal(layerName(floors,'Bridge Roof','icebreaker'),null);
  assert.equal(layerName([{id:'first'}],'Bunkers'),null);
});

test('模型拒绝越界顶点、错位索引和恶意实例数',async()=>{
  const {checkedMesh}=await import('../renderer/common/atlas-gl.js');
  const m={positionOffset:0,vertices:3,uvOffset:36,indexOffset:60,indices:3,matrixOffset:72,instances:1};
  assert.equal(checkedMesh(m,120),4);
  assert.equal(checkedMesh({...m,indexComponentType:'uint16'},120),2);
  for (const patch of [{indexOffset:3},{positionOffset:-4},{vertices:1e20},{instances:0},{indices:1.5},{matrixOffset:76}]) {
    assert.throws(()=>checkedMesh({...m,...patch},120));
  }
});

test('Worker 合并两种位宽的索引，偏移量对齐，越界时拒绝上传',async()=>{
  const {packIndices}=await import('../renderer/common/atlas-gl.js');
  const source = Uint8Array.from({length:160},(_,i)=>i);
  const mesh={positionOffset:0,vertices:3,uvOffset:36,indexOffset:60,indices:3,matrixOffset:72,instances:1};
  const meshes = [{...mesh,indexComponentType:'uint16'},mesh];
  const bytes=packIndices(meshes,source.buffer);
  assert.equal(meshes[1].start,8);
  assert.deepEqual(bytes.slice(0,6),source.slice(60,66));
  assert.deepEqual(bytes.slice(8),source.slice(60,72));
  assert.throws(()=>packIndices([{...mesh,indexOffset:156}],source.buffer));
});

test('测距环默认十六圈，非法输入有界，非整倍数停在玩家指定终点',async()=>{
  const {ringDistances}=await tools;
  assert.deepEqual(ringDistances(),Array.from({length:16},(_,i)=>(i+1)*50));
  assert.deepEqual(ringDistances(50,133),[50,100,133]);
  assert.deepEqual(ringDistances(100,30),[30]);
  assert.equal(ringDistances(-1,Infinity).length,16);
  assert.equal(ringDistances(.0001,1e9).length,300);
});

test('雷达和主图同步测距环，重复状态不重画，关闭清空',async()=>{
  const {syncRangeRings}=await tools;
  for (const mini of [true,false]) {
    let changes=0;
    const view={mini,invalidate(){changes++;}};
    const bag={rangeRings:true,rangeStep:40,rangeMax:40};
    syncRangeRings(view,bag);
    assert.deepEqual(view.ranges,[40]);
    syncRangeRings(view,{...bag});
    assert.equal(changes,1);
    syncRangeRings(view,{...bag,rangeStep:20});
    assert.deepEqual(view.ranges,[20,40]);
    syncRangeRings(view,{...bag,rangeRings:false});
    assert.equal(view.ranges,null);
    assert.equal(changes,3);
  }
});

test('图例按组批量放大，不覆盖玩家、队友或另一组的倍率，可单独调整及恢复',async()=>{
  const {batchScales}=await tools;
  const items=['loot:bag','loose','player','peer:pos:x'].map(id=>({id}));
  const old={player:1.25,lock:3};
  const scaled=batchScales(old,items,2);
  assert.deepEqual(scaled,{...old,'loot:bag':2,loose:2});
  scaled.loose=4;
  assert.equal(scaled['loot:bag'],2);
  assert.deepEqual(batchScales(scaled,items,1),old);
});
