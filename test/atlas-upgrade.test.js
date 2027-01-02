'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cacheSummary, removing, recordReady, inspectCache } = require('../renderer/common/atlas-cache.js');
const { flightFrame, moveFlight, depthSpan } = require('../renderer/common/atlas-camera.js');
const { createGround, rasterize, groundHeight, encodeGround, decodeGround, drape, cell } = require('../renderer/common/atlas-ground.js');
const { terrainLeg, routeGrid } = require('../renderer/common/atlas-route.js');
const { visibleScale, previewIndices } = require('../renderer/common/atlas-lod.js');
const { alignMarker, offsetKey, validOffset } = require('../renderer/common/atlas-offset.js');
const { carryGridText, carrySupplyReport } = require('../renderer/common/carry-grid.js');

test('主图和雷达不加载旧赛季点，旧开关不能恢复图层',()=>{
  const fs=require('node:fs');
  for (const file of ['map','minimap','common/map-view']) {
    const source=fs.readFileSync(require.resolve('../renderer/'+file+'.js'),'utf8');
    assert.doesNotMatch(source,/season-(?:2|documents)\.json|setSeasonDocuments|this\.seasonDocs/);
  }
});

test('缓存按地图归属核对完整清单，清单丢块则退回部分缓存', () => {
  const records = [
    { key:'ground/a',size:10,required:['mesh/one','texture/shared'] },
    { key:'mesh/one',size:20,maps:['a'] },
    { key:'texture/shared',size:30,maps:['a','b'] },
    { key:'data/model-quality/b/manifest.json',size:40 },
    { key:'images/map-floors/a/first.webp',size:50 },
    { key:'data/a-atlas.json',size:60 },
  ];
  assert.deepEqual(cacheSummary(records), {a:{bytes:60,ready:true},b:{bytes:70,ready:false}});
  assert.equal(cacheSummary(records.filter(r=>r.key!=='mesh/one')).a.ready,false);
  const {remove,keep}=removing(records,'a');
  assert.deepEqual(remove,['ground/a','mesh/one']);
  assert.deepEqual(keep[0].maps,['b']);
  assert.deepEqual(records[2].maps,['a','b']);
  assert.deepEqual(removing(records,null).remove,records.slice(0,4).map(r=>r.key));
});

test('旧模型缺少派生地形时先离线校验，已登记但缺贴图的缓存不能直接进入 3D', () => {
  const files = [
    { key:'data/geometry-quality/a/low/manifest.json',size:1 },
    { key:'data/model-quality/a/manifest.json',size:1 },
    { key:'mesh/a',size:1,maps:['a'] },
  ];
  assert.deepEqual(cacheSummary(files).a,{bytes:3,ready:false,checkLocal:true});
  assert.equal(cacheSummary(files.slice(1)).a.checkLocal,undefined);
  files.push({ key:'ground/a',size:1,required:['mesh/a','texture/a'] });
  assert.deepEqual(cacheSummary(files).a,{bytes:4,ready:false});
  files.push({ key:'texture/a',size:1,maps:['a'] });
  assert.deepEqual(cacheSummary(files).a,{bytes:5,ready:true});
});

test('首次登记新地图前回填旧清单，清理新地图不能丢失旧地图的共享文件', async () => {
  const shared=['mesh/one','texture/shared'];
  const blob=data=>new Blob([JSON.stringify(data)]);
  const files=new Map([
    ['data/geometry-quality/a/low/manifest.json',blob({sectors:[{sha256:'one'}]})],
    ['data/model-quality/a/manifest.json',blob({variants:{medium:{textures:{floor:{sha256:'shared'}}}}})],
    ...shared.map(k=>[k,new Blob(['x'])]), ['ground/b',new Blob(['b'])]
  ]);
  const stats=new Map([...files.keys()].map(key=>[key,{key,size:1}]));
  let reads=0, listings=0, writes=0;
  function reply(value) {
    const req={result:structuredClone(value)};
    queueMicrotask(()=>req.onsuccess());
    return req;
  }
  const db={transaction(){
    const tx={objectStore(name) {
      const store=name==='stats'?stats:files;
      return { transaction:tx, getAll(){ listings++; return reply([...store.values()]); },
        get(k){ if(name==='files') reads++; return reply(store.get(k)); },
        put:r=>{ writes++; store.set(r.key,structuredClone(r)); }, delete:k=>store.delete(k) };
    }};
    setImmediate(()=>tx.oncomplete?.());
    return tx;
  }};
  const required=[...shared,'ground/b'];
  assert.equal(await recordReady(db,'b',required),true);
  assert.equal(listings,2); // 首次清单和回填后复核，不为统计容量再扫一遍。
  writes=0;
  assert.equal(await recordReady(db,'b',[...required].reverse()),true);
  assert.equal(listings,3);
  assert.equal(writes,0);
  assert.equal(await recordReady(db,'b',required.slice(1)),true);
  assert.equal(writes,1);
  assert.deepEqual(stats.get('ground/b').required,required.slice(1));
  assert.equal(reads,2);
  await inspectCache(db,'b');
  for (const key of shared) {
    assert.equal(files.has(key),true);
    assert.deepEqual(stats.get(key).maps,['a']);
  }
  assert.equal(stats.has('ground/b'),false);
});

