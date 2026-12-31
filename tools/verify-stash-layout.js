'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep, cdp, targets } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { emptyQuestInventory } = require('../src/quest-inventory-contract');
const { snapshotLayout, LAYOUT_FILE } = require('../src/stash-layout');

function seed(profile) {
  const econ = require('../data/economy-dump.json').items;
  const inventory = emptyQuestInventory();
  const box = econ.find(i => i.name === '幸运Scav垃圾箱');
  const item = econ.find(i => i.name === 'X光检查室钥匙');
  const spare = econ.find(i => i.name.includes('盖革') && i.name.includes('计数器'));
  const manual = econ.find(i => i.nameEn === 'Pile of meds');
  const rows = [box,item,spare,manual].map(({id})=>({itemId:id,total:1,fir:0}));
  for (const r of rows) inventory.byMode.pve[r.itemId]={total:1,fir:0};
  const layout = snapshotLayout([box,item].map((it,i)=>({
    kind:i?'container':'stash',frame:i+1,cols:i?14:10,rows:14,
    ...(i ? {tag:'素材+任务',containerId:box.id} : {}),
    slots:[{id:it.id,x:i?12:0,y:i?10:1,w:it.w,h:it.h,count:1,...(i ? {} : {tag:'素材+任务'})},
      ...(i ? [] : [{id:spare.id,x:6,y:2,w:spare.w,h:spare.h,count:1,fir:true}])],
  })),rows);
  fs.writeFileSync(profile.path('quest-inventory.json'),JSON.stringify(inventory));
  fs.writeFileSync(profile.path(LAYOUT_FILE),JSON.stringify({pve:layout}));
  return {item,box,manual};
}

