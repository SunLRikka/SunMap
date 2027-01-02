'use strict';

const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

// 在隔离实例里对照原始建筑和锁房层。新版 SVG 若自行补回了活动房，应从本地清单剔除。
function auditCabins() {
  const v = window.__view, svg = v.baseSvg;
  const marker = v.markersOfGroup('wikiKey', true).find(m => m.sourceId === 'wiki:6acf125b28795a91065d9201');
  const p = svg.createSVGPoint();
  const result = { counts: [], hit: [], overlap: [] };
  for (const floor of [v.baseLayer, 'Second_Floor']) {
    v.setFloor(floor);
    const all = [...svg.querySelectorAll('[data-local-plan] [data-cabin]')];
    const current = el => getComputedStyle(el).display !== 'none' && !el.hasAttribute('data-floor-context');
    const visible = all.filter(el => current(el.parentNode));
    result.counts.push(visible.length);
    const existing = [...svg.querySelectorAll('#Buildings *,#Buildings-1 *,#Buildings-2 *,[data-lock-plan] path,#Customs_Warehouse_Interiors *')]
      .filter(el => el.isPointInFill && el.getAttribute('fill') !== 'none' &&
        current(el.closest('svg > g')))
      .map(el => [el, el.getScreenCTM().inverse()]);
    for (const shape of visible) {
      const id = shape.getAttribute('data-cabin');
      p.x = marker.x; p.y = marker.z;
      if (shape.isPointInFill(p)) result.hit.push(id);
      const [a,b,,c] = shape.getAttribute('d').slice(1,-1).split('L').map(pair=>pair.split(',').map(Number));
      const matrix = shape.getScreenCTM();
      let covered = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const q = k => a[k] + (b[k]-a[k])*(i+.5)/5 + (c[k]-a[k])*(j+.5)/5;
        p.x = q(0); p.y = q(1);
        const point = p.matrixTransform(matrix);
        if (existing.some(([el,inverse]) => el.isPointInFill(point.matrixTransform(inverse)))) covered++;
      }
      if (covered >= 5) result.overlap.push(id);
    }
  }
  v.setFloor(v.baseLayer);
  return result;
}