const proj={project:(x,z)=>({x:2*x,y:-2*z}),unproject:(x,y)=>({x:x/2,z:-y/2})};
const fly=()=>({eye:{x:0,y:2,z:0},yaw:0,pitch:Math.PI/2,speed:10});
const frame=c=>flightFrame({rot:0},proj,800,600,c);

test('飞行透视前后裁切、拾取反投影与视锥边缘相交', () => {
  const f=frame(fly());
  const hit=f.pixel(320,140,8);
  const s=f.screen(hit.px,hit.py,hit.height);
  assert.ok(Math.abs(s.x-320)<1e-6 && Math.abs(s.y-140)<1e-6);
  assert.equal(f.screen(0,10,2).behind,true);
  assert.equal(visibleScale(f,[-1,0,-5,1,3,-1],99),0);
  assert.equal(visibleScale(f,[40,0,2,45,2,3],99),0);
  assert.equal(visibleScale(f,[0,4,2,1,5,3],3),0);
  assert.ok(visibleScale(f,[-5,0,-1,5,4,10],99)>0);
  assert.equal(visibleScale(f,[-1,0,3600,1,3,3700],99),0);
});

test('飞行 WASD 和升降正反相消，斜飞限速，后台恢复不瞬移', () => {
  const c=fly(),f=frame(c);
  const move=(...keys)=>moveFlight(c,f,new Set(keys),.1);
  move('KeyW'); assert.ok(c.eye.z>0);
  move('KeyS'); move('KeyD'); move('KeyA'); move('KeyQ'); move('Space'); move('KeyE'); move('ShiftLeft');
  assert.deepEqual(c.eye,{x:0,y:2,z:0});
  moveFlight(c,f,new Set(['KeyW','KeyA']),20);
  assert.ok(Math.abs(Math.hypot(c.eye.x,c.eye.z)-1)<1e-8);
});

test('两次重排之间的 SVG 合成和旋转、缩放后的地面投影保持一致',()=>{
  const {cameraFrame}=require('../renderer/common/atlas-math.js');
  const {overlayTransform}=require('../renderer/common/atlas-camera.js');
  const a=cameraFrame({cx:10,cy:15,scale:2,rot:.2},proj,900,600,{pitch:.7});
  const b=cameraFrame({cx:-4,cy:23,scale:4,rot:.4},proj,900,600,{pitch:.3});
  const [xx,xy,yx,yy,dx,dy]=overlayTransform(a,b).slice(7,-1).split(',').map(Number);
  const p=a.screen(43,32,0), next=b.screen(43,32,0);
  assert.ok(Math.abs(xx*p.x+yx*p.y+dx-next.x)<1e-6);
  assert.ok(Math.abs(xy*p.x+yy*p.y+dy-next.y)<1e-6);
  assert.equal(overlayTransform(a,frame(fly())),'');
});

test('正交深度按包围盒收紧，不裁掉最远角或移动后视野内的区块', () => {
  const f={at:{x:0,z:0},down:[0,2],right:[2,0],ppm:2,elevation:0,cp:.8,sp:.6,width:40,height:40};
  const box={min:[-10,-5,-12],max:[10,10,32]};
  assert.ok(depthSpan(box,f)>27 && depthSpan(box,f)<32);
  assert.equal(visibleScale(f,[12,0,0,20,1,1],99),0);
  assert.equal(visibleScale(f,[-18,0,0,-9,1,1],99),2);
  f.at.z=200;
  assert.ok(depthSpan(box,f)>130);
});

test('植被预览索引不改变原始几何与地形', () => {
  const buffer=new ArrayBuffer(600);
  new Uint16Array(buffer,48,240).set(Array.from({length:240},(_,i)=>i%3));
  const tree={vertices:3,positionOffset:0,width:2,indexOffset:48,indices:240,span:2};
  const land={...tree}, full=new Uint8Array(buffer,48,480).slice();
  const bytes=previewIndices([tree,land],buffer,full,[{shader:'SpeedTree'},{shader:'terrain'}]);
  assert.deepEqual(bytes.slice(0,480),full);
  assert.equal(tree.previewCount,0);
  assert.equal(land.previewCount,undefined);
});

