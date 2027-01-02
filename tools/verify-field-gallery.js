'use strict';

// 使用隔离目录、现有本地图片和内存响应，禁止访问真实图库或读取玩家截图。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {launchReady}=require('./lib/spawn-electron');
const {evaluate,waitFor,sleep}=require('./lib/cdp');
const {makeProfile}=require('./lib/suite');
const {createFieldGallery}=require('../src/field-gallery');

async function run() {
  const port=Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1] || 9497);
  const profile=makeProfile('field-gallery-',{gameMode:'pve',gameInputSetupDone:true,autoUpdateCheck:false,
    carryReminder:false,goonAlert:false,gameImeGuard:false});
  const mapId=require('../data/maps-dump.json').maps.find(m=>m.detail.key==='woods').detail.id;
  const point=require('../data/field-notes.json').maps[mapId].fieldNotes.find(p=>p.kind==='holiday' && !p.radius);
  const data=fs.readFileSync(path.join(__dirname,'../renderer/guide.png'));
  const image={mapId,pointId:point.id,...point.position,title:'森林 · 测试图',file:'images/woods.png',
    bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};
  const manifest=JSON.stringify({schema:1,images:[image]});
  const local=createFieldGallery(profile.userData,async url=>new Response(url.endsWith('/manifest.json')?manifest:data));
  let app;
  try {
    const started=await launchReady({port,userData:profile.userData,logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app=started.app;
    const ev=expr=>evaluate(started.target.webSocketDebuggerUrl,expr);
    const ready=async(expr,label)=>{assert.ok(await waitFor(()=>ev(expr),12000),label); console.log('PASS '+label);};
    await ready('!!window.__view && !!window.__quest?.dump','隔离地图已就绪');
    await ev(`window.fg=s=>document.querySelector(s); fg('#btn-about').click(); fg('#field-gallery > summary').click()`);
    await ready(`fg('#field-gallery-status').textContent==='尚未安装' && !fg('#field-gallery-install').disabled &&
      fg('#field-gallery-remove').hidden`,'未安装时只显示安装入口');
    await ev(`fg('#field-gallery > summary').click(); fg('#about-close').click()`);
    assert.equal(fs.existsSync(profile.path('field-gallery')),false);
    // 真实安装、更新在相同 userData 的独立服务中运行，唯一替换的是固定下载源的响应。
    assert.equal((await local.action('install')).ok,true);
    assert.equal((await local.action('update')).ok,true);
    await ev(`api.gotoMap({id:'${mapId}'})`);
    await ready(`__view.detail?.id==='${mapId}' && __view.markersOfGroup('fieldHoliday',true).some(m=>m.fieldPointId==='${point.id}')`,'标记保留稳定 ID');
    await ev(`window.fgClick=()=>__view.onMarkerClick(__view.markersOfGroup('fieldHoliday',true).find(m=>m.fieldPointId==='${point.id}'));
      window.photo=()=>fg('#info-card .field-gallery-photo img');fgClick()`);
    await ready(`photo()?.naturalWidth>0 && photo().offsetWidth>0 && photo().src.endsWith('/${image.sha256}.png')`,
      '点位详情经 app 协议加载本机实测图');
    await ev('photo().click()');
    await ready(`fg('#shot-viewer').open && fg('#shot-viewer-img').naturalWidth>0 && fg('#shot-viewer-caption').textContent.includes('森林')`,
      '共用看图器可放大图库图像');
    await ev(`fg('#shot-viewer').close(); fg('#btn-about').click(); fg('#field-gallery > summary').click()`);
    await ready(`fg('#field-gallery-status').textContent.includes('已安装 1 张') && fg('#field-gallery-install').textContent==='更新图库' &&
      !fg('#field-gallery-remove').hidden`,'已安装时提供更新和删除');
    await ev(`fg('#field-gallery-remove').click()`);
    await ready(`fg('#field-gallery-status').textContent==='已删除本机图库' && !photo()`,'删除后点位图片同步消失');
    assert.equal((await local.action('status')).installed,false);
    await ev(`fg('#about-close').click();fgClick()`);
    assert.equal(await ev(`(async()=>{const r=await fetch('app://data/field-gallery/${image.sha256}.png');return r.status})()`),404);
    console.log('PASS 删除后旧图地址不可用');
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