async function verifyStatusBar(ev, ready) {
  assert.ok(await ev(`(() => {
    const rect = s => el(s).getBoundingClientRect();
    const mid = s => rect(s).top + rect(s).height/2;
    return !el('#st-exfil') && el('#st-role').textContent.includes('本局角色') &&
      Math.abs(rect('.status-primary').left + rect('.status-primary').right -
        rect('.statusbar').left - rect('.statusbar').right) < 2 &&
      el('.statusbar').scrollWidth <= el('.statusbar').clientWidth &&
      ['mode','log','shot'].every(id => el('#st-'+id).closest('.status-location')) &&
      Math.abs(mid('#st-role')-mid('#st-goon')) < 1 && el('#st-source').textContent.includes('地图来源') &&
      Math.abs(rect('.statusbar').right-rect('.status-location').right-14) < 1;
  })()`));
  for (const [button, target] of [['st-mode','set-mode-title'],['st-log','set-logs'],['st-shot','set-shots']]) {
    await ev(`(() => {
      const card = el('#${target}').closest('.settings-card');
      if (!card.classList.contains('collapsed')) card.querySelector('h3').click();
      el('#${button}').click();
    })()`);
    await ready(`el('#settings-dialog').open && document.activeElement===el('#${target}') &&
      !document.activeElement.closest('.collapsed') && document.activeElement.getClientRects().length`);
    if (button === 'st-mode') {
      assert.ok(await ev(`(() => {
        const mode = el('#set-mode-bar'), title = mode.querySelector(':scope > h3.sec-toggle');
        if (!title || Math.abs(title.getBoundingClientRect().right-mode.getBoundingClientRect().right)>20) return false;
        title.click();
        const folded = title.getClientRects().length && !mode.querySelector('.mode-switch').getClientRects().length;
        title.click();
        const resets = [...el('#settings-dialog').querySelectorAll('.settings-card-reset')];
        return folded && resets.length>0 && resets.every(button => {
          const card = button.parentElement;
          if (!card.matches('.settings-card')) return false;
          const header = card.querySelector(':scope > h3.sec-toggle');
          if (!header) return false;
          const open = !card.classList.contains('collapsed');
          if (open) header.click();
          const hidden = getComputedStyle(button).display === 'none';
          if (open) header.click();
          return hidden;
        });
      })()`));
    }
    await ev("el('#settings-dialog').close()");
  }
  await ev("el('#raid-role').value='scav'; el('#raid-role').dispatchEvent(new Event('change'))");
  await ready("el('#st-role-value').textContent==='Scav' && el('#st-role-value').dataset.role==='scav' && el('#st-role-auto').ariaPressed==='true' && !el('#st-mode-value').textContent.includes('Scav')");
  await ev("el('#st-role-auto').click()");
  await ready("el('#st-role-auto').ariaPressed==='false' && el('#st-role-value').textContent==='Scav'");
  await ev("el('#st-role-auto').click()");
  await ready("el('#st-role-auto').ariaPressed==='true' && !!el('#st-role-value').textContent");
  async function synced(key, value) {
    const top = "el('#"+key+"-auto')", bottom = "el('#st-"+key+"-auto')";
    await ready(top+".ariaPressed==='"+value+"' && "+bottom+".ariaPressed==='"+value+"' && "+top+".title==="+bottom+".title");
  }
  assert.equal(await ev("el('#auto-squad-map').checked || !!el('#map-select option[value=auto]')"),false);
  await ev("el('#map-auto').click()");
  await synced('map',false);
  await ev("el('#st-map-auto').click()");
  await synced('map',true);
  assert.equal(await ev("el('#auto-squad-map').checked"),false);
  await ev("el('#auto-squad-map').click()");
  await ready("el('#map-auto').title.includes('组队预选')");
  await ev("el('#auto-squad-map').click()");
  await ready("!el('#map-auto').title.includes('组队预选')");
  await ev("el('#st-floor').click()");
  await ready("!el('#floor-choice-list').hidden && document.activeElement===el('#floor-select')");
  await ev("el('#floor-choice-list [data-value=Second_Floor]').click()");
  await ready("el('#floor-choice-list').hidden && v.floor==='Second_Floor' && el('#floor-select').value===v.floor");
  await synced('floor',true);
  assert.equal(await ev("el('#st-floor-value').textContent"), '2楼');
  await ev("el('#st-floor-auto').click()");
  await synced('floor',false);
  await ev("el('#floor-auto').click()");
  await synced('floor',true);
  await ready("v.floor==='auto' && el('#st-floor-value').textContent==='1楼' && el('#floor-select').value===v.baseLayer");
  console.log('PASS 底栏对齐、设置定位、折叠内恢复默认、角色与楼层手动切换和自动标签');
}

