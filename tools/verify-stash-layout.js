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
  const manual = econ.find(i => i.name.startsWith('2A2-'));
  const sale = econ.find(i=>i.name==='L3Harris AN/PEQ-15 战术设备');
  const salt = econ.find(i=>i.name==='罐装白盐');
  const sausage = econ.find(i=>i.name==='咸狗牛肉肠');
  const rows = [box,item,spare,manual,sale,salt,sausage].map(({id})=>({itemId:id,total:1,fir:0}));
  for (const r of rows) inventory.byMode.pve[r.itemId]={total:1,fir:0};
  Object.assign(rows.find(r=>r.itemId===sausage.id),inventory.byMode.pve[sausage.id]={total:6,fir:3});
  inventory.byMode.pve[sale.id].fir=1;
  rows.find(r=>r.itemId===sale.id).fir=1;
  const layout = snapshotLayout([box,item].map((it,i)=>({
    kind:i?'container':'stash',frame:i+1,cols:i?14:10,rows:14,
    ...(i ? {tag:'素材+任务',containerId:box.id} : {}),
    slots:[{id:it.id,x:i?12:0,y:i?10:1,w:it.w,h:it.h,count:1,...(i ? {} : {tag:'素材+任务'})},
      ...(i ? [] : [{id:spare.id,x:6,y:2,w:spare.w,h:spare.h,count:1},
        {id:sale.id,x:7,y:7,w:sale.w,h:sale.h,count:1,fir:true}])],
  })),rows);
  fs.writeFileSync(profile.path('quest-inventory.json'),JSON.stringify(inventory));
  fs.writeFileSync(profile.path(LAYOUT_FILE),JSON.stringify({pve:layout}));
  return {item,box,manual,salt,sausage,spare,count:rows.length};
}

