'use strict';
const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

// 只往隔离配置的 IndexedDB 写入合成三角形，不访问实际地图服务。
// 第三个区块故意缺少网格信息，确认前两个上传完成仍看不到半张图。
async function prepareAtlas() {
  const db = await new Promise((resolve,reject) => {
    const open=indexedDB.open('sunmap-atlas',1);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('files');
      open.result.createObjectStore('stats',{keyPath:'key'});
    };
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  const fill = entries => new Promise((resolve,reject)=>{
    const tx=db.transaction(['files','stats'],'readwrite');
    for (const [key,data] of entries) {
      const blob=data instanceof Blob?data:new Blob([JSON.stringify(data)]);
      tx.objectStore('files').put(blob,key);
      tx.objectStore('stats').put({key,size:blob.size,at:Date.now(),used:Date.now()});
    }
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
  });
  const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
  const base='data/geometry-quality/streets/low/';
  const map='images/map-floors/streets/';
  const bounds={min:[-10,0,-10],max:[10,10,10]};
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=8;
  const bitmap=await new Promise(resolve=>canvas.toBlob(resolve));
  const texture=await hash(await bitmap.arrayBuffer());
  const entries=[
    [map+'registration.json',{floors:[{id:'first'}],xmin:-512,zmax:512,xmax:512,zmin:-512}],
    [map+'first.webp',bitmap],[map+'tiles.json',{tiles:{},levels:[]}],['texture/'+texture,bitmap],
  ];
  const sectors=[];
  for (let i=0;i<3;i++) {
    const id='s_'+i+'_0';
    const bytes=new ArrayBuffer(140);
    new Float32Array(bytes,0,9).set([-10,0,-10,10,0,-10,0,0,10]);
    new Uint16Array(bytes,60,3).set([0,1,2]);
    new Float32Array(bytes,68,12).set([1,0,0,i,0,1,0,0,0,0,1,0]);
    new Float32Array(bytes,116,6).set([...bounds.min,...bounds.max]);
    const sha256=await hash(bytes);
    const sector={id,sha256,bounds,stats:{bytes:bytes.byteLength}};
    sectors.push(sector);
    const key=base+'sectors/'+id+'.json'+sha256;
    const good={...sector,meshes:[{positionOffset:0,uvOffset:36,indexOffset:60,indexComponentType:'uint16',
      indices:3,vertices:3,instances:1,matrixOffset:68,boundsOffset:116,material:0}]};
    entries.push([key,i===2?sector:good],['mesh/'+sha256,new Blob([bytes])]);
    if (i===2) window.repairAtlas=()=>fill([[key,good]]);
  }
  entries.push([base+'manifest.json',{sectors,bounds,materials:[{tex:'test',role:'cutout'}],
    geometryQuality:{sourceManifestSha256:texture},textures:{test:{sha256:texture}}}]);
  entries.push(['data/model-quality/streets/manifest.json',{mapId:'streets',sourceManifestSha256:texture,
    variants:{medium:{textures:{test:{sourceSha256:texture,file:'medium/'+texture+'.webp',sha256:texture}}}}}]);
  await fill(entries);
}

async function run() {
  const port=await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1])||9494);
  const maps=require('../data/maps-dump.json').maps;
  const id=key=>maps.find(m=>m.detail.key===key).detail.id;
  const tasks=require('../data/quests-dump.json').tasks.filter(t=>t.maps?.includes(id('shoreline'))).map(t=>t.id);
  const profile=makeProfile('map-experience-',{
    gameMode:'pve',gameInputSetupDone:true,autoUpdateCheck:false,gameImeGuard:false,autoShowMap:false,
    goonAlert:false,minimizeToTray:false,carryReminder:false,
    quests:{carryOpen:true,checkedOnly:true,byMode:{pve:{checked:tasks}}},
  });
  let app,ev;
  try {
    const result=await launchReady({port,userData:profile.userData,logFile:profile.path('electron.log'),
      match:t=>t.url==='app://renderer/map.html'});
    app=result.app;
    ev=expr=>evaluate(result.target.webSocketDebuggerUrl,expr);
    const ready=async expr=>assert.ok(await waitFor(()=>ev(expr),15000,100),expr);
    await ready('!!window.__view && !!window.__settings');
    assert.equal(await ev('api.getConfig().then(c=>c.logsPath)'),profile.logs);
    await ev('window.el=s=>document.querySelector(s);window.v=__view;api.gotoMap({id:'+JSON.stringify(id('streets-of-tarkov'))+'})');
    await ready("v.detail?.key==='streets-of-tarkov' && !el('#rm-sat').disabled");
    await ev('('+prepareAtlas.toString()+')()');
    await ev("el('#rm-sat').click()");
    await ready("v.satellite && !!el('.atlas-canvas')?.dataset.ready");
    assert.ok(await ev("!v.tiles && getComputedStyle(v.svg).visibility==='hidden'"));
    await ev("v.setFloor('Second_Floor')");
    await ready("el('.atlas-canvas').hidden && getComputedStyle(v.svg).visibility==='hidden'");
    await ev("v.setFloor('auto');el('#rm-svg').click()");
    await ready("!v.satellite && getComputedStyle(v.svg).visibility==='visible'");
    console.log('PASS 街区透明卫星图和无影像楼层隔离抽象图');
    await ready("!!el('input[data-group=patrol]')");
    assert.ok(await ev("!el('input[data-group=patrol]').checked && !el('.tactical-segment')"));
    await ev("el('input[data-group=patrol]').click()");
    await ready("document.querySelectorAll('.tactical-segment').length===2");
    await ev("el('.map-marker[data-group=patrol]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
    await ready("!!el('#info-card .tactical-xyz') && el('#info-card').textContent.includes('节点顺序')");
    await ev("el('#info-close').click()");
    await ev("el('#rm-3d').click()");
    await ready("!!v.scene && !el('[data-retry]').hidden");
    assert.ok(await ev("v.scene.canvas.dataset.loaded==='2' && !v.scene.canvas.dataset.ready && el('#atlas-controls output').textContent.includes('缺失 1')"));
    await ev("repairAtlas().then(()=>el('[data-retry]').click())");
    await ready("v.scene?.canvas.dataset.ready==='1'");
    assert.ok(await ev("v.scene.canvas.dataset.loaded==='3' && v.scene.canvas.dataset.cached==='3' && v.scene.canvas.getContext('webgl2').getError()===0"));
    await ready("document.querySelectorAll('.tactical-segment').length===2 && [...document.querySelectorAll('.tactical-segment')].every(p=>!p.getAttribute('transform').includes('NaN'))");
    await ev("el('input[data-group=patrol]').click()");
    await ready("!el('.tactical-segment')");
    await ev("window.oldGl=v.scene.canvas.getContext('webgl2');el('#rm-svg').click()");
    await ready("!v.scene && !el('.atlas-canvas') && oldGl.isContextLost()");
    await ev("el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.ready==='1' && v.scene.canvas.dataset.cached==='3'");
    await ev("window.oldGl=v.scene.canvas.getContext('webgl2');api.gotoMap({id:"+JSON.stringify(id('shoreline'))+"})");
    await ready("v.detail?.key==='shoreline' && !v.scene && oldGl.isContextLost()");
    console.log('PASS WebGL 整图门槛、重试、IndexedDB 复用、退回 2D 和切图释放');
    await ready("!!el('.map-marker[data-group=fieldHoliday]')");
    assert.ok(await ev("v.markersOfGroup('fieldHoliday').length===v.detail.eventPoints.length && !v.markersOfGroup('fieldHoliday').some(m=>m.searchRadius)"));
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ready("!el('.map-marker[data-group=fieldHoliday]')");
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ev("if(!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()");
    await ready("document.querySelectorAll('#qcarry-body .carry-choice').length>4");
    const carry=await ev("(()=>{const b=el('#qcarry-body');const rows=[...b.querySelectorAll('.carry-choice')];const before=b.clientHeight; const max=Math.max(...rows.map(n=>n.offsetHeight));el('#qcarry-expand').click();return {before,max,full:b.clientHeight,expanded:b.classList.contains('expanded'),rows:rows.length}})()");
    console.log('本图要带',carry);
    assert.ok(carry.before>0 && carry.before<=142 && carry.expanded && carry.max<=30);
    const team=await ev("(()=>{v.setPeers([{id:'a',nick:'A'},{id:'b',nick:'B'}]);v.setQuests([{id:'task',peers:['a','b'],spots:[]}]);el('#legend-scale-reset').click();const group=el('.team-layers');const sections=group.querySelectorAll('.legend-section').length;const folded=!group.open;group.querySelector('summary').click();el('#legend-scale-reset').click();return {sections,folded,open:el('.team-layers').open}})()");
    assert.deepEqual(team,{sections:4,folded:true,open:true});
    console.log('PASS 队友图层默认收拢，重绘保留展开状态');
    await ev("api.gotoMap({id:"+JSON.stringify(id('reserve'))+"})");
    await ready("v.detail?.key==='reserve' && !!el('.map-marker[data-group=bossStay] image') && !!el('.map-marker[data-group=guardPost] circle')");
    await ev("el('.map-marker[data-group=guardPost]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
    await ready("!!el('#info-card .tactical-region') && el('#info-card').textContent.includes('侦察护卫')");
    await ev("el('input[data-group=bossStay]').click()");
    await ready("!el('.map-marker[data-group=bossStay]') && !!el('.map-marker[data-group=guardPost]')");
    console.log('PASS 2D/3D 巡逻路径、圣诞树、驻留与护卫独立开关和来源气泡');
    const item=require('../data/economy-dump.json').items.find(i=>i.name.includes('T7 热成像'));
    await ev('api.openLibrary('+JSON.stringify({tab:'items',id:item.id})+')');
    const library=await waitForTarget(port,t=>t.url.includes('library.html'));
    const lib=expr=>evaluate(library.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>lib("!!document.querySelector('.market-price')"),12000));
    const stats=await lib(`(()=>{
      const el=s=>document.querySelector(s),body=el('.detail-body');
      const amount=el('.market-price b');
      const range=document.createRange();
      range.selectNodeContents(amount);
      const lines=range.getClientRects().length;
      el('[data-period="168"]').click();
      return {lines,width:body.clientWidth,scroll:body.scrollWidth,amount:amount.textContent,
        weekly:!el('[data-chart="168"]').hidden,bars:body.querySelectorAll('.sell-row').length};
    })()`);
    console.log('T7 价格面板',stats);
    assert.ok(stats.lines===1 && stats.weekly && stats.bars>1 && stats.width===stats.scroll && stats.amount.includes('₽'));
    console.log('PASS T7 定价单行、周期切换、商人比价');
  } catch(error) {
    if (ev) console.error(await ev("JSON.stringify([document.querySelector('#atlas-notice')?.textContent,document.querySelector('#atlas-controls output')?.textContent,window.__view?.detail?.key,window.__quest?.checked?.size])").catch(()=>null));
    throw error;
  } finally {
    if (app?.alive) {app.kill();await sleep(1000);}
    profile.cleanup();
  }
}
run().catch(err=>{console.error(err);process.exitCode=1;});