async function verifyEndOfLine(ev, ready) {
  await ev(`el('#st-map').click()`);
  await ready(`!el('#map-choice-list').hidden`);
  assert.equal(await ev(`(() => {
    const options = [...el('#map-select').options].filter(o => o.dataset.name === '末路');
    if (options.length !== 1) return false;
    const row = [...el('#map-choice-list').children].find(el => el.dataset.value === options[0].value);
    if (!row || !row.textContent.includes('末路')) return false;
    row.click();
    return true;
  })()`), true);
  await ready(`v.detail.key==='endofline' && v.baseSvg?.querySelector('#Upper_Helix') && el('#map-select').value===v.detail.id`);
  const floors = ['Ground_Level','Service_Level','Second_Floor','Third_Floor','Lower_Helix','Fourth_Floor','Upper_Helix','Fifth_Floor'];
  const choices = `[...el('#floor-select').options].map(o=>o.value)`;
  assert.deepEqual(await ev(choices), floors);
  assert.ok(await ev(`[...el('#floor-select').options].every(o=>!o.textContent.includes('其他楼层'))`));
  assert.deepEqual(await ev(`(() => {
    const sel = el('#floor-select');
    const select = key => { sel.value = key; sel.dispatchEvent(new Event('change',{bubbles:true})); };
    const shown = [...sel.options].map(o => {
      select(o.value);
      return [...v.baseSvg.children].filter(g=>g.localName==='g' && getComputedStyle(g).display!=='none' &&
        g.getBBox().width>0 && g.getBBox().height>0).map(g=>g.id).join(',');
    });
    select(v.baseLayer);
    return shown;
  })()`), floors);
  assert.ok(await ev(`!el('#rm-atlas-2d').hidden && !el('#rm-3d').hidden`));
  // 只截取隔离实例发给加载线程的首次请求。离线验收不应为验证入口再次下载整套模型。
  await ev(`window.endRequests = []; window.endPost = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (msg,...args) {
      if (msg.map !== 'end_of_line' || !['manifest','json'].includes(msg.action))
        return window.endPost.call(this,msg,...args);
      endRequests.push([msg.action, msg.path || '']);
      if (msg.action==='manifest') queueMicrotask(()=>this.onmessage?.({data:{id:msg.id,error:'离线验收已截停'}}));
    }`);
  try {
    await ev(`el('#rm-atlas-2d').click()`);
    await ready(`v.atlasLevels?.items.length===11 && v.satellite && endRequests.length===1`);
    assert.deepEqual(await ev(choices), ['b5','b4','b3','b2','b1','first','l2','l3','l4','l5','l6']);
    assert.deepEqual(await ev('endRequests[0]'), ['json','images/map-floors/end_of_line/registration.json']);
    await ev(`el('#rm-svg').click()`);
    await ready(`!v.atlasLevels && !v.satellite && v.baseSvg?.querySelector('#Upper_Helix')`);
    assert.deepEqual(await ev(choices), floors);
    await ev(`el('#rm-3d').click()`);
    await ready(`el('#atlas-confirm').open`);
    assert.match(await ev(`el('#atlas-estimate').textContent`), /末路.*28 个区块/);
    await ev(`el('#atlas-start').click()`);
    await ready(`endRequests.some(([action])=>action==='manifest')`);
    assert.equal(await ev('!!v.scene'),false);
  } finally {
    await ev('Worker.prototype.postMessage = window.endPost; delete window.endPost; delete window.endRequests;');
  }
  console.log('PASS 末路下拉切图、8 个矢量楼层、11 层分层图与 28 区块 3D 加载入口');
}

