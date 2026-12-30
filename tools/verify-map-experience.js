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
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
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
    await ready("el('#atlas-confirm').open");
    await ev("el('#atlas-cancel').click()");
    assert.ok(await ev("!v.scene && v.el.dataset.base!=='3d'"));
    await ev("el('#rm-3d').click()");
    await ready("el('#atlas-confirm').open");
    await ev("el('#atlas-start').click()");
    await ready("!el('#atlas-notice').hidden && el('#atlas-notice').textContent.includes('失败')");
    assert.ok(await ev("!v.scene && !el('.atlas-model')"));
    await ev("repairAtlas().then(()=>el('#rm-3d').click())");
    await ready("el('#atlas-confirm').open");
    await ev("el('#atlas-start').click()");
    await ready("!!el('#rm-3d').dataset.ready");
    assert.ok(await ev("!v.scene && el('#atlas-notice').textContent.includes('已就绪')"));
    await ev("el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.ready==='1'");
    assert.ok(await ev("v.scene.canvas.dataset.loaded==='3' && v.scene.canvas.dataset.cached==='3' && v.scene.canvas.getContext('webgl2').getError()===0"));
    await ready("document.querySelectorAll('.tactical-segment').length===2 && [...document.querySelectorAll('.tactical-segment')].every(p=>!p.getAttribute('transform').includes('NaN'))");
    await ev("el('input[data-group=patrol]').click()");
    await ready("!el('.tactical-segment')");
    await ev("window.oldGl=v.scene.canvas.getContext('webgl2');el('#rm-svg').click()");
    await ready("!v.scene && !el('.atlas-canvas') && oldGl.isContextLost()");
    await ev("el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.ready==='1' && v.scene.canvas.dataset.cached==='3'");
    assert.ok(await ev(`(async()=>{
      const keys=v.markersOfGroup('wikiKey',true).filter(m=>m.label.includes('休息室钥匙'));
      if (!keys.length) return false;
      const [key]=keys, origin=[key.x,key.y,key.z];
      const {aligned,offsetKey}=await import('app://renderer/common/atlas-offset.js');
      const id=v.detail.id, saved=offsetKey(id,key);
      v.onMarkerClick(key);
      const panel=el('.atlas-adjust');
      panel.open=true;
      const step=panel.querySelector('select');
      const click=text=>[...panel.querySelectorAll('button')].find(b=>b.textContent===text).click();
      const preview=()=>aligned(id,key,v.atlasPreview);
      click('＋');
      if (preview().x!==key.x+.05 || localStorage.getItem(saved)) return false;
      step.value='0.1';
      step.dispatchEvent(new Event('change'));
      click('＋');
      if (preview().x!==key.x+.15) return false;
      click('取消预览');
      if (preview().x!==key.x) return false;
      click('＋');
      click('保存偏移');
      if (aligned(id,key).x!==key.x+.1 || keys.slice(1).some(k=>aligned(id,k).x!==k.x)) return false;
      click('恢复原位');
      click('＋');
      el('#info-close').click();
      return !v.atlasPreview && !localStorage.getItem(saved) && preview().x===key.x &&
        origin.every((value,i)=>value===[key.x,key.y,key.z][i]);
    })()`),'休息室钥匙微调、预览撤销、保存恢复与点位隔离');
    assert.ok(await ev(`(async()=>{
      const task=__quest.dump.tasks.find(t=>t.name==='急诊室的故事');
      const spot=task.objectives[0].spots.find(p=>p.atlasDelta);
      const {aligned,offsetKey,checkAtlasSectors}=await import('app://renderer/common/atlas-offset.js');
      // 合成三角形的区块清单与真实街区不匹配。先验证停用，再模拟切回所记录的版本。
      if (aligned(spot.map,spot)!==spot) return false;
      v.onQuestClick(task,spot);
      if (!el('#info-card .atlas-adjust').textContent.includes('待复核')) return false;
      el('#info-close').click();
      const {sector,sha256}=spot.atlasDelta.source;
      checkAtlasSectors(spot.map,[{id:sector,sha256}]);
      const initial=aligned(spot.map,spot), key=offsetKey(spot.map,spot);
      v.onQuestClick(task,spot);
      const panel=el('#info-card .atlas-adjust');
      panel.open=true;
      const click=text=>[...panel.querySelectorAll('button')].find(b=>b.textContent===text).click();
      const x=panel.querySelector('input');
      x.value='0';x.dispatchEvent(new Event('input'));
      if(aligned(spot.map,spot,v.atlasPreview).x!==spot.x || aligned(spot.map,spot).x!==initial.x) return false;
      click('保存偏移');
      if(JSON.parse(localStorage.getItem(key)).dx!==0 || aligned(spot.map,spot).x!==spot.x) return false;
      click('恢复内置校正');
      el('#info-close').click();
      return !localStorage.getItem(key) && aligned(spot.map,spot).x===initial.x && spot.x!==initial.x;
    })()`),'任务刷点内置校正、本机微调与恢复');
    console.log('PASS 3D 任务校正、预览、保存、还原和钥匙微调兼容');
    await ev("el('[data-fly]').click()");
    await ready("v.scene.flying && v.scene.frame.focal>0");
    await ready("v.scene.cleanFlight && v.overlaySvg.classList.contains('clean-flight') && !el('[data-flight-labels]').hidden");
    assert.ok(await ev("!el('.boss-area, .quest-dot, .quest-spot, .map-marker[data-group=extract_pmc]')"));
    await ev("el('[data-flight-labels]').click()");
    await ready("!v.scene.cleanFlight && !v.overlaySvg.classList.contains('clean-flight')");
    await ev("el('[data-flight-labels]').click()");
    await ev("el('[data-fly]').click()");
    await ready("!v.scene.flying && !v.scene.frame.focal");
    await ready("el('[data-flight-labels]').hidden && !v.overlaySvg.classList.contains('clean-flight')");
    await ev("el('#route-mode').value='direction';el('#route-mode').dispatchEvent(new Event('change'))");
    await ready("api.getConfig().then(c=>c.routeDisplayMode==='direction')");
    await ev("el('#route-mode').value='terrain';el('#route-mode').dispatchEvent(new Event('change'))");
    await ready("api.getConfig().then(c=>c.routeDisplayMode==='terrain')");
    await ev("window.oldGl=v.scene.canvas.getContext('webgl2');api.gotoMap({id:"+JSON.stringify(id('shoreline'))+"})");
    await ready("v.detail?.key==='shoreline' && !v.scene && oldGl.isContextLost()");
    console.log('PASS WebGL 整图门槛、重试、IndexedDB 复用、退回 2D 和切图释放');
    await ev("el('#atlas-cache').closest('details').open=true");
    await ready("el('[data-atlas=streets]')?.textContent.includes('已缓存')");
    try {
      await ev("el('[data-atlas=streets] button:last-child').click()");
      await ev("el('#app-dialog [data-action=accept]').click()");
      await ready("el('[data-atlas=streets]')?.textContent.includes('未缓存') && !el('#atlas-clear').disabled");
      await ev("repairAtlas().then(()=>el('#atlas-clear').click())");
      await ev("el('#app-dialog [data-action=accept]').click()");
      await ready("!el('#atlas-clear').disabled");
      assert.ok(await ev(`(async()=>{
        const db=await new Promise(resolve=>{const req=indexedDB.open('sunmap-atlas');req.onsuccess=()=>resolve(req.result)});
        const keys=await new Promise(resolve=>{const req=db.transaction('files').objectStore('files').getAllKeys();req.onsuccess=()=>resolve(req.result)});
        db.close();
        return keys.some(k=>k.startsWith('images/')) && !keys.some(k=>k.startsWith('mesh/') || k.startsWith('ground/') || k.startsWith('data/geometry-quality/'));
      })()`));
    } finally {
      await ev("el('#atlas-cache').closest('details').open=false");
    }
    console.log('PASS 单图与全部清理保留卫星图');
    await ready("!!el('.map-marker[data-group=fieldHoliday]')");
    assert.ok(await ev("v.markersOfGroup('fieldHoliday').length===v.detail.fieldNotes.filter(p=>p.kind==='holiday').length && v.markersOfGroup('fieldHoliday').every(m=>m.fieldSource)"));
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ready("!el('.map-marker[data-group=fieldHoliday]')");
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ev("if(!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()");
    await ready("document.querySelectorAll('#qcarry-body .carry-choice').length>4");
    const carry=await ev("(()=>{const b=el('#qcarry-body');const rows=[...b.querySelectorAll('.carry-choice')];const before=b.clientHeight; const max=Math.max(...rows.map(n=>n.offsetHeight));el('#qcarry-expand').click();return {before,max,full:b.clientHeight,expanded:b.classList.contains('expanded'),rows:rows.length}})()");
    console.log('本图要带',carry);
    assert.ok(carry.before>0 && carry.before<=142 && carry.expanded && carry.max>=50 && carry.max<90);
    const grid=await ev(`(()=>{
      const row=el('#qcarry-body .carry-choice'), before=row.offsetHeight;
      row.dispatchEvent(new PointerEvent('pointerenter'));
      const tip=el('.carry-pop[role=tooltip]'), stable=!!tip && before===row.offsetHeight;
      row.dispatchEvent(new MouseEvent('contextmenu',{cancelable:true}));
      const menu=!!el('.carry-pop.interactive .carry-actions input');
      window.document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
      return stable && menu && !!row.querySelector('img[src$="-grid.webp"]');
    })()`);
    assert.ok(grid);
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
