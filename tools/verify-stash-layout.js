'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { emptyQuestInventory } = require('../src/quest-inventory-contract');
const { snapshotLayout, LAYOUT_FILE } = require('../src/stash-layout');

function seed(profile) {
  const econ = require('../data/economy-dump.json').items;
  const inventory = emptyQuestInventory();
  const box = econ.find(i => i.name === '幸运Scav垃圾箱');
  const item = econ.find(i => i.nameEn === 'Pile of meds');
  const rows = [box,item].map(({id})=>({itemId:id,total:1,fir:0}));
  for (const r of rows) inventory.byMode.pve[r.itemId]={total:1,fir:0};
  const layout = snapshotLayout([box,item].map((it,i)=>({
    kind:i?'container':'stash',frame:i+1,cols:i?14:10,rows:14,
    slots:[{id:it.id,x:i?12:0,y:i?10:1,w:it.w,h:it.h,count:1}],
  })),rows);
  fs.writeFileSync(profile.path('quest-inventory.json'),JSON.stringify(inventory));
  fs.writeFileSync(profile.path(LAYOUT_FILE),JSON.stringify({pve:layout}));
}

async function run() {
  const port = Number(process.argv.find(arg=>arg.startsWith('--port='))?.split('=')[1] || 9484);
  const intro = require('../data/quests-dump.json').tasks.find(t=>t.name==='介绍');
  const woods = intro.objectives.find(o=>o.spots.length).spots[0].map;
  const profile = makeProfile('stash-layout-', {gameMode:'pve',goonAlert:false,gameInputSetupDone:true,
    quests:{filtersRev:2,checkedOnly:true,byMode:{pve:{done:[intro.id]}}}});
  let app;
  try {
    seed(profile);
    const result = await launchReady({port,userData:profile.userData,logFile:profile.path('electron.log'),
      match:t=>t.url==='app://renderer/map.html'});
    app=result.app;
    const ev=expr=>evaluate(result.target.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>ev('!!window.__quest?.dump'),15000));
    await ev('document.querySelector("#btn-stash").click()');
    const target=await waitForTarget(port,t=>t.url==='app://renderer/library.html');
    const lib=expr=>evaluate(target.webSocketDebuggerUrl,expr);
    const ready=async (expr,reason)=>assert.ok(await waitFor(()=>lib(expr),12000),reason);
    await ready('!!document.querySelector(".stash-slot")','主窗仓库入口未展示物品');
    await lib('window.el = s=>document.querySelector(s); window.all = s=>[...document.querySelectorAll(s)]');
    const sizes=await lib('({w:el(".stash-slot").offsetWidth, h:el(".stash-scroll").clientHeight, count:all(".stash-card").length, options:all(".stash-view option").length, sale:el("[data-filter=sell]").textContent})');
    console.log('仓库布局', sizes);
    assert.ok(sizes.w>20 && sizes.h>90 && sizes.count>=2 && sizes.options>=2);
    await lib('el(".stash-view").value="1";el(".stash-view").dispatchEvent(new Event("change",{bubbles:true}));el(".stash-slot").click()');
    await ready('el(".stash-info")?.textContent.includes("行") && el(".stash-bind")?.options.length>1','未定位到容器格');
    await lib('el(".stash-bind").selectedIndex=1;el(".stash-bind").dispatchEvent(new Event("change",{bubbles:true}))');
    await ready('api.libraryCollectionState(true).then(s=>!!s.layout.links[1])','关联未保存');
    await lib('el("[data-filter=sell]").click()');
    assert.ok(await lib('all(".stash-card").every(c=>c.querySelector(".stash-sale"))'));
    console.log('PASS 主地图仓库入口、切容器、点击定位、关联外箱和推荐卖出');
    await ev('api.gotoMap({id:'+JSON.stringify(woods)+'})');
    const plan = await ev('api.getState().then(s=>api.roomQuestPlan({map:s.mapId,epoch:s.questEpoch,hidden:[],carried:["i:meds"]}))');
    assert.ok(plan);
    const next = require('../data/maps-dump.json').maps.map(m=>m.detail.id).find(id=>id!==woods && /^[a-f0-9]{24}$/.test(id));
    await ev('api.gotoMap({id:'+JSON.stringify(next)+'})');
    assert.equal(await ev('api.getState().then(s=>s.questCarried.length)'),0);
    await lib('api.openLibraryMapDetail('+JSON.stringify({kind:'task',id:intro.id})+')');
    assert.ok(await waitFor(()=>ev('!!document.querySelector("#qc-done.active") && !document.querySelector("#qc-restore").hidden'),8000),'已完成跳转未出现恢复入口');
    const back = await ev('api.getState().then(s=>[s.mapId,window.__view.detail.id,s.questCarried])');
    assert.deepEqual(back, [woods,woods,['i:meds']], '快速回跳时主进程、主图和本局准备应一致');
    await ev('document.querySelector("#qc-restore").click()');
    assert.ok(await ev('!!document.querySelector("#qc-checked.active") && !document.querySelector("#qc-done.active") && document.querySelector("#qc-restore").hidden'));
    console.log('PASS 资料库跳已完成任务后保留本局已带并一键恢复筛选');
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