async function run() {
  const profile = makeProfile('atlas-', { gameInputSetupDone:true, gameImeGuard:false,
    miniVisible:false, autoShowMap:false, autoUpdateCheck:false, goonAlert:false, minimizeToTray:false });
  const live = process.argv.includes('--live-atlas');
  let app, ev;
  try {
    const port = Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 9488;
    const result = await launchReady({ port:await nextFreePort(port),userData:profile.userData,
      logFile:profile.path('electron.log'), match:t=>t.url==='app://renderer/map.html' });
    app = result.app;
    ev = expr => evaluate(result.target.webSocketDebuggerUrl,expr);
    const ready = async (expr,ms=12000) => assert.ok(await waitFor(async()=>!!await ev(expr),ms,100),expr);
    await ready('!!window.__settings');
    assert.equal(await ev('api.getConfig().then(c=>c.logsPath)'),profile.logs);
    const woods = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='woods').detail.id;
    await ev('api.gotoMap({id:'+JSON.stringify(woods)+'})');
    await ready('window.__view?.detail?.key==="woods"');
    await ev("window.el=s=>document.querySelector(s);window.v=__view;window.tap=(button,type,x=0,y=0,buttons=0)=>{const r=v.el.getBoundingClientRect();v.el.dispatchEvent(new MouseEvent(type,{button,buttons,clientX:r.left+r.width/2+x,clientY:r.top+r.height/2+y,bubbles:true}))};window.hit=()=>{tap(0,'mousedown',20);tap(0,'mouseup',20)}");
    assert.equal(await ev("!!el('.atlas-canvas') || !!el('#range-rings')"),false);
    await ev("v.setPlayer({x:-45,y:0,z:-45});el('#btn-measure').click();hit()");
    assert.equal(await ev("v.measurePoints.length === 2 && v.measurePoints[0].x === -45"),true);
    await ev("el('#ruler-mode').value='manual';el('#ruler-mode').dispatchEvent(new Event('change'));hit()");
    assert.equal(await ev("v.measurePoints.length"),1);
    await ev("hit();v.setMeasureMode(false);tap(2,'mousedown');tap(2,'mouseup');el('#btn-map-callout').click();hit()");
    assert.equal(await ev("el('#callout-dialog').open"),true);
    await ev("el('#callout-name').value='显卡房';el('#callout-save').click()");
    await ready(`el('#legend-body [data-group="callout"]')?.checked && el('.map-marker[data-group="callout"] text')?.textContent==='显卡房'`);
    await ev(`el('#legend-body [data-group="callout"]').click()`);
    await ready(`!el('.map-marker[data-group="callout"]')`);
    await ev(`el('#legend-body [data-group="callout"]').click()`);
    await ready(`el('.map-marker[data-group="callout"] text')?.textContent==='显卡房'`);
    await ev("el('#legend-scale-all').click()");
    assert.equal(await ev("v.markerGroupScale('fieldHoliday')"),2);
    await ev("el('#legend-scale-reset').click();el('#btn-settings').click()");
    await ready("el('#settings-dialog').open");
    assert.equal(await ev("el('#set-machine-gun-normal').checked"),true);
    await ev("el('#set-machine-gun-normal').click()");
    await ready("v.machineGunNormal===false");
    await ev("el('#set-machine-gun-normal').click()");
    await ready("v.machineGunNormal===true");
    await ev("el('[data-settings-page=map]').click();el('[data-scene=radar]').click();el('#set-range-rings').click()");
    await ready("!el('.sp-map').hidden && el('#sp-range-rings')?.querySelectorAll('circle').length===16");
    await ev("window.rangeValue=(id,n)=>{const input=el('#set-range-'+id);input.value=n;input.dispatchEvent(new Event('input',{bubbles:true}))};rangeValue('step',100);rangeValue('max',330)");
    assert.equal(await ev("el('#sp-range-rings').querySelectorAll('circle').length"),4);
    assert.equal(await ev("el('#sp-range-rings circle:last-of-type').getAttribute('r')"),'330');
    await ev("rangeValue('step',50);rangeValue('max',800);el('#settings-dialog').close()");
    assert.equal(await ev("v.markerGroupScale('fieldHoliday')"),1);
    await ready("v.ranges?.length===16");
    await ev("v.setPlayer({x:-45,y:0,z:-45})");
    await ready("el('#range-rings')?.querySelectorAll('circle').length===16");
    await ev("el('#rm-3d').click();el('#rm-svg').click()");
    await sleep(250);
    assert.equal(await ev("!!v.scene || !!el('.atlas-canvas')"),false);
    console.log('PASS 2D、测距环、尺子、地名、批量倍率及快速切换');
    if (!live) {
      const customs = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='customs').detail.id;
      await ev('api.gotoMap({id:'+JSON.stringify(customs)+'})');
      await ready('v.detail.key==="customs" && v.baseSvg?.querySelector("[data-local-plan] [data-railcars]")');
      assert.equal(await ev(`v.baseSvg.querySelector('[data-railcars]').getAttribute('d').split('Z').length-1`),36);
      assert.deepEqual(await ev('('+auditCabins.toString()+')()'), { counts:[11,1], hit:['16:2719'], overlap:[] });
      await ev("v.setFloor(v.baseLayer);v.setMarkerToggles({label:true,labelUpper:true,weapon:true})");
      await ready("v.markersOfGroup('label').filter(m=>/^[3467]号仓库$/.test(m.label) && v.floorForMarker(m)===v.baseLayer).length===4");
      assert.equal(await ev("v.markersOfGroup('label').some(m=>m.label==='主播房' && v.floorForMarker(m)==='Second_Floor')"),true);
      console.log('PASS 海关活动房分层与去重、Tarcone 钥匙落位、仓库楼层、车厢、自定义地名及机枪设置');
      await verifyStatusBar(ev,ready);
      await verifyEndOfLine(ev,ready);
      return;
    }
    await ev("v.setViewport({...v.getViewport(),...(()=>{const p=v.proj.project(-45,-45);return {cx:p.x,cy:p.y,scale:45}})()})");
    const show3D = async () => {
      await ev("el('#rm-3d').click()");
      await ready("el('#atlas-confirm').open || v.scene?.canvas.dataset.ready || el('#rm-3d').dataset.ready",120000);
      if(await ev("el('#atlas-confirm').open")) {
        await ev("el('#atlas-start').click()");
        await ready("!!el('#rm-3d').dataset.ready",600000);
        assert.ok(await ev("!v.scene && v.el.dataset.base!=='3d'"));
        await ev("el('#rm-3d').click()");
      }
      await ready("!!v.scene?.canvas.dataset.ready");
    };
    if (process.argv.includes('--quest-streets')) {
      const snapshot=require('../data/atlas-deltas.json');
      const cars=snapshot.records.filter(r=>r.source.car);
      assert.equal(cars.length,8);
      await ev('api.gotoMap({id:'+JSON.stringify(cars[0].map)+'})');
      await ready("v.detail.key==='streets-of-tarkov' && !!window.__quest?.guides");
      await ev('window.task=__quest.dump.tasks.find(t=>t.id==='+JSON.stringify(cars[0].taskId)+');window.spots=task.objectives[0].spots');
      await show3D();
      console.log('街区已加载',await ev('v.scene.canvas.dataset.loaded'));
      await ev("v.onQuestClick(task,spots[2])");
      await ready("el('#qc-focus .quest-candidate-detail .row')?.textContent.includes('地标定位')");
      for (const i of [2,0,1,3,4,5,6,7]) {
        const p=cars[i], position=await ev(`(() => {
          document.querySelectorAll('#qc-focus .quest-numbers button')[${i}].click();
          el('#qc-focus .quest-locate').click();
          return {coords:el('#qc-focus .quest-candidate-detail .row').textContent,marker:v.questFocus?.markerId};
        })()`);
        assert.equal(position.marker,p.markerId);
        assert.ok(position.coords.includes(p.precision==='item'?'物品定位':'地标定位'));
        assert.ok(position.coords.includes((p.original.z+p.delta.dz).toFixed(1)));
        await sleep(320);
        if (process.env.SUNMAP_VERIFY_SHOTS && i===2)
          await require('./lib/cdp').screenshot(result.target.webSocketDebuggerUrl,require('node:path').join(process.env.SUNMAP_VERIFY_SHOTS,'pinewood.png'));
      }
      console.log('PASS 街区八辆救护车 3D 实景中的编号、精度和定位');
      return;
    }
    const satelliteOnly = process.argv.includes('--satellite-only');
    for (let i=0;!satelliteOnly && i<2;i++) {
      const start=Date.now();
      await show3D();
      const ms=Date.now()-start;
      if (i) assert.ok(await ev("+v.scene.canvas.dataset.cached>0"));
      assert.ok(await ev('v.scene.canvas.dataset.loaded===v.scene.canvas.dataset.total'));
      console.log('模型全图',ms,'ms',await ev("JSON.stringify(v.scene.canvas.dataset)"));
      const viewport=await ev('v.getViewport()');
      await ev("(()=>{const t=v.detail.fieldNotes.find(p=>p.kind==='holiday').position; const p=v.proj.project(t.x,t.z); v.setViewport({...v.getViewport(),cx:p.x,cy:p.y})})()");
      await ready("[...document.querySelectorAll('.map-marker[data-group=fieldHoliday]')].some(el=>el.aquaMarker?.fieldSource==='用户实测')");
      await ev("v.setViewport("+JSON.stringify(viewport)+")");
      console.log('PASS 森林 3D 主树按用户实测坐标显示');
      const drag = await ev(`(async()=>{
        const old=v.view.cx, step=()=>new Promise(r=>requestAnimationFrame(r)), times=[];
        tap(0,'mousedown');let last=performance.now();
        for(let i=1;i<=35;i++){tap(0,'mousemove',i*2,i,1);await step();const now=performance.now();times.push(now-last);last=now}
        tap(0,'mouseup',70,35);
        const yaw=v.scene.camera.yaw;
        tap(2,'mousedown');tap(2,'mousemove',30,20,2);tap(2,'mouseup',30,20);
        await step();await step();
        const gl=v.scene.canvas.getContext('webgl2');
        return {moved:v.view.cx!==old,rotated:v.scene.camera.yaw!==yaw,frames:times.length,p95:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],error:gl.getError()};
      })()`);
      console.log('拖动',drag);
      assert.ok(drag.moved && drag.rotated && !drag.error);
      if (i && process.argv.includes('--cross')) {
        const crossing = await ev(`(async()=>{
          const scene=v.scene, frame=scene.frame, times=[], messages=[];
          const status=el('#atlas-controls output');
          const watch=new MutationObserver(()=>messages.push(status.textContent));
          watch.observe(status,{childList:true});
          const dx=-frame.right[0]*160,dy=-frame.down[0]*frame.cp*160;
          const step=()=>new Promise(r=>requestAnimationFrame(r));
          const percentile=()=>times.slice().sort((a,b)=>a-b)[Math.floor(times.length*.95)];
          let last=performance.now();
          tap(0,'mousedown');
          for(let j=1;j<=40;j++){
            tap(0,'mousemove',dx*j/40,dy*j/40,1); await step();
            const now=performance.now();times.push(now-last);last=now;
          }
          const p95=percentile();times.length=0;
          tap(0,'mouseup',dx,dy);
          for(let j=0;j<120;j++){
            await step();const now=performance.now();times.push(now-last);last=now;
          }
          watch.disconnect();
          return {meters:Math.round(scene.frame.at.x-frame.at.x),p95,after:percentile(),worst:Math.max(...times),
            reading:messages.some(m=>m.includes('读取区块')),status:status.textContent};
        })()`);
        console.log('森林跨区移动',crossing);
        assert.ok(crossing.meters>=159 && !crossing.reading);
      }
      await ev("window.oldGl=v.scene.canvas.getContext('webgl2');el('#rm-svg').click()");
      await ready("!v.scene && !el('.atlas-canvas') && oldGl.isContextLost()");
    }
    await ev("window.beforeSat=v.getViewport();el('#rm-sat').click()");
    await ready("!!v.satellite && !!el('.atlas-canvas')?.dataset.ready",35000);
    assert.ok(await ev("JSON.stringify(v.getViewport())===JSON.stringify(beforeSat)"));
    await ready("+el('.atlas-canvas')?.dataset.density>=4",35000);
    console.log('PASS 卫星图保留视野，已加载细节瓦片，密度', await ev("+el('.atlas-canvas').dataset.density"));
    if (satelliteOnly) {
      const customs = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='customs').detail.id;
      await ev('api.gotoMap({id:'+JSON.stringify(customs)+'})');
      await ready("v.detail?.key==='customs' && !v.scene");
      await ev(`el('#rm-svg').click()`);
      await ready("v.el.dataset.base==='svg' && !v.satellite");
      await ev(`(()=>{
        const p=v.proj.project(184,150);
        v.setViewport({cx:p.x,cy:p.y,scale:12,rot:0});
        window.dormView=v.getViewport();
        el('#rm-atlas-2d').click();
      })()`);
      await ready("!!el('.atlas-canvas[data-floor=first]')?.dataset.ready",35000);
      assert.deepEqual(await ev("[...el('#floor-select').options].map(o=>o.value)"),['b1','first','l2','l3','l4']);
      for (const floor of ['l2','l3']) {
        await ev("el('#floor-select').value='"+floor+"';el('#floor-select').dispatchEvent(new Event('change'))");
        await ready("!!el('.atlas-canvas[data-floor="+floor+"]')?.dataset.ready",35000);
        assert.ok(await ev("JSON.stringify(v.getViewport())===JSON.stringify(dormView) && !v.scene"));
      }
      console.log('PASS 海关宿舍原站 2D 多楼层底图与视野一致');
      return;
    }
    await ev("el('#rm-svg').click();api.setConfig({atlasContainers:true})");
    await ready("!!v.atlasContainers?.length",35000);
    console.log('PASS 模型、缓存、平移、旋转、释放、高清卫星图、补充容器',await ev('v.atlasContainers.length'));
    if (!process.argv.includes('--dense')) return;
    const factory = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='factory' && !m.id.startsWith('halloween')).detail.id;
    await ev("api.setConfig({atlasContainers:false,default3D:true})");
    await sleep(350);
    const begin = Date.now();
    await ev('api.gotoMap({id:'+JSON.stringify(factory)+'})');
    await ready("v.detail.key==='factory'");
    if (!await ev('!!v.scene')) await show3D();
    assert.ok(await ev("!!v.scene?.canvas.dataset.ready"));
    console.log('工厂整图加载', Date.now()-begin,'ms');
    const interaction = await ev(`(async()=>{
      const step=()=>new Promise(r=>requestAnimationFrame(r));
      const at=v.detail.extracts[0].position, to={...at,x:at.x+18,y:at.y+5,z:at.z+4};
      const c=v.proj.project(at.x,at.z);
      v.setViewport({...v.getViewport(),cx:c.x,cy:c.y,scale:5});
      v.setMarkerToggles({extract_pmc:true,'quest:spot':true});
      v.setQuests([{id:'test-point',label:'测试目标',mine:true,spots:[to]}]);
      v.setRoute({points:[at,to]});
      v.scene.rotate(22,8); await new Promise(r=>setTimeout(r,250)); await step();
      const marker=v.markerEls.find(n=>n.aquaMarker?.group==='extract_pmc');
      if(!marker) throw Error('缺少撤离标记');
      const m=marker.aquaMarker, p=v.proj.project(m.x,m.z);
      const expected=v.scene.frame.screen(p.x,p.y,m.y);
      const pos=marker.transform.baseVal.getItem(0).matrix;
      const drift=Math.hypot(pos.e-expected.x,pos.f-expected.y);
      marker.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
      const card=!el('#info-card').classList.contains('hidden');
      el('#info-close')?.click();
      const spot=el('.quest-mark-layer .quest-spot'), leg=el('.route-planner-leg');
      const aligned=!!spot && !!leg && Math.hypot(spot.cx.baseVal.value-Number(leg.getAttribute('x2')),spot.cy.baseVal.value-Number(leg.getAttribute('y2')))<.01;
      v.setMeasureMode(true);
      hit(); tap(0,'mousedown',60,12); tap(0,'mouseup',60,12);
      const measured=v.measurePoints.length===2 && v.measurePoints.every(p=>Number.isFinite(p.y));
      v.setMeasureMode(false);
      tap(2,'mousedown',21,5,2);await new Promise(r=>setTimeout(r,560));tap(2,'mouseup',21,5);
      const pin=Number.isFinite(v.rightPin?.path?.[0]?.y);
      tap(2,'mousedown');tap(2,'mouseup');
      el('#btn-map-callout').click(); hit();
      const editing=el('#callout-dialog').open;
      el('#callout-dialog').close();
      v.clearRoute(); v.setQuests([]);
      return {drift,card,aligned,measured,pin,editing};
    })()`);
    console.log('3D 撤离点、详情、任务路线、测距、标点、地名',interaction);
    assert.ok(interaction.drift<.01 && interaction.card && interaction.aligned && interaction.measured && interaction.pin && interaction.editing);
    const result3d = await ev(`(async()=>{
      const scene=v.scene, gl=scene.canvas.getContext('webgl2');
      const go=()=>new Promise(r=>requestAnimationFrame(r));
      const times=[];
      let last=performance.now();
      for(let i=0;i<25;i++){scene.rotate(2,0);await go();times.push(performance.now()-last);last=performance.now()}
      await go();
      const f=scene.frame;
      const picked=scene.pixel(f.width/2,f.height/2,true);
      el('[data-reset]').click();
      const info={p95:times.sort((a,b)=>a-b)[23],height:picked.height,error:gl.getError()};
      el('#rm-svg').click();
      await go();
      info.released=!v.scene && !scene.canvas.isConnected && gl.isContextLost();
      return info;
    })()`);
    console.log('工厂旋转与释放',result3d);
    assert.ok(result3d.released && !result3d.error && Number.isFinite(result3d.height));
    await ev("api.setConfig({default3D:false})");
    await sleep(350);
    await ev("el('#rm-svg').click()");
    await ready("!el('.atlas-canvas')");
    console.log('PASS 工厂全图、旋转、拾取、关闭释放');
  } catch (err) {
    if (ev) console.error(await ev("JSON.stringify([document.querySelector('#atlas-notice')?.textContent,document.querySelector('#atlas-controls output')?.textContent,window.__view?.detail?.key, window.__view?.ranges?.length,!!window.__view?.player])").catch(()=>null));
    console.error(profile.read('electron.log').split('\n').filter(l=>/error|failed|webgl|worker/i.test(l)).slice(-6));
    throw err;
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(err=>{ console.error(err); process.exitCode=1; });