async function run() {
  const port = Number(process.argv.find(arg=>arg.startsWith('--port='))?.split('=')[1] || 9484);
  const intro = require('../data/quests-dump.json').tasks.find(t=>t.name==='介绍');
  const woods = intro.objectives.find(o=>o.spots.length).spots[0].map;
  const vet = require('../data/quests-dump.json').tasks.find(t=>t.name==='兽医也是医');
  const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
  const q = require('../data/quests-dump.json');
  applyQuestsOverlay(q, require('node:path').join(__dirname, '../data'));
  const dinner = createQuestCatalog(q.tasks).forMode('pve').find(t=>t.name==='圣诞晚餐');
  const food = createQuestCatalog(q.tasks).forMode('pve').find(t=>/赚点快钱.*2.*PVE/i.test(t.name));
  const chem = ['化学品 - 1','化学品 - 2'].map(name => q.tasks.find(t => t.name === name));
  const profile = makeProfile('stash-layout-', {gameMode:'pve',goonAlert:false,gameInputSetupDone:true,autoUpdateCheck:false,carryReminder:false,mascotBossUnlocked:true,stashJumpZoom:true,
    stashBalancesByMode:{pve:{rub:219634,eur:1856,usd:3819}},playerStatusByMode:{pve:{pmcLevel:1}},
    quests:{filtersRev:2,checkedOnly:true,byMode:{pve:{done:[intro.id],checked:[vet.id,food.id,chem[0].id,dinner.id]}}}});
  let app;
  try {
    const {item,box,manual,salt,sausage,spare,count} = seed(profile);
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
    assert.ok(sizes.w>20 && sizes.h>90 && sizes.count===count && sizes.options===2 && sizes.ratio>.95);
    assert.equal(await stash('el(".stash-money").textContent'), '₽ 219 634　€ 1 856　$ 3 819');
    await verifyStashRefresh(stash);
    await ready('el(".stash-slot .thumb").naturalWidth>=253 && el(".stash-slot .thumb").naturalHeight>=253 && el(".stash-slot .thumb").src.includes("/item-art/")','未加载高清垃圾箱');
    assert.ok(await stash(`(() => {
      const card=all('.stash-card').find(c=>c.dataset.itemId===${JSON.stringify(manual.id)}), icon=card.querySelector('.thumb');
      const caption=el('.stash-slot [data-item-label]');
      if (el('.stash-card[title],.stash-card [title],.stash-slot[title],.stash-slot [title]') || !caption) return false;
      icon.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
      if(!el('.stash-hint')?.textContent.includes('打开物品资料 · 2A2-')) return false;
      caption.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
      if(el('.stash-hint') || !caption.dataset.itemCopy?.includes('幸运Scav垃圾箱')) return false;
      caption.dispatchEvent(new PointerEvent('pointerout',{bubbles:true}));
      const cards=all('.stash-card');
      return !el('.stash-hint') && new Set(cards.map(c=>c.offsetHeight)).size===1 &&
        cards.some(c=>!c.querySelector('.stash-amount small')) && card.querySelector('.stash-amount small')?.textContent.includes('Lv 30');
    })()`),'自绘提示信息、单双价等高或跳蚤等级异常');
    await stash(`all('.stash-card').find(c=>c.dataset.itemId===${JSON.stringify(manual.id)}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))`);
    await ready('el(".stash-details[open] .stash-effects p")?.textContent.includes("TerraGroup") && el(".stash-effects div") && el(".stash-quotes").textContent.includes("净价")','未加载消耗品原版说明、使用效果或跳蚤报价');
    await stash('el(".stash-details").close()');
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
      return el('#f-category').open && !el('[data-search-all]').checked && all('.stash-card').length===${count};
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
    assert.ok(await stash(`(() => {
      const detail = el('.stash-details[open]'), spot = detail.querySelector('[data-spot]');
      return !/第 [0-9]+ 行|图 [0-9]+|容器 [0-9]+|理论最高|上次识别/.test(detail.textContent) &&
        spot.textContent.includes('素材+任务') && !!spot.querySelector('.stash-art img') &&
        !!el('.case-title .stash-art img') && !!detail.querySelector('.stash-quotes img.stash-portrait');
    })()`),'明细缺少箱图、用户标签或商人头像，或仍显示技术信息');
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
    await stash(`document.addEventListener('animationstart',e=>{if(e.animationName==='stash-item-zoom') window.zoomed=true});
      el("[data-spot]").click()`);
    await ready(`(() => {
      const cell=el('.stash-case .stash-slot.focused'), tip=el('.item-pointer');
      if (!tip || (!window.zoomed && !matchMedia('(prefers-reduced-motion: reduce)').matches)) return false;
      const rect=tip.getBoundingClientRect();
      if (all('.case-title,.stash-slot em').some(tag=>{const t=tag.getBoundingClientRect();
        return t.width>0 && t.left<rect.right && rect.left<t.right && t.top<rect.bottom && rect.top<t.bottom})) return false;
      return !!cell && tip.dataset.itemId===cell.dataset.itemId && tip.dataset.effect==='need' &&
        !!tip.querySelector('img.item-pointer-mascot')?.naturalWidth;
    })()`,'定位后未指向当前容器内的任务物品');
    await stash('window.bindTo=i=>{const b=el(".stash-bind");b.selectedIndex=i;b.dispatchEvent(new Event("change",{bubbles:true}))};bindTo(0)');
    await ready('el(".stash-bind")?.selectedIndex===0 && !el(".stash-slot.parent")','未解除关联');
    await stash('bindTo(1)');
    await ready('!!el(".stash-slot.parent")','手动关联未保存');
    await stash('el("[data-close-case]").click();el("[data-filter=sell]").click()');
    assert.ok(await stash('all(".stash-card").length>0 && all(".stash-card").every(c=>c.querySelector(".stash-sale"))'),'卖出筛选异常');
    await ready('!!el(".stash-vendors img.stash-portrait")?.naturalWidth && el("[data-vendor=flea] .stash-flea img")?.naturalWidth === 28 && !!el("#f-category")','卖出建议缺少商人头像、跳蚤或手册分类');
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
    await stash('window.kept=el(".stash-card").dataset.itemId;el(".stash-card").click();el("[data-keep]").click()');
    await ready('el("[data-filter=custom]").textContent.includes("1") && !all(".stash-card").some(c=>c.dataset.itemId===kept)','自定义保留未从可卖移除');
    assert.equal(await stash('!!el("[data-keep]")'),false,'筛选后残留了已隐藏物品的操作栏');
    assert.ok(await waitFor(()=> {
      try { return JSON.parse(profile.read('settings.json')).stashKeepByMode?.pve?.length === 1; }
      catch { return false; }
    }, 5000),'自定义保留未写入当前角色的配置');
    await stash('location.reload()');
    await ready('document.querySelector("[data-filter=custom]")?.textContent.includes("1")','保留未持久化');
    await stash('window.el=s=>document.querySelector(s);el("[data-filter=custom]").click();el(".stash-card").click();el("[data-tags]").click()');
    await stash(`(()=>{
      const edit=el('.stash-labels input');
      edit.value='正在编辑的标签';edit.focus();edit.setSelectionRange(1,4);
      window.editing={edit,card:el('.stash-card'),modal:el('.stash-details')};
    })()`);
    try {
      await ev('api.setStashBalances("pve",{rub:219635,usd:3819,eur:1856})');
      await ready('el(".stash-money").textContent.includes("219 635")','仓库未收到后台刷新');
      assert.ok(await stash(`editing.card===el('.stash-card[aria-pressed=true]') &&
        editing.modal===el('.stash-details[open]') && editing.edit===document.activeElement &&
        editing.edit.value==='正在编辑的标签' && editing.edit.selectionStart===1 && editing.edit.selectionEnd===4`),
        '后台刷新丢失自定义保留、标签草稿或光标');
    } finally {
      await ev('api.setStashBalances("pve",{rub:219634,usd:3819,eur:1856})');
      await ready('el(".stash-money").textContent.includes("219 634")','未还原隔离验证余额');
    }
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
    await stash(`el('[data-clear-filters]').click();el('[data-filter=barter]').click()`);
    await ready(`!!el('.stash-card[data-item-id="${spare.id}"] [data-materials]')`, '任务换购缺少交换材料');
    await stash(`el('[data-filter=craft]').click();el('.stash-card[data-item-id="${salt.id}"] [data-materials]').click()`);
    await ready(`el('.stash-materials [data-task="${dinner.id}"]')?.parentElement.textContent.includes('缺 2 √') &&
      !!el('.stash-materials [data-recipe][data-kind=craft]')`, '白盐未关联圣诞晚餐的带勾缺口');
    await stash(`el('.stash-materials [data-task="${dinner.id}"]').click()`);
    assert.ok(await waitFor(()=>ev(`document.querySelector('#info-card')?.dataset.taskId==='${dinner.id}'`),8000),'白盐无法跳到圣诞晚餐');
    await stash(`el('.stash-materials [data-recipe][data-kind=craft]').click()`);
    const library=await waitForTarget(port,t=>t.url==='app://renderer/library.html');
    const lib=expr=>evaluate(library.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>lib('document.querySelector(".tab") && !document.querySelector(".tab[data-tab=stash]")'),8000));
    assert.ok(await waitFor(()=>lib(`!!document.querySelector('.tab.active[data-tab=craft]') &&
      !!document.querySelector('tr.selected .recipe-output button[data-id="${sausage.id}"]')`),8000),'白盐无法跳到牛肉肠配方');
    console.log('PASS 任务制作与交换材料、缺口、配方和任务跳转、物品放大与容器标签避让');
    await stash('el(".stash-details").close()');
    await ev('api.openLibrary({tab:"items"})');
    await verifyCollection(lib,ev);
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
    await verifyQuestKey(ev,lib,chem);
    await verifyQuestChoices(ev,food,vet);
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}

