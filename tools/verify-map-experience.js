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
    [map+'registration.json',{floors:[{id:'first'},{id:'l2'}],xmin:-512,zmax:512,xmax:512,zmin:-512}],
    [map+'first.webp',bitmap],[map+'l2.webp',bitmap],[map+'tiles.json',{tiles:{},levels:[]}],['texture/'+texture,bitmap],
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
  window.dropAtlasGround=()=>new Promise((resolve,reject)=>{
    const tx=db.transaction(['files','stats'],'readwrite');
    for(const store of ['files','stats']) tx.objectStore(store).delete('ground/streets');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
  });
}

// 用相机前方的合成点区分被勾选、被隐藏和超出范围，避免地图快照变化影响断言。
async function checkFlight() {
  const painted=()=>new Promise(resolve=>{ requestAnimationFrame(resolve); setTimeout(resolve,100); });
  const camera=v.scene.camera, start={...camera.eye}, yaw=camera.yaw;
  const distance=el('[data-flight-radius]');
  if (distance.valueAsNumber!==50 || distance.parentElement.hidden) return '默认范围';
  for (const reset of [()=>el('[data-reset]').click(),()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR'}))]) {
    camera.eye.x+=15; camera.eye.y+=20; camera.eye.z-=30;
    v.scene.rotate(40,30);
    reset();
    if (!v.scene.flying || ['x','y','z'].some(k=>camera.eye[k]!==start[k]) ||
        camera.yaw!==yaw || camera.pitch!==Math.PI/2) return '复位';
  }
  const {down,right}=v.scene.frame;
  const point=(group,d,x=0)=>({group,label:group,color:'#fff',x:start.x-down[0]*d+right[0]*x,
    y:start.y,z:start.z-down[1]*d+right[1]*x});
  const old={markerCache:v.markerCache,markerToggles:v.markerToggles,questItems:v.questItems};
  try {
    v.markerCache=[point('extract_pmc',40),point('transit',15,7),point('switch',60,-25)];
    v.setMarkerToggles({extract_pmc:true,transit:false,switch:true});
    v.setQuests([{kind:'side',label:'测试',spots:[point('spot',20,-10),point('spot',65,25)]}]);
    await painted();
    const has=group=>!!el('.map-marker[data-group="'+group+'"]');
    if (!has('extract_pmc') || has('transit') || has('switch') || document.querySelectorAll('.quest-spot').length!==1)
      return {markers:[...document.querySelectorAll('.map-marker')].map(m=>m.dataset.group),spots:document.querySelectorAll('.quest-spot').length};
    distance.value=25;
    distance.dispatchEvent(new Event('change'));
    v.setMarkerToggles({transit:true});
    await painted();
    if (has('extract_pmc') || !has('transit') || has('switch')) return '手动范围';
    el('[data-flight-labels]').click();
    await painted();
    if (!has('extract_pmc') || !has('switch') || !distance.parentElement.hidden) return '全部标注';
    el('[data-flight-labels]').click();
    return true;
  } finally { Object.assign(v,old); v.invalidate(); }
}

async function verifyQuestCard(ev,ready) {
  await ready("!!__quest.guides && !!el('#quest-list .quest-row.checked .quest-detail-btn')");
  await ev("window.rowToRead=()=>[...document.querySelectorAll('#quest-list .quest-row.checked')].find(row=>{const g=__quest.guides[row.dataset.taskId];return g?.description?.length>180 && g.guideHtml?.includes('img')});rowToRead().querySelector('.quest-detail-btn').click()");
  await ready("!!el('#qc-maximize') && !!el('#info-card .quest-description') && !!el('#info-card .qg-guide img')");
  await ready("document.body.classList.contains('hide-log-progress')");
  assert.ok(await ev("getComputedStyle(el('#qc-check[data-revoke]')).display==='none' && getComputedStyle(rowToRead().querySelector('.quest-row-done')).display==='none'"));
  await ev("el('#set-show-quest-progress').click()");
  await ready("getComputedStyle(el('#qc-check')).display!=='none' && getComputedStyle(rowToRead().querySelector('.quest-row-done')).display!=='none'");
  await ev("el('#set-show-quest-progress').click()");
  await ready("document.body.classList.contains('hide-log-progress')");
  const copied=await ev('('+testCopyName.toString()+')()');
  assert.ok(copied,'任务名称复制');
  await ev("window.sectionOf=k=>el('#info-card details[data-quest-section='+k+']');sectionOf('description').querySelector('summary').click();sectionOf('items').querySelector('summary').click()");
  await ready("['description','items'].every(k=>localStorage.getItem('sunmap.questCard.open.'+k)==='false')");
  await ev("el('#info-close').click();rowToRead().querySelector('.quest-detail-btn').click()");
  assert.ok(await ev("['description','items'].every(k=>!sectionOf(k).open)"));
  await ev("sectionOf('description').querySelector('summary').click();sectionOf('items').querySelector('summary').click();if (!el('#btn-legend').classList.contains('active')) el('#btn-legend').click()");
  await ready("el('#info-card .quest-description').clientHeight>0 && el('#info-card .qg-guide img').clientWidth>0");
  await ev("window.cardSizes=()=>['#info-card','#info-card h4','#info-card .qg-guide img'].map((sel,i)=>el(sel).getBoundingClientRect()[i===1?'height':'width']);window.beforeRead=cardSizes();el('#qc-maximize').click()");
  await ready("el('#info-card').classList.contains('quest-maximized') && el('#legend-panel').inert && !el('#quest-panel').inert && !el('#quest-carry').offsetHeight");
  const result=await ev("(()=>{const d=el('.quest-description'),r=el('#info-card').getBoundingClientRect(),p=el('#quest-panel').getBoundingClientRect(),a=el('#map-root').getBoundingClientRect();return {before:beforeRead,after:cardSizes(),unclipped:d.scrollHeight<=d.clientHeight+1,fit:r.left>=p.right && r.right<=a.right && r.bottom<=a.bottom,gap:Math.round(a.right-r.right),overflow:el('.quest-card-body').scrollWidth-el('.quest-card-body').clientWidth}})()");
  assert.ok(result.after.every((v,i)=>v>result.before[i]) && result.unclipped && result.fit && result.gap<35 && result.overflow<3, JSON.stringify(result));
  await ev("el('#qc-maximize').click()");
  await ready("!el('#legend-panel').inert && !!el('#quest-carry').offsetHeight");
  await ev("el('#qc-maximize').click();el('#btn-quests').click();el('#btn-legend').click();el('#btn-legend').click();el('#info-close').click()");
  await ready("!el('#info-card').classList.contains('quest-maximized') && el('#quest-panel').inert && el('#legend-panel').inert");
  await ev("el('#btn-quests').click();el('#btn-legend').click()");
  console.log('PASS 任务说明完整显示、需求折叠记忆、复制任务名、最大化和日志管理手动按钮');
}

async function testCopyName() {
  const prior=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  try {
    let value;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{value=text;}}});
    await el('#qc-copy-name').onclick();
    return !!value && value===el('#info-card h4').textContent;
  } finally {
    if (prior) Object.defineProperty(navigator,'clipboard',prior);
    else delete navigator.clipboard;
  }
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
    const fs = require('node:fs'), path = require('node:path');
    const log = path.join(profile.logs,'log_2026.12.31_9-10-20_1.3.0.1.48558');
    fs.mkdirSync(log,{recursive:true});
    fs.writeFileSync(path.join(log,'push-notifications_001.log'),'{}\n');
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
    await ev("v.setFloor('Third_Floor')");
    await ready("el('.atlas-canvas').hidden && getComputedStyle(v.svg).visibility==='hidden'");
    await ev("v.setFloor('auto');el('#rm-svg').click()");
    await ready("!v.satellite && getComputedStyle(v.svg).visibility==='visible'");
    console.log('PASS 街区透明卫星图和无影像楼层隔离抽象图');
    await ev(`window.patrolToggle=()=>el('input[data-group="patrol:kollontay"]')`);
    await ready("!!patrolToggle()");
    assert.ok(await ev(`!patrolToggle().checked && !el('.tactical-segment') &&
      patrolToggle().closest('[data-boss-parent="boss:kollontay"]').previousElementSibling.querySelector('input[data-group="boss:kollontay"]') &&
      !el('input[data-group=patrol]') && !patrolToggle().closest('.legend-items').textContent.includes('架枪')`));
    await ev("patrolToggle().click()");
    await ready("document.querySelectorAll('.tactical-segment').length===2");
    await ev(`el('.map-marker[data-group="patrol:kollontay"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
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
    await ev("el('#rm-3d').click()");
    await ready("el('#atlas-confirm').open");
    await ev(`(async()=>{
      await repairAtlas();
      const b=el('#rm-3d'), shape=()=>[b.offsetWidth,b.offsetHeight,el('.topbar').offsetHeight].join('/');
      window.progressSizes=[{shape:shape(),text:b.textContent}];
      window.watchProgress=new MutationObserver(()=>progressSizes.push({shape:shape(),text:b.textContent}));
      watchProgress.observe(b,{childList:true});
      el('#atlas-start').click();
    })()`);
    await ready("!!el('#rm-3d').dataset.ready");
    assert.ok(await ev("!v.scene && el('#atlas-notice').textContent.includes('已就绪')"));
    const sizes=await ev("watchProgress.disconnect();progressSizes");
    assert.ok(sizes.some(s=>/^\d+%$/.test(s.text)) && sizes.at(-1).text==='3D');
    assert.ok(sizes.every(s=>s.shape===sizes[0].shape && /^(?:3D|\d+%)$/.test(s.text)),JSON.stringify(sizes));
    await ev("el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.ready==='1'");
    assert.ok(await ev("v.scene.canvas.dataset.loaded==='3' && v.scene.canvas.dataset.cached==='3' && v.scene.canvas.getContext('webgl2').getError()===0"));
    await ready("document.querySelectorAll('.tactical-segment').length===2 && [...document.querySelectorAll('.tactical-segment')].every(p=>!p.getAttribute('transform').includes('NaN'))");
    await ev("patrolToggle().click()");
    await ready("!el('.tactical-segment')");
    await ev("window.oldGl=v.scene.canvas.getContext('webgl2');el('#rm-svg').click()");
    await ready("!v.scene && !el('.atlas-canvas') && oldGl.isContextLost()");
    await ev("el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.ready==='1' && v.scene.canvas.dataset.cached==='3'");
    await ev("el('#rm-svg').click();dropAtlasGround().then(()=>el('#rm-3d').click())");
    await ready("v.scene?.canvas.dataset.cached==='3' && !el('#atlas-confirm').open");
    console.log('PASS 3D 百分比与顶栏尺寸稳定，完整缓存和仅缺派生地形的旧缓存直接离线复用');
    await ev(`el('#rm-svg').click();window.prior=v.getViewport();
      window.chooseLevel=key=>{const sel=el('#floor-select');sel.value=key;sel.dispatchEvent(new Event('change',{bubbles:true}));};
      const pt=v.proj.project(0,0);
      v.setViewport({cx:pt.x,cy:pt.y,scale:Math.min(35,prior.scale*5),rot:.21});
      window.zoomed=v.getViewport();el('#rm-3d').click()`);
    await ready("v.scene?.frame && v.scene.ceiling<9999");
    assert.ok(await ev(`JSON.stringify(v.getViewport())===JSON.stringify(zoomed) &&
      Math.hypot(v.scene.frame.at.x,v.scene.frame.at.z)<1e-5 && Math.abs(v.scene.frame.elevation)<.5`));
    await ev("chooseLevel('first');window.firstCut=v.scene.ceiling;chooseLevel('l2')");
    await ready("v.scene.ceiling>firstCut && v.scene.ceiling<9999");
    assert.ok(await ev(`(()=>{
      const n=el('[data-ceiling]'), old=n.valueAsNumber;
      n.stepDown(); n.dispatchEvent(new Event('change'));
      if (Math.abs(v.scene.ceiling-(old-.05))>1e-5) return false;
      el('[data-section-full]').click(); if(v.scene.ceiling!==9999) return false;
      el('[data-section-reset]').click(); return v.scene.ceiling===old;
    })()`));
    await ev("el('#rm-atlas-2d').click()");
    await ready("v.el.dataset.base==='atlas2d' && !!el('.atlas-canvas[data-floor=l2]')?.dataset.ready");
    assert.ok(await ev("!v.scene && getComputedStyle(v.svg).visibility==='hidden' && el('#floor-select').value==='l2' && JSON.stringify(v.getViewport())===JSON.stringify(zoomed)"));
    await ev("chooseLevel('first')");
    await ready("!!el('.atlas-canvas[data-floor=first]')?.dataset.ready");
    await ev("el('#rm-svg').click();v.setViewport(prior);el('#rm-3d').click()");
    await ready("v.scene?.canvas.dataset.cached==='3'");
    console.log('PASS 抽象图放大切换保留中心、倍率和朝向，逐层剖切、微调、恢复及 2D 分层切换');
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
    assert.equal(await ev('('+checkFlight.toString()+')()'),true);
    await ev("el('[data-flight-labels]').click()");
    await ready("!v.scene.cleanFlight && !v.overlaySvg.classList.contains('clean-flight')");
    await ev("el('[data-flight-labels]').click()");
    await ev("el('[data-fly]').click()");
    await ready("!v.scene.flying && !v.scene.frame.focal");
    await ready("el('[data-flight-labels]').hidden && !v.overlaySvg.classList.contains('clean-flight')");
    await ev("el('#rm-svg').click();el('#rm-3d').click()");
    await ready("!!v.scene?.frame");
    await ev("el('[data-fly]').click()");
    await ready("v.scene.flying && v.scene.flightRadius===25 && el('[data-flight-radius]').valueAsNumber===25");
    await ev("el('[data-fly]').click()");
    console.log('PASS 飞行按钮和 R 复位、附近图例、任务筛选和自定义距离记忆');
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
    await ev(`(() => {
      const box=el('input[data-group=fieldHoliday]');
      if (box && !box.checked) box.click();
      const marker=v.markersOfGroup('fieldHoliday')[0];
      if (marker) {
        const floor=v.markerFloorSelection(marker);
        if (floor) v.setFloor(floor);
        const p=v.proj.project(marker.x,marker.z);
        v.setViewport({cx:p.x,cy:p.y,rot:0,scale:v.refScale*3});
      }
    })()`);
    await ready("!!el('.map-marker[data-group=fieldHoliday]')");
    assert.ok(await ev("v.markersOfGroup('fieldHoliday').length===v.detail.fieldNotes.filter(p=>p.kind==='holiday').length && v.markersOfGroup('fieldHoliday').every(m=>m.fieldSource)"));
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ready("!el('.map-marker[data-group=fieldHoliday]')");
    await ev("el('input[data-group=fieldHoliday]').click()");
    await ev("if(!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()");
    await ready("document.querySelectorAll('#qcarry-body .carry-choice').length>4");
    const carry=await ev("(()=>{const b=el('#qcarry-body');const rows=[...b.querySelectorAll('.carry-choice')];const before=b.clientHeight; const max=Math.max(...rows.map(n=>n.offsetHeight));return {before,max,expanded:b.classList.contains('expanded'),noPreview:el('#qcarry-expand').hidden,rows:rows.length}})()");
    console.log('本图要带',carry);
    assert.ok(carry.before>0 && carry.noPreview && carry.expanded && carry.max>=50);
    // carryArt 优先用无字原图或图标，只有缺图时才会落到带字的 -grid.webp。
    await ready("el('#qcarry-body .carry-choice .carry-art img')?.naturalWidth>0");
    const grid=await ev(`(()=>{
      const row=el('#qcarry-body .carry-choice'), before=row.offsetHeight;
      row.dispatchEvent(new PointerEvent('pointerenter'));
      const tip=el('.carry-pop[role=tooltip]'), stable=!!tip && before===row.offsetHeight;
      row.dispatchEvent(new MouseEvent('contextmenu',{cancelable:true}));
      const menu=!!el('.carry-pop.interactive .carry-actions input');
      window.document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
      const art=row.querySelector('.carry-art img');
      return stable && menu && !!art?.alt && art.naturalWidth>0 &&
        (art.src.startsWith('app://data/item-art/') || art.src.startsWith('app://data/item-icons/'));
    })()`);
    assert.ok(grid);
    await verifyQuestCard(ev, ready);
    const team=await ev("(()=>{v.setPeers([{id:'a',nick:'A'},{id:'b',nick:'B'}]);v.setQuests([{id:'task',peers:['a','b'],spots:[]}]);el('#legend-scale-reset').click();const group=el('.team-layers');const sections=group.querySelectorAll('.legend-section').length;const folded=!group.open;group.querySelector('summary').click();el('#legend-scale-reset').click();return {sections,folded,open:el('.team-layers').open}})()");
    // 队友任务沿用任务标记组，队友图层内只有位置、轨迹和绘图。
    assert.deepEqual(team,{sections:3,folded:true,open:true});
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