const grid=()=>createGround({min:[0,0,0],max:[8,8,8]});
test('三角形经实例矩阵贴地、边界加密、透明树冠不抬高地面，网格离线往返',async()=>{
  const g=grid(),buf=new ArrayBuffer(116);
  new Float32Array(buf,0,9).set([0,0,0,8,4,0,0,0,8]);
  new Uint16Array(buf,36,3).set([0,1,2]);
  new Float32Array(buf,44,12).set([1,0,0,0,0,1,0,1,0,0,1,0]);
  new Float32Array(buf,92,6).set([0,1,0,8,5,8]);
  const mesh={width:2,indexOffset:36,positionOffset:0,indices:3,vertices:3,instances:1,matrixOffset:44,boundsOffset:92};
  rasterize(g,buf,[mesh],[{shader:'terrain'}]);
  assert.equal(groundHeight(g,2,1,10),2);
  assert.equal(groundHeight(g,8,8,10),10);
  assert.equal(groundHeight(g,-50,0,10),10);
  const points=drape(g,[[0,0],[6,0],[0,6]],10);
  assert.ok(points.length>3);
  assert.equal(points[3][2],2.5);
  new Float32Array(buf,44,12)[7]=9;
  rasterize(g,buf,[mesh],[{shader:'Nature/SpeedTree'}]);
  assert.equal(groundHeight(g,2,1),2);
  assert.deepEqual(await decodeGround(encodeGround(g)),g);
  assert.equal(await decodeGround(new Blob(['incomplete'])),null);
});

test('顺路按高度与墙体绕行，保留起终点，断路、未知楼层及超预算时不伪造路径',()=>{
  const a={x:1,y:0,z:4},b={x:7,y:0,z:4};
  for (const kind of ['wall','slope']) {
    const g=grid(); g.floor.fill(0);
    for(let z=1;z<7;z+=.5) {
      const i=cell(g,4,z);
      if(kind==='wall') g.walls[i]=1;
      else g.floor[i]=350;
    }
    const path=terrainLeg(g,a,b);
    assert.equal(path[0],a); assert.equal(path.at(-1),b);
    assert.ok(path.some(p=>p.z<1 || p.z>=7));
    assert.equal(terrainLeg(g,a,{...b,y:10}),null);
    assert.equal(terrainLeg(g,a,b,1),null);
  }
  const g=grid(); g.floor.fill(0);
  for(let z=0;z<=8;z+=.5) g.walls[cell(g,4,z)]=1;
  assert.equal(terrainLeg(g,a,b),null);
  assert.equal(terrainLeg(null,a,b),null);
});

test('没有 3D 文件时仍绕过已知雷区，不从对角穿墙或凭空放大危险点',()=>{
  const a={x:0,z:0}, b={x:8,z:0};
  const hazard={outline:[{x:3,z:-2},{x:5,z:-2},{x:5,z:2},{x:3,z:2}]};
  const g=routeGrid(null,[hazard],[a,b]);
  assert.ok(terrainLeg(g,a,b).some(p=>Math.abs(p.z)>=2));
  assert.equal(terrainLeg(g,a,{x:4,z:0}),null);
  assert.equal(routeGrid(null,[{position:b}],[a,b]),null);
  const isolated=grid(); isolated.floor.fill(0);
  isolated.walls[1]=isolated.walls[isolated.w]=1;
  assert.equal(terrainLeg(isolated,a,{x:1,z:1}),null);
});

test('3D 微调隔离地图、点位及版本，原坐标冻结时仍可应用，实测树不可编辑',()=>{
  const marker=Object.freeze({group:'wikiKey',sourceId:'k',x:1,y:2,z:3});
  assert.notEqual(offsetKey('a',marker),offsetKey('b',marker));
  assert.notEqual(offsetKey('a',marker),offsetKey('a',{...marker,z:4}));
  assert.equal(offsetKey('a',{...marker,group:'fieldHoliday'}),null);
  assert.equal(offsetKey('a',{...marker,group:'lock'}),null);
  assert.equal(alignMarker(marker,{x:.2,y:1,z:-.5}).z,2.5);
  assert.equal(alignMarker(marker,null),marker);
  assert.equal(validOffset({x:Infinity,y:0,z:0}),false);
  assert.equal(marker.z,3);
});

test('携带格悬浮只显示备选钥匙和数量，详情保留成员、任务和各自的跳蚤门槛',()=>{
  const text=carryGridText({names:['甲','乙'],required:2,who:['队友'],alt:2,tasks:['任务一','任务二']});
  assert.equal(text.title, '甲 或 乙 ×2');
  assert.equal(text.details, '甲 或 乙 ×2\n需要 · 队友\n任选一种，共 2 种');
  assert.equal(text.tasks, '任务一、任务二');
  const report=carrySupplyReport([{name:'甲',flea:'跳蚤 15 级'}, {name:'乙',flea:'跳蚤 25 级'}],2);
  assert.match(report.summary, /甲\n跳蚤 15 级[\s\S]*乙\n跳蚤 25 级/);
  assert.match(carrySupplyReport([{name:'甲'}],1).summary,/未收录/);
});