async function verifyStashRefresh(stash) {
  const result = await stash(`(async()=>{
    const {createStashView}=await import('app://renderer/common/library-stash.js');
    const state=await api.libraryCollectionState(true);
    const host=document.createElement('div');
    host.style.cssText='position:fixed;left:-4000px;width:1200px;height:320px';
    document.body.append(host);
    try {
      const draw=createStashView({host});
      const get=selector=>host.querySelector(selector);
      const snapshot=high=>({...state,sellFirst:false,stashRows:state.stashRows.map((r,i)=>{
        const currentPrice=high&&!i?901234:1000+i;
        return {...r,canSell:true,currentPrice,currentTotal:currentPrice,vendorPrice:currentPrice};
      })});
      draw(snapshot(false),'');
      const cards=get('.stash-cards'), grid=get('.stash-scroll');
      const row=[...cards.querySelectorAll('.stash-card')].find(item=>item.dataset.itemId===state.stashRows[0].id);
      const img=row.querySelector('img'), slot=get('.stash-slot');
      const prev=cards.firstElementChild;
      row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
      cards.style.maxHeight='56px'; grid.style.maxHeight='90px';
      cards.scrollTop=42;grid.scrollTop=85;
      const offset=[cards.scrollTop,grid.scrollTop], detail=get('.stash-details[open]'), amount=row.querySelector('.stash-amount b');
      const old=amount.textContent;
      draw(snapshot(true),'',null,{refresh:true});
      return {
        order:prev!==row && cards.querySelector('.stash-card')===row && prev.isConnected,
        node:img===row.querySelector('img') && slot===get('.stash-slot') && amount===row.querySelector('.stash-amount b'),
        quote:old!==amount.textContent && amount.textContent.replace(/[^0-9]/g,'')==='901234' &&
          detail===get('.stash-details[open]') && detail.querySelector('.stash-quotes strong').textContent.replace(/[^0-9]/g,'')==='901234',
        scroll:offset.every(n=>n>0) && cards.scrollTop===offset[0] && grid.scrollTop===offset[1],
        selected:row.getAttribute('aria-pressed')==='true'
      };
    } finally { host.querySelector('dialog')?.close();host.remove(); }
  })()`);
  assert.deepEqual(result,{order:true,node:true,quote:true,scroll:true,selected:true});
  console.log('PASS 模拟报价变化原位改价、重排、复用图标、保留滚动与右键明细');
}