async function run() {
  const port = Number(process.argv.find(arg=>arg.startsWith('--port='))?.split('=')[1] || 9484);
  const intro = require('../data/quests-dump.json').tasks.find(t=>t.name==='介绍');
  const woods = intro.objectives.find(o=>o.spots.length).spots[0].map;
  const vet = require('../data/quests-dump.json').tasks.find(t=>t.name==='兽医也是医');
  const profile = makeProfile('stash-layout-', {gameMode:'pve',goonAlert:false,gameInputSetupDone:true,autoUpdateCheck:false,carryReminder:false,
    stashBalancesByMode:{pve:{rub:219634,eur:1856,usd:3819}},playerStatusByMode:{pve:{pmcLevel:1}},
    quests:{filtersRev:2,checkedOnly:true,byMode:{pve:{done:[intro.id],checked:[vet.id]}}}});
  let app;
  try {
    const {item,box,manual} = seed(profile);
    const result = await launchReady({port,userData:profile.userData,logFile:profile.path('electron.log'),
      match:t=>t.url==='app://renderer/map.html'});
    app=result.app;
    const ev=expr=>evaluate(result.target.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>ev('!!window.__quest?.dump'),15000));
    await ev('document.querySelector("#btn-stash").click()');
    const target=await waitForTarget(port,t=>t.url==='app://renderer/stash.html');
    assert.ok(target, '未打开独立仓库');
    assert.ok(!(await targets(port)).some(t=>t.url==='app://renderer/library.html'));
    const stash=expr=>evaluate(target.webSocketDebuggerUrl,expr);
    const ready=async (expr,reason)=>assert.ok(await waitFor(()=>stash(expr),9000),reason);
    await ready('!!document.querySelector(".stash-slot")','主窗仓库入口未展示物品');
    await stash('window.el=s=>document.querySelector(s); window.all=s=>[...document.querySelectorAll(s)]');
    const sizes=await stash('({w:el(".stash-slot").offsetWidth,h:el(".stash-scroll").clientHeight,count:all(".stash-card").length,options:all(".stash-view option").length,ratio:outerWidth/screen.availWidth})');
    console.log('仓库布局', sizes);
    assert.ok(sizes.w>20 && sizes.h>90 && sizes.count===4 && sizes.options===2 && sizes.ratio>.95);
    assert.equal(await stash('el(".stash-money").textContent'), '₽ 219 634　€ 1 856　$ 3 819');
    await ready('el(".stash-slot .thumb").naturalWidth===253 && (el(".stash-slot .thumb").src.endsWith("-grid.webp") || el(".stash-slot .thumb").src.includes("/item-art/"))','未加载高清垃圾箱');
    assert.ok(await stash('!!el(".stash-slot.sell .stash-check.fir") && !!el(".stash-slot.sell .stash-sell")'));
    await stash('el("#fullscreen").click()');
    await ready('!!document.fullscreenElement','仓库未进入全屏');
    await stash('el("#fullscreen").click()');
    await ready('!document.fullscreenElement','仓库未离开全屏');
    assert.ok(await stash(`(() => {
      const tree=el('#f-category nav'), keys=all('#f-category [data-category]').find(b=>b.textContent.startsWith('钥匙'));
      if (!tree.offsetWidth || tree.getBoundingClientRect().right>el('.stash-cards').getBoundingClientRect().left || !keys) return false;
      keys.click();
      if (all('.stash-card').length!==1 || !el('.stash-card').innerText.includes('X光检查室')) return false;
      const q=el('#q'); q.value='盖革'; q.dispatchEvent(new Event('input'));
      if (el('.stash-card')) return false;
      el('[data-search-all]').click();
      if (!el('.stash-card')?.innerText.includes('盖革')) return false;
      q.value=''; q.dispatchEvent(new Event('input'));
      if (!el('.stash-card')?.innerText.includes('X光检查室')) return false;
      el('[data-clear-filters]').click();
      return el('#f-category').open && !el('[data-search-all]').checked && all('.stash-card').length===4;
    })()`),'仓库常驻分类、跨筛选搜索、恢复或清空失败');
    await stash('el("#q").value="素材+任务";el("#q").dispatchEvent(new Event("input"))');
    assert.equal(await stash('all(".stash-card").length'),2);
    await stash('el(".stash-slot.dim").click()');
    assert.ok(await stash('!el("#q").value && !!el(".stash-card[aria-pressed=true]") && !!el("[data-restore]")'));
    await stash('el("[data-restore]").click()');
    assert.ok(await stash('el("#q").value==="素材+任务" && all(".stash-card").length===2'));
    await stash('el("#q").value="盖革";el("#q").dispatchEvent(new Event("input"))');
    assert.ok(await stash('el(".stash-slot").classList.contains("dim")'), '未覆盖筛选隐藏的外箱');
    const point=await stash('(()=>{const r=el(".stash-slot").getBoundingClientRect();return {x:r.left+16,y:r.top+16}})()');
    await cdp(target.webSocketDebuggerUrl,[1,2].flatMap(clickCount=>['mousePressed','mouseReleased'].map(type=>
      ['Input.dispatchMouseEvent',{type,...point,button:'left',clickCount}])));
    await ready('el(".stash-case .case-title")?.textContent.includes("素材+任务") && !!el(".stash-slot.parent")','双击未打开自动关联的容器');
    assert.ok(await stash('!!el(".stash-case .stash-slot .stash-check.task")'), '已接开锁任务没有金勾');
    await stash('el(".stash-case .stash-slot").click();el("[data-detail]").click()');
    assert.ok(await stash('!!el(".stash-left .stash-info [data-detail]") && all(".stash-left .stash-info button").length===3 && !el(".stash-card[aria-pressed=true]").innerText.includes("第 11 行")'));
    assert.ok(await stash('el(".stash-details[open]").textContent.includes("第 11 行") && !el(".stash-info").textContent.includes("行")'));
    assert.ok(await stash('el(".stash-details [data-door]")?.textContent.includes("塔科夫街区")'));
    await stash('el("[data-inspect-item]").click()');
    await ready('el(".game-inspect[open]")?.textContent.includes("X光检查室钥匙") && !!el(".game-inspect p")','未打开仓库原版详情');
    const closePoint=await stash(`(() => {
      const dialog=el('.game-inspect'), close=dialog.querySelector('button[aria-label=关闭]');
      if (!close || dialog.querySelector('img').draggable || dialog.querySelectorAll('.wiki-link').length!==2) return null;
      const body=dialog.querySelector('.inspect-body');
      body.scrollTop=body.scrollHeight;
      const r=close.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      return document.elementFromPoint(x,y)===close && r.top>=el('.stash-title-strip').getBoundingClientRect().bottom ? {x,y} : null;
    })()`);
    assert.ok(closePoint,'检视原图可拖动、Wiki 入口缺失或关闭键被遮挡');
    await cdp(target.webSocketDebuggerUrl,['mousePressed','mouseReleased'].map(type=>
      ['Input.dispatchMouseEvent',{type,...closePoint,button:'left',clickCount:1}]));
    await ready('!el(".game-inspect") && !!el(".stash-details[open]")','检视关闭未返回原仓库详情');
    await stash('el("[data-spot]").click();window.bindTo=i=>{const b=el(".stash-bind");b.selectedIndex=i;b.dispatchEvent(new Event("change",{bubbles:true}))};bindTo(0)');
    await ready('el(".stash-bind")?.selectedIndex===0 && !el(".stash-slot.parent")','未解除关联');
    await stash('bindTo(1)');
    await ready('!!el(".stash-slot.parent")','手动关联未保存');
    await stash('el("[data-close-case]").click();el("[data-filter=sell]").click()');
    assert.ok(await stash('all(".stash-card").length>0 && all(".stash-card").every(c=>c.querySelector(".stash-sale"))'),'卖出筛选异常');
    await ready('!!el(".stash-vendors img.stash-portrait")?.naturalWidth && !!el("[data-vendor=flea] .stash-flea") && !!el("#f-category")','卖出建议缺少商人头像、跳蚤或手册分类');
    assert.ok(await stash(`(()=>{
      const lit=()=>all("[data-vendor][aria-pressed=true]"), value=()=>el(".stash-trader").value;
      const count=all("[data-vendor]").length;
      if(lit().length!==count) return false;
      el("[data-vendor=flea]").click();
      if(value()!=="direct" || lit().length!==count-1 || el(".stash-sale .stash-flea")) return false;
      for(let i=1;i<count;i++) lit()[0].click();
      if(value()!=="none" || el(".stash-card")) return false;
      el("[data-vendor=flea]").click();
      if(value()!=="flea" || lit().length!==1) return false;
      for(let i=1;i<count;i++) el("[data-vendor][aria-pressed=false]").click();
      return !value() && lit().length===count;
    })()`),'出售渠道单独熄灭、全不选或逐个选回失效');
    await stash('window.setSelect=(s,v)=>{const e=el(s);e.value=v;e.dispatchEvent(new Event("change",{bubbles:true}))};setSelect(".stash-depth","3");setSelect(".stash-price","unit");setSelect(".stash-trader","direct")');
    assert.ok(await stash('el(".stash-section").open && el(".stash-price").value==="unit" && el(".stash-sale").textContent.includes("卖给")'));
    await stash('el(".stash-card").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true}))');
    assert.ok(await stash('el(".stash-details[open]").textContent.includes("回收")'));
    await stash('el(".stash-details").close()');
    console.log('PASS 货币顺序、临时定位与恢复、原版详情、商人筛选和右键估价');
    await stash('el(".stash-card").click();el("[data-keep]").click()');
    await ready('el("[data-filter=custom]").textContent.includes("1") && !el(".stash-sale")','自定义保留未从可卖移除');
    assert.equal(await stash('!!el("[data-keep]")'),false,'筛选后残留了已隐藏物品的操作栏');
    assert.ok(await waitFor(()=> {
      try { return JSON.parse(profile.read('settings.json')).stashKeepByMode?.pve?.length === 1; }
      catch { return false; }
    }, 5000),'自定义保留未写入当前角色的配置');
    await stash('location.reload()');
    await ready('document.querySelector("[data-filter=custom]")?.textContent.includes("1")','保留未持久化');
    await stash('window.el=s=>document.querySelector(s);el("[data-filter=custom]").click();el(".stash-card").click();el("[data-tags]").click()');
    await stash('el(".stash-labels input").value="急救，常备，常备";el(".stash-labels button").click()');
    await ready('el(".stash-card small")?.textContent==="急救 · 常备"','保留标签未保存或未去重');
    assert.ok(await stash(`(() => {
      const set=(s,v)=>{const e=el(s);e.value=v;e.dispatchEvent(new Event("change",{bubbles:true}))};
      set(".stash-label-filter","-"); if (el(".stash-card")) return false;
      set(".stash-label-filter","+急救"); if (!el(".stash-card")) return false;
      for (const id of ["all","keep","custom","missing","sell"]) {
        el("[data-filter="+id+"]").click();
        if (!el(".stash-depth") || !!el(".stash-trader")!==(id==="sell")) return false;
        set(".stash-depth","0"); if (el(".stash-section")) return false;
        set(".stash-order","desc");
      }
      el("[data-filter=custom]").click();return !!el(".stash-card");
    })()`),'仓库分组、散开与标签筛选未同步');
    await stash('location.reload()');
    await ready('document.querySelector(".stash-depth")?.value==="0"','散开偏好丢失');
    await stash('window.el=s=>document.querySelector(s);el("[data-filter=custom]").click();el(".stash-card").click();el("[data-keep]").click()');
    await ready('el("[data-filter=custom]").textContent.includes("0")','未取消自定义保留');
    await ev('api.openStash({id:'+JSON.stringify(manual.id)+'})');
    await ready('!el(".stash-info").textContent.includes("未定位") && !!el(".stash-card[aria-pressed=true]") && el(".stash-info strong").textContent.includes('+JSON.stringify(manual.name)+')','旧版无截图库存跳转失效');
    const streets = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='streets-of-tarkov').detail.id;
    await ev('api.gotoMap({id:'+JSON.stringify(streets)+'})');
    assert.ok(await waitFor(()=>ev('!!document.querySelector(".carry-stash")'),8000),'地图未标出仓库已有钥匙');
    await ev('document.querySelector(".carry-stash").click()');
    await ready('el(".stash-case .stash-slot.focused")?.dataset.itemId==='+JSON.stringify(item.id)+' && el(".stash-slot.parent")?.dataset.itemId==='+JSON.stringify(box.id),'清单跳转未选中对应容器和钥匙');
    assert.ok(await ev('api.getState().then(s=>!(s.questCarried||[]).length)'),'打开仓库误记为已带');
    console.log('PASS 仓库独立全屏、高清格子、标签、双击、明细、关联、自定义保留和携带定位');
    await ev('api.openLibrary({tab:"items"})');
    const library=await waitForTarget(port,t=>t.url==='app://renderer/library.html');
    const lib=expr=>evaluate(library.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>lib('document.querySelector(".tab") && !document.querySelector(".tab[data-tab=stash]")'),8000));
    const cottage = require('../data/economy-dump.json').items.find(i=>i.name==='别墅后门钥匙');
    await ev('api.openLibrary({tab:"keys",id:'+JSON.stringify(cottage.id)+'})');
    assert.ok(await waitFor(()=>lib(`(()=>{const el=document.querySelector('#key-extra');
      return el && ['任务开锁','没人能全身而退','塔科夫式手腕'].every(s=>el.textContent.includes(s)) &&
      el.querySelectorAll('[data-kind=task]').length===2})()`),10000),'别墅后门钥匙缺少开锁任务');
    const taskId = await lib(`(()=>{const b=document.querySelector('#key-extra [data-kind=task]'); b.click(); return b.dataset.id})()`);
    assert.ok(await waitFor(()=>ev('document.querySelector("#info-card")?.dataset.taskId==='+JSON.stringify(taskId)),8000),'资料库开锁任务未跳到对应任务卡');
    console.log('PASS 资料库开锁任务与上交分开展示，可打开对应任务');
    await ev('api.gotoMap({id:'+JSON.stringify(woods)+'})');
    assert.ok(await waitFor(()=>ev('window.__view.detail.id==='+JSON.stringify(woods)),8000));
    const plan = await ev('api.getState().then(s=>api.roomQuestPlan({map:s.mapId,epoch:s.questEpoch,hidden:[],carried:["i:meds"]}))');
    assert.ok(plan);
    const next = require('../data/maps-dump.json').maps.map(m=>m.detail.id).find(id=>id!==woods && /^[a-f0-9]{24}$/.test(id));
    // 模拟离开森林后图标请求还没返回，就点资料库任务回跳。
    await ev(`(()=>{
      const view=window.__view, load=view.loadIcons;
      view.loadIcons=function(){
        view.loadIcons=load;
        return new Promise(resolve=>{window.finishIcons=resolve});
      };
    })()`);
    await ev('api.gotoMap({id:'+JSON.stringify(next)+'})');
    assert.ok(await waitFor(()=>ev('!!window.finishIcons && window.__view.detail.id==='+JSON.stringify(next)),8000));
    assert.equal(await ev('api.getState().then(s=>s.questCarried.length)'),0);
    await lib('api.openLibraryMapDetail('+JSON.stringify({kind:'task',id:intro.id})+')');
    assert.ok(await waitFor(()=>ev('!!document.querySelector("#qc-done.active") && !document.querySelector("#qc-restore").hidden'),8000),'已完成跳转未出现恢复入口');
    await ev('window.finishIcons()');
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