async function verifyQuestKey(ev,lib,[first,second]) {
  const key = require('../data/economy-dump.json').keys.find(k => k.name === '宿舍220房间钥匙');
  const customs = first.objectives.flatMap(o=>o.maps)[0];
  const row = `#quest-list .quest-row[data-task-id="${first.id}"]`;
  const ready = async (expr,reason) => assert.ok(await waitFor(()=>lib(expr),8000),reason);
  const selected = `document.querySelector('#detail [data-key-id]')?.dataset.keyId==='${key.id}' &&
    document.querySelector('#detail [data-price-item]')?.dataset.mode==='pve'`;
  const card = `document.querySelector('#info-card')?.dataset.taskId`;
  await ev(`api.gotoMap({id:'${customs}'})`);
  assert.ok(await waitFor(()=>ev(`window.__view.detail.id==='${customs}' && !!document.querySelector('${row}')`),8000),'任务列表未出现化学品 - 1');
  await ev(`(()=>{const r=document.querySelector('${row}');if(!r.querySelector('.quest-detail'))r.querySelector('.quest-row-name').click()})()`);
  const link = scope => `[...document.querySelectorAll('${scope} .qi-heading .qi-name[data-item-copy]')].find(b=>b.dataset.itemCopy.includes('220'))?.parentElement.querySelector('.qi-picture')`;
  assert.ok(await waitFor(()=>ev(`!!${link(row)}`),5000),'任务列表缺少 220 钥匙复制或图片入口');
  await ev(`${link(row)}.click()`);
  await ready(`${selected} && ['doors','needs'].every((type,i)=>{
    const links=[...document.querySelectorAll('[data-key-'+type+'] [data-kind=task]')];
    const t=links[0]?.closest('tr')?.querySelector('.collect-trader');
    return links.length===1 && links[0].dataset.id===['${second.id}','${first.id}'][i] && t?.textContent.trim() && t.querySelector('img')?.naturalWidth;
  })`,'220 任务开锁应为化学品 - 2，上交应为化学品 - 1，均须显示商人图和名称');
  await lib(`document.querySelector('#item-supply > summary').click()`);
  assert.ok(await lib(`[...document.querySelectorAll('#item-supply > details:not([hidden])')].every(d=>!d.open)`));
  await lib(`document.querySelector('#item-supply .trade-source > summary').click()`);
  const offer = '#item-supply details.supply-offer';
  await ready(`!!document.querySelector('${offer} .recipe-item')`,'钥匙的兑换配方没有使用统一图卡');
  await lib(`document.querySelector('${offer} summary').click()`);
  await ready(`(()=>{ const cards=[...document.querySelectorAll('${offer} .recipe-item')];
    return cards.length===3 && cards.every(c=>c.querySelector('img')?.naturalWidth && c.querySelector('.copy-name') &&
      c.querySelector('b').textContent.includes(' / ') && c.getBoundingClientRect().width > 0);
  })()`,'钥匙兑换材料缺少图片、可用和需要数量或复制入口');
  const material = await lib(`(()=>{const b=document.querySelector('${offer} [data-act=item-detail]');b.click();return b.dataset.id})()`);
  await ready(`document.querySelector('#detail [data-inspect-item]')?.dataset.inspectItem==='${material}'`,'兑换材料未跳到物品详情');
  await lib(`document.querySelector('#detail .detail-close').click()`);
  await ready(selected,'关闭详情没有返回先前钥匙');
  await ev(`document.querySelector('${row} .quest-detail-btn').click()`);
  assert.ok(await waitFor(()=>ev(`${card}==='${first.id}' && !!${link('#info-card')}`),5000),'详情未显示上交钥匙');
  await ev(`${link('#info-card')}.click()`);
  await ready(`${selected} && !!document.querySelector('[data-key-doors] [data-kind=task]')`,'任务详情点击图片未打开相应钥匙');
  for (const [type,task] of [['doors',second],['needs',first]]) {
    await lib(`document.querySelector('[data-key-${type}] [data-kind=task]').click()`);
    assert.ok(await waitFor(()=>ev(`${card}==='${task.id}'`),8000),type + ' 未跳回对应任务卡');
  }
  console.log('PASS 宿舍 220 钥匙在列表与任务详情中可打开，开锁和上交商人及任务准确，兑换图卡材料可跳转');
}

async function verifyQuestChoices(ev,food,vet) {
  const card = 'document.querySelector("#info-card .quest-inventory")';
  const settings = 'document.querySelector("#set-quest-choices")';
  const drink = food.objectives.find(o=>o.anyItem?.label==='饮品');
  const panel = card + '.querySelector(\'.qi-choice-group[data-objective-id="' + drink.id + '"]\')';
  const target = settings + '.querySelector(\'.qi-choice-task[data-choice-key="' + food.id + '/' + drink.id + '"]\')';
  const all = food.objectives.reduce((sum,o)=>sum+o.itemIds.length,0);
  for (const task of [vet,food]) {
    await ev(`window.__view.onQuestClick({id:${JSON.stringify(task.id)}}, null)`);
    assert.ok(await waitFor(()=>ev(`${card}?.querySelectorAll(".qi-choice")?.length===${task === food ? all : task.objectives.find(o=>o.anyItem).itemIds.length}`),7000),'任务详情未显示全部候选');
    await ev(`${card}.open=true`);
  }
  assert.ok(await waitFor(()=>ev(`(()=>{const host=${card}; return host.querySelectorAll('.qi-choice-group').length===2 &&
    [...host.querySelectorAll('.qi-choice')].every(tile=>tile.querySelector('.qi-picture img')?.naturalWidth && tile.querySelector('.qi-choice-name')?.dataset.itemCopy &&
      tile.scrollWidth<=tile.clientWidth+1);})()`),8000),'饮品食物候选缺图、缺名称或排版溢出');
  await ev(`[...${panel}.querySelectorAll('.qi-choice-check')].slice(0,2).forEach(button=>button.click())`);
  assert.ok(await waitFor(()=>ev(`${panel}.querySelector('.qi-choice-hint').textContent.includes('已选 2 种')`),5000),'多选追踪未生效');
  assert.ok(await ev(`!!${panel}.querySelector('.qi-choice-stock') && !${card}.querySelector('.qi-choice-stock button,.qi-editor,.qi-controls')`),'支线物品库存应只读');
  // 模拟仓库外部变更，同时检查上交数和可用数没有互相覆盖。
  await ev(`window.api.questInventoryAdjust({mode:'pve',itemId:${panel}.querySelector('.qi-choice').dataset.itemId,delta:1,basis:'fir'})`);
  assert.ok(await waitFor(()=>ev(`${panel}.querySelector('.qi-progress').textContent.includes('还缺 4') &&
    ${panel}.querySelector('.qi-stock-progress')?.value===1 && ${panel}.querySelector('.qi-submit-progress')?.value===0`),5000),'候选带勾库存未计入组缺口或误算为上交');
  await ev(`document.querySelector('#btn-settings').click(); ${settings}.open=true`);
  assert.ok(await waitFor(()=>ev(`${target}?.querySelector('summary').textContent.includes('已选 2 种')`),5000),'设置追踪与任务详情不一致');
  await ev(`${target}.open=true`);
  assert.ok(await waitFor(()=>ev(`${target}.querySelectorAll('.qi-choice-check:checked').length===2`),5000));
  await ev(`${target}.querySelector('.qi-choice-check').click()`);
  assert.ok(await waitFor(()=>ev(`${panel}.querySelector('.qi-choice-hint').textContent.includes('已选 1 种') &&
    ${panel}.querySelector('.qi-progress').textContent.includes('还缺 5')`),5000),'设置取消追踪后未同步排除库存');
  await ev(`document.querySelector('#settings-dialog').close(); ${panel}.querySelector('.qi-submitted').click()`);
  assert.ok(await waitFor(()=>ev(`window.__quest.completedObjectives.has(${JSON.stringify(drink.id)})`),5000),'上交未保存到本项');
  await ev(`document.querySelector('#btn-settings').click(); ${settings}.open=true`);
  assert.ok(await waitFor(()=>ev(`!!${target}?.closest('.qi-choice-done:not([open])') &&
    [...${settings}.querySelectorAll('.qi-choice-settings-body > .qi-choice-task')].some(el=>el.textContent.includes('任意食物'))`),5000),'单项完成未归入折叠，或食物被联动隐藏');
  console.log('PASS 任意医疗、饮品与食物图文候选、独立多选、带勾库存、设置双向联动与已完成收集');
}

async function verifyCollection(lib,ev) {
  await lib(`window.el=s=>document.querySelector(s);window.all=s=>[...document.querySelectorAll(s)];
    window.tab=name=>el('.tab[data-tab="'+name+'"]').click();tab('collect')`);
  const ready = async expr=>assert.ok(await waitFor(()=>lib(expr),10000),expr);
  await ready(`el('.collect-cash .stash-money')?.textContent==='₽ 219 634　€ 1 856　$ 3 819' &&
    !!el('#collect-unfinished') && !!el('.collect-summary .stock-progress') && !!el('.collect-links [data-kind=task]')`);
  assert.ok(await lib(`all('.collect-links').every(group=>group.querySelectorAll(':scope > button').length<=3) &&
    all('tr[data-idx]').length<=25 && !!el('.collect-links [data-kind=task] img') &&
    all('.collect-check').every(el=>getComputedStyle(el).whiteSpace==='nowrap') &&
    all('tr[data-idx]').every(row=>row.querySelector('.stock-bar')) && !!el('.qbadge.kappa')`));
  const id = await lib(`(()=>{
    const row=all('tr[data-idx]').find(tr=>tr.querySelector('[data-kind=task]') && !tr.querySelector('input').checked);
    const check=row.querySelector('input');
    check.click();
    return check.dataset.item;
  })()`);
  const checkSelector = 'input[data-act=check-collect][data-item="'+id+'"]';
  await ready(`el('${checkSelector}')?.checked`);
  await lib("el('#collect-unfinished').click()");
  await ready(`el('#collect-unfinished').checked && !el('${checkSelector}') && !el('input[data-act=check-collect]:checked')`);
  await lib("el('#collect-unfinished').click()");
  await ready(`!!el('${checkSelector}')`);
  await lib(`el('${checkSelector}').closest('tr').click()`);
  await ready(`el('#detail .collect-name')?.dataset.id==='${id}' && el('.collect-trader img')?.naturalWidth>0 &&
    !!el('.collect-needs .stock-bar') && !/合计价值|缺口价值|单价|状态/.test(el('#detail').innerText)`);
  const copied = await lib(`(async()=>{
    const name=el('.collect-name'),clipboard=navigator.clipboard;
    const original=Object.getOwnPropertyDescriptor(clipboard,'writeText');
    let text;
    try {
      Object.defineProperty(clipboard,'writeText',{configurable:true,value:async v=>{text=v;}});
      name.click();
      return text===name.textContent;
    } finally {
      if (original) Object.defineProperty(clipboard,'writeText',original); else delete clipboard.writeText;
    }
  })()`);
  assert.ok(copied,'收集详情单击物品全名复制');
  await lib(`el('.collect-name').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
  await ready(`el('.material-preview[open] [data-inspect-item]')?.dataset.inspectItem==='${id}'`);
  await lib("el('.material-preview .detail-close').click()");
  await ready(`el('#detail .collect-name')?.dataset.id==='${id}'`);
  const quest = await lib(`(()=>{const b=el('.collect-needs [data-kind=task]'); b.click();return b.dataset.id})()`);
  assert.ok(await waitFor(()=>ev('document.querySelector("#info-card")?.dataset.taskId==='+JSON.stringify(quest)),8000),'收集页任务跳到对应任务');
  await lib("el('#detail .detail-close').click()");
  await lib("el('th[data-sort=hideoutCount]').click()");
  await ready("el('.collect-links [data-kind=station] img')?.naturalWidth>0");
  const station = await lib(`(()=>{const b=el('.collect-links [data-kind=station]');b.click();return b.textContent.split(' ↗')[0]})()`);
  await ready(`!!el('.tab.active[data-tab=hideout]') && el('#detail .detail-name')?.textContent.includes(${JSON.stringify(station)})`);
  console.log('PASS 收集页进度、货币、筛选、商人头像、复制、右键详情、任务和设施跳转');
  await lib("tab('craft')");
  await ready(`!!el('[data-act=favorite-craft][aria-pressed=false]')`);
  const index=await lib(`(()=>{const b=el('[data-act=favorite-craft][aria-pressed=false]'); b.click();return b.dataset.index})()`);
  await ready(`!!el('[data-act=favorite-craft][data-index="${index}"][aria-pressed=true]')`);
  await lib("el('[data-act=favorite-crafts-only]').click()");
  await ready(`el('[data-act=favorite-crafts-only]')?.getAttribute('aria-pressed')==='true' &&
    all('[data-act=favorite-craft]').length===1 && el('[data-act=favorite-craft]').dataset.index==='${index}'`);
  await lib("el('[data-act=favorite-craft]').click()");
  await ready("!el('[data-act=favorite-craft]') && !!el('.empty-row')");
  await lib("el('[data-act=favorite-crafts-only]').click()");
  await ready("!!el('[data-act=favorite-craft][aria-pressed=false]')");
  console.log('PASS 制作页收藏、只看收藏、取消收藏与恢复全部');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
