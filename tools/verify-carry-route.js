'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function verifyMapLayout(ev, ready, port) {
  await ev(`window.carryNode=el('#quest-carry');
    window.layoutBefore=[el('#quest-panel').inert,el('#legend-panel').inert];
    el('#btn-settings').click();el('[data-settings-page=map]').click()`);
  assert.deepEqual(await ev(`['route-inspect','route-inactive','bigmap-hotkey','carry-position'].map(id=>el('#set-'+id).value)`),
    ['Shift+F8','F10','Shift+F10','top']);
  assert.ok(await ev("el('#set-carry-raid-position').value==='hide' && !carryNode.getClientRects().length"), '局内默认应隐藏');
  await ev(`window.setCarry=value=>{const field=el('#set-carry-raid-position');field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}))};
    el('#set-raid-immersive').click();setCarry('corner');el('#settings-close').click()`);
  await ready("carryNode.dataset.placement==='corner' && carryNode.classList.contains('folded') && carryNode.offsetHeight>0", '局内未收至左下角');
  await ev("el('#qcarry-head').click()");
  await ready("!carryNode.classList.contains('folded') && !!tile().offsetHeight", '左下角不能临时展开');
  await ev("api.setConfig({carryRaidPosition:'top'})");
  await ready(`el('#quest-panel').inert && el('#legend-panel').inert && el('#map-root > #quest-carry')===carryNode &&
    !!tile()?.querySelector('.carry-caption')?.getClientRects().length`, '沉浸模式或清单位置没有即时生效');
  assert.ok(await ev(`(() => {const r=carryNode.getBoundingClientRect();return all('#quest-carry').length===1 &&
    Math.abs(r.left+r.width/2-innerWidth/2)<3 && r.width>320 && r.height>0})()`), '顶部清单未居中');
  await ready("tile()?.querySelector('img')?.naturalWidth >= 64", '清单原图未就绪');
  const clearArt = await ev(`(() => {
    const choice=tile().parentElement, image=choice.querySelector('img');
    const stock=document.createElement('button');
    stock.className='carry-stash'; stock.textContent='仓 ×1234';
    const oldWidth=carryNode.style.width;
    try {
      choice.append(stock);
      return ['','260px'].every(width => {
        carryNode.style.width=width;
        const r=image.getBoundingClientRect();
        return r.width>=63 && r.height>=63 && carryNode.scrollWidth<=carryNode.clientWidth+1 &&
          [...choice.querySelectorAll('.carry-caption,.carry-meta,.carry-stash')].every(el => {
            const q=el.getBoundingClientRect();
            return q.left>=r.right || q.top>=r.bottom;
          });
      });
    } finally { stock.remove(); carryNode.style.width=oldWidth; }
  })()`);
  assert.ok(clearArt, '正常和窄窗下名称、数量、队号、库存都应避开原图');
  assert.ok(await ev("el('#qcarry-expand').hidden && el('#qcarry-body').scrollHeight<=el('#qcarry-body').clientHeight+1"),'顶部未完整展开');
  await ev("el('#quest-edge').click();api.setConfig({carryPosition:'top'})");
  await ready("!el('#quest-panel').inert && el('#map-root > #quest-carry')===carryNode", '临时打开侧栏失效');
  await ev("api.bigmapToggle()");
  const big = await waitForTarget(port,t=>t.url.includes('map.html?bigmap'));
  const full = expr => evaluate(big.webSocketDebuggerUrl,expr);
  assert.ok(await waitFor(()=>full(`window.__view?.detail && document.querySelector('#map-root > #quest-carry .qcarry-chip') &&
    document.querySelector('#quest-panel').inert && document.querySelector('#legend-panel').inert`), 12000), '独立大地图未应用沉浸布局');
  const drag = await full(`(async()=>{
    const v=__view, el=v.el, w=v.worldG, base=w.getAttribute('transform');
    const fire=(type,x)=>el.dispatchEvent(new MouseEvent(type,{clientX:x,clientY:330,button:1,bubbles:true,cancelable:true}));
    fire('mousedown',410);fire('mousemove',485);fire('mousemove',615);
    await new Promise(r=>requestAnimationFrame(r));
    const start = w.getScreenCTM().e;
    const preview = w.getAttribute('transform')===base && v.svg.style.transform===v.overlaySvg.style.transform &&
      v.svg.style.transform.includes('205px') && getComputedStyle(v.svg).overflow==='visible';
    fire('mouseup',615);
    const end = w.getScreenCTM().e;
    const head=document.querySelector('#bigmap-head'), box=document.querySelector('#quest-carry');
    return [preview, !v.svg.style.transform && !v.overlaySvg.style.transform && base!==w.getAttribute('transform'),
      Math.abs(start-end)<1, box.getBoundingClientRect().top>=head.getBoundingClientRect().bottom];
  })()`);
  assert.deepEqual(drag,[true,true,true,true],'全屏拖图应同步平移、松手位置不跳、清单不挡标题');
  // 两份 renderer 不能互相覆盖已勾选的剧情进度。
  await full("document.querySelector('#quest-edge').click();document.querySelector('#story-open').click()");
  assert.ok(await waitFor(()=>full("!!document.querySelector('.story-card')"),8000));
  await full(`[...document.querySelectorAll('.story-card')].find(b=>b.textContent.includes('无名者')).click();
    window.whiteCardRow=()=>[...document.querySelectorAll('#story-steps .qb-row')].find(r=>r.textContent.includes('实验室访问钥匙卡'))`);
  assert.ok(await waitFor(()=>full("whiteCardRow()?.querySelector('.qb-sources summary')?.textContent.includes('制作')"),8000),'无名者白卡获取方法未显示');
  const supply = await full(`(() => {
    const row=whiteCardRow(), d=row.querySelector('.qb-sources');
    const result={summary:d.querySelector('summary').textContent, lazy:!d.open && !d.querySelector('.supply-offer')};
    d.querySelector('summary').click();
    return result;
  })()`);
  assert.deepEqual(supply,{summary:'商人直购 · 兑换 · 制作',lazy:true});
  assert.ok(await waitFor(()=>full("whiteCardRow().textContent.includes('情报中心 2 级')"),5000));
  assert.ok(await full(`(() => {
    const row=whiteCardRow();
    const craft=[...row.querySelectorAll('.supply-offer')].find(el=>el.textContent.includes('情报中心'));
    craft.querySelector('summary').click();
    return ['大妈','兑换','制作 ×3','40 分钟','工具'].every(s=>row.textContent.includes(s)) &&
      craft.open && row.scrollWidth<=row.clientWidth+1;
  })()`),'白卡的商人、批次、工具和时长应可展开查看且不溢出');
  console.log('PASS 无名者白卡的直购、兑换与制作，收起时只显示途径，展开可看材料与工具');
  const key = await full(`(() => {
    [...document.querySelectorAll('.story-card')].find(b=>b.textContent.includes('塔科夫之旅')).click();
    const lab = [...document.querySelectorAll('#story-steps .story-parallel')].find(g=>g.textContent.includes('搜查实验室机房'));
    const checks = [...lab.querySelectorAll('input[data-obj]')];
    if (checks.length !== 3 || lab.querySelectorAll('.story-jump').length < 3) throw Error('实验室三项目标或定位缺失');
    checks[2].click();
    if (checks[0].checked || checks[1].checked || !checks[2].checked ||
        lab.querySelector('.story-parallel-count').textContent !== '1 / 3') throw Error('办公室误完成其他目标');
    document.querySelector('#story-steps [data-obj]').click();
    [...document.querySelectorAll('.story-card')].find(b=>b.textContent.includes('陨落星辰')).click();
    const box = document.querySelector('#story-steps [data-obj]');
    if (box.checked) throw Error('隔离进度应为空');
    box.click();
    document.querySelector('#story-close').click();
    return box.dataset.obj;
  })()`);
  await ready(`__story.checked.has('${key}')`, '大地图的剧情进度未同步至主窗口');
  await ev("el('#story-open').click();all('.story-card').find(b=>b.textContent.includes('陨落星辰')).click()");
  await ready(`el('[data-obj="${key}"]')?.checked`, '主窗剧情步骤未更新');
  await ev(`el('[data-obj="${key}"]').click();el('#story-close').click()`);
  assert.ok(await waitFor(()=>full(`!__story.checked.has('${key}')`),8000),'反向取消未同步');
  await full("api.bigmapClose()");
  await ev("el('#btn-settings').click();el('[data-settings-page=map]').click();setCarry('sidebar');el('#set-raid-immersive').click();el('#settings-close').click()");
  await ready("el('.quest-content > #quest-carry')===carryNode && layoutBefore.every((v,i)=>v===el(i?'#legend-panel':'#quest-panel').inert)", '关闭沉浸模式未还原原有布局');
  console.log('PASS 全屏拖图、沉浸模式、临时展开、顶部清单、恢复侧栏和快捷键回填');
}

async function verifyCustomsSupply(base) {
  const dump = require('../data/quests-dump.json');
  // 第一阶段只需上交 220 钥匙，第二阶段才需要带进宿舍开门。
  const checked = ['水瓶座行动', '化学品 - 2', '金色失物', '愿者上钩', '急先锋', '向导',
    '火线速递', '损失惨重', '情报就是力量'].map(name => dump.tasks.find(t => t.name === name).id);
  const item = name => Object.keys(dump.items).find(id => (dump.items[id].name || dump.items[id]) === name);
  const map = require('../data/maps-dump.json').maps.find(m => m.detail.key === 'customs').detail.id;
  const profile = makeProfile('carry-supply-', {
    gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    playerStatusByMode:{pve:{pmcLevel:11,traders:{ [require('../renderer/common/player-state').TRADER_IDS.jaeger]:{level:1} }}},
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    quests:{ carryOpen:true, checkedOnly:true, byMode:{ pve:{ checked } } },
  });
  let app;
  try {
    require('../src/quest-inventory').createQuestInventoryStore(profile.userData).setCounts({ mode:'pve',
      rows:[{ itemId:item('Zibbo打火机'), total:2, fir:1, expected:0 },
        { itemId:item('宿舍220房间钥匙'), total:2, fir:1, expected:0 }] });
    const port = await nextFreePort(base);
    const result = await launchReady({ port, userData:profile.userData,
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      logFile:profile.path('electron.log'), match:t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    const ready = async expr => assert.ok(await waitFor(() => ev(expr),12000),expr);
    await ready('window.__quest?.dump && !!window.__view');
    await ev(`window.el=s=>document.querySelector(s);
      window.tile=name=>el('#qcarry-body .qcarry-chip[aria-label*="'+name+'"]');
      api.gotoMap({id:${JSON.stringify(map)}})`);
    await ready(`__view.detail?.key==='customs' && tile('206')?.innerText.includes('双层宿舍楼') &&
      tile('220')?.innerText.includes('三层宿舍楼') && tile('303')?.innerText.includes('三层宿舍楼')`);
    assert.ok(await ev("tile('303').dataset.tasks.includes('金色失物') && !tile('拖车停车场')"),
      '金色失物的两处目标都在 303 室，不应再要求工棚钥匙');
    const card = item('TerraGroup实验室访问钥匙卡');
    const prices = await ev(`api.carrySupply('pve', ['${card}']).then(data=>data['${card}'].offers)`);
    assert.ok(prices.some(s => s.includes('大妈') && s.includes('₽')), '实验室白卡缺少大妈报价');
    assert.ok(prices.some(s => s.includes('兑换 ×2') && s.includes('×35') && s.includes('按比例折算')), '白卡按整批核对 GP');
    await ev(`window.oldKey=tile('220'); window.stockLabel=()=>oldKey.parentElement.querySelector('.carry-stash')?.title;
      api.questInventoryAdjust({mode:'pve',itemId:'${item('宿舍220房间钥匙')}',delta:1,basis:'nonFir'})`);
    await ready("stockLabel()?.includes('仓库 3')");
    assert.ok(await ev("oldKey===tile('220') && oldKey.parentElement.querySelectorAll('.carry-stash').length===1"),
      '库存变化只更新可拿数量，不能重建原格或叠加按钮');
    await ev(`window.oldTile=tile('206'); window.oldGroup=oldTile.closest('.qcarry-row');
      el('.quest-row[data-task-id="${checked[5]}"] .quest-task-skip').click()`);
    await ready('__quest.hiddenObjectives.size > 0');
    assert.ok(await ev("oldGroup === tile('206').closest('.qcarry-row')"), '无关任务暂停不应重建清单');
    await ev(`window.oldSize=document.querySelectorAll('.qcarry-chip').length;
      el('.quest-row[data-task-id="${checked[4]}"] .quest-task-skip').click()`);
    await ready("document.querySelectorAll('.qcarry-chip').length < oldSize");
    assert.ok(await ev("oldTile === tile('206')"), '其它物品变化不应换掉钥匙节点');
    await ready("!!tile('Zibbo')?.parentElement.querySelector('.carry-stash')");
    assert.ok(await ev(`(() => {
      const row=tile('Zibbo').parentElement;
      const center = sel => { const r=row.querySelector(sel).getBoundingClientRect(); return r.top + r.height / 2; };
      return Math.abs(center('.carry-stash')-center('.carry-meta b'))<3;
    })()`), '需求和可拿数量应在同一行');
    await ev(`tile('206').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
      el('.carry-pop .carry-lock').click()`);
    await ready(`__view.libraryKey?.keyId==='${item('宿舍206房间钥匙')}' && !!el('.quest-row[data-task-id="${checked[0]}"] .quest-detail')`);
    console.log('PASS 宿舍楼栋、白卡报价、无关暂停保留节点、库存对齐和开锁定位');
    const interchange = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='interchange').detail.id;
    await ev(`api.gotoMap({id:${JSON.stringify(interchange)}})`);
    await ready("__view.detail?.key==='interchange' && !!tile('6B47') && !!tile('WIFI') && !!tile('OLI物流')");
    const fit = await ev(`(() => {
      const box = el('#quest-carry'), body = el('#qcarry-body'), style = getComputedStyle(box);
      const row = tile('6B47').closest('.qcarry-chips'), group = row.closest('details');
      const panel = box.getBoundingClientRect(), map = el('#map-root').getBoundingClientRect();
      const center = map.left + (map.width + parseFloat(style.marginLeft) - parseFloat(style.marginRight)) / 2;
      const last = row.lastElementChild.getBoundingClientRect(), first = row.firstElementChild.getBoundingClientRect();
      const fits = last.top > first.top || Math.abs(last.right - row.getBoundingClientRect().right) < 1;
      const clear = [box,body,row].every(n=>n.scrollWidth<=n.clientWidth+1);
      const alpha = parseFloat(style.backgroundColor.split(',')[3]);
      const wasOpen = group.open;
      try {
        group.open = false;
        return [fits, clear, Math.abs(panel.left+panel.width/2-center)<1, alpha>0 && alpha<.95,
          panel.width<450 || box.getBoundingClientRect().width<panel.width];
      } finally { group.open = wasOpen; }
    })()`);
    assert.deepEqual(fit,[true,true,true,true,true], '顶部半透明清单应按最宽展开组居中，折叠组不占列');
    const labels = await ev(`['6B47','ComTac','Gzhel','WIFI','OLI物流'].map(name=>{
      const item=tile(name), text=item.querySelector('.carry-caption');
      const before=text.getBoundingClientRect(), meta=item.querySelector('.carry-meta').getBoundingClientRect();
      item.parentElement.dispatchEvent(new PointerEvent('pointerenter',{clientX:360,clientY:220}));
      const original=el('.carry-pop')?.innerText.includes(item.querySelector('img').alt);
      item.parentElement.dispatchEvent(new PointerEvent('pointerleave'));
      return [text.textContent,original,before.width>0 && before.bottom<=meta.top+1 &&
        text.scrollWidth<=text.clientWidth+1 && text.scrollHeight<=text.clientHeight+1 && before.height<=35];
    })`);
    assert.deepEqual(labels,['6B47 头盔','ComTac2 耳机','Gzhel-K 小灰甲','WiFi 摄像头','OLI 物流钥匙']
      .map(name=>[name,true,true]),'立交桥右侧简称不得截断，悬浮须保留完整原名');
    console.log('PASS 立交桥五种任务物品右侧简称完整可见，悬浮保留原名');
    const openKey = () => ev(`tile('OLI物流').dispatchEvent(new MouseEvent('contextmenu',
      {bubbles:true,button:2,cancelable:true,clientX:innerWidth-4,clientY:innerHeight-4}))`);
    const oli = await ev("tile('OLI物流').dataset.itemLabel");
    await ev(`window.originalOli=tile('OLI物流'); window.oliGate=()=>originalOli.parentElement.querySelector('.carry-tier');
      el('#btn-settings').click(); el('[data-settings-page=map]').click();
      window.accessMode=value=>{ const field=el('#set-carry-access');field.value=value;
        field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true})); }`);
    await ready("oliGate()?.innerText.includes('25') && el('#set-carry-access').value==='auto'");
    await ev("accessMode('never')");
    await ready("!oliGate() && originalOli===tile('OLI物流')");
    await ev("accessMode('auto'); el('#settings-close').click()");
    await ready("oliGate()?.innerText.includes('25') && originalOli===tile('OLI物流')");
    await openKey();
    await ready(`el('.carry-pop .trader-portrait[data-slug=jaeger]')?.naturalWidth>0 &&
      el('.supply-tier')?.textContent==='III' && el('.supply-head .supply-status')?.dataset.status==='locked' &&
      el('.supply-summary .supply-brief')?.innerText.includes('3 种材料')`);
    assert.ok(await ev(`(() => {
      const report=el('.carry-pop.interactive .carry-report'), cards=[...report.querySelectorAll('details.supply-offer')];
      return cards.length && cards.every(card=>!card.open) &&
        ['.carry-choices','.carry-source'].every(sel=>el(sel).getBoundingClientRect().bottom<=report.getBoundingClientRect().top);
    })()`), '配方应默认收起，勾选和来源任务应在报价上方');
    await ev("el('.supply-summary').click()");
    await ready(`el('details.supply-offer[open] .supply-materials')?.children.length===3 &&
      el('.carry-pop.interactive').getBoundingClientRect().bottom<=innerHeight`);
    assert.ok(await ev(`(() => {
      const menu=el('.carry-pop.interactive'), rect=menu.getBoundingClientRect();
      const parts=[...menu.querySelectorAll('details.supply-offer[open] .supply-material')];
      return menu.querySelectorAll('details.supply-offer[open]').length===1 && parts.length===3 &&
        rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight &&
        menu.scrollWidth<=menu.clientWidth+1 && parts.every(row=>row.scrollWidth<=row.clientWidth+1 &&
          row.querySelector('.supply-have').offsetLeft===parts[0].querySelector('.supply-have').offsetLeft);
    })()`), '右下角浮窗或材料列越界');
    await ev("el('.carry-pop .carry-task').click()");
    await ready(`!!el('.quest-row[data-task-id="${checked[7]}"] .quest-detail') && !el('.carry-pop')`);
    await openKey();
    await ev("el('.carry-pop .carry-lock').click()");
    await ready(`__view.libraryKey?.keyId==='${oli}' && !!el('.quest-row[data-task-id="${checked[7]}"] .quest-detail')`);
    await openKey();
    await ev("el('.carry-pop .carry-library').click()");
    const target = await waitForTarget(port, t => t.url.includes('library.html'));
    const lib = expr => evaluate(target.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>lib(`!!document.querySelector('#detail [data-key-id="${oli}"]')`),10000),
      '资料库未选中 OLI 物流钥匙');
    await openKey();
    await ready("!!el('.carry-pop details.supply-offer:not([open]) .supply-summary')");
    await ev("el('.carry-pop .supply-summary').click()");
    const material = await ev(`(() => {
      const button=el('.carry-pop details[open] .supply-material button'), name=button.querySelector('img').alt;
      button.click();
      return name;
    })()`);
    assert.ok(await waitFor(()=>lib(`document.querySelector('#detail .detail-name')?.textContent===${JSON.stringify(material)}
      && !!document.querySelector('#detail [data-inspect-item]')`),10000), '材料没有打开物品详情');
    await ev("api.setPlayerStatus('pve',{pmcLevel:26,traders:{}})");
    await ready("!tile('OLI物流').parentElement.querySelector('.carry-tier')");
    await ev("api.setConfig({carryAccess:'always'})");
    await ready("tile('OLI物流').parentElement.querySelector('.carry-tier.available')?.textContent.includes('25')");
    console.log('PASS 耶格头像、等级和状态，逐行材料、来源任务、门锁和资料库实际跳转');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}

async function verifyRestaurant(ev, ready, shots, id) {
  await ev(`el('#quest-q').value='好吃到上瘾'; el('#quest-q').dispatchEvent(new Event('input'));
    window.recipeTask=()=>__quest.tasksById.get('${id}');
    window.recipeBox=()=>el('.quest-row[data-task-id="${id}"] .quest-check-hit input')`);
  await ready('!!recipeBox() && recipeTask()?.objectives[0].spots.length===4','白鲸餐厅任务未出现');
  await ev('if (!recipeBox().checked) recipeBox().click()');
  await ready(`__quest.checked.has('${id}') && recipeTask().objectives[0].spots.every(p=>p.locationHint)`, '白鲸餐厅点位缺少位置说明');
  // 二楼可以直接排查，三楼点位要先在清单里确认持有经理办公室钥匙。
  await ready("all('.qcarry-chip').some(t=>t.dataset.tasks.includes('好吃到上瘾'))", '缺少白鲸餐厅办公室钥匙');
  await ev(`all('.qcarry-chip').find(t=>t.dataset.tasks.includes('好吃到上瘾'))
    .dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}))`);
  await ready("__quest.carried.has('k:'+recipeTask().objectives[0].spots[1].entrancePoint.keyId)",'办公室钥匙未记为已带');
  const point = await ev('(({x,y,z})=>({x:x-2,y,z:z+2}))(recipeTask().objectives[0].spots[1])');
  writeShot(shots,point);
  await ready(`Math.abs(__view.player?.x - (${point.x}))<0.1`, '餐厅内测试定位未生效');
  await ev(`if (!el('#btn-route').classList.contains('active')) el('#btn-route').click();
    setRouteEnd('none')`);
  for (const [n,hint] of [[2,'三楼，在酒吧吧台下面的柜子里'],[3,'三楼厨房里，四个水槽右边的橱柜内']]) {
    await ready(`api.getState().then(s=>{
      const p=s.localRoute?.points[1], spot=recipeTask().objectives[0].spots[${n-1}];
      return p?.label.includes('白鲸餐厅') && p.label.includes('点位${n}') && Math.hypot(p.x-spot.x,p.z-spot.z)<0.1;
    })`, '导航没有选中白鲸餐厅第 '+n+' 处');
    assert.equal(await ev(`(() => {
      const loc=el('#route-summary #route-location');
      return !loc.hidden && loc.getClientRects().length && loc.scrollWidth<=loc.clientWidth+1 && loc.textContent;
    })()`),hint,'顶部规划位置缺失、溢出或串到其他点位');
    if (n===2) await ev("el('#route-inspect').click()");
  }
  await ev("el('#route-clear').click()");
  console.log('PASS 白鲸餐厅第 2 处是酒吧吧台，第 3 处是三楼厨房四个水槽右边的橱柜');
}

async function verifyMarkerArrival(ev, ready, shots) {
  const point = await ev(`(() => {
    if (el('#legend-destination').hidden) el('#legend-navigate').click();
    const category=el('#legend-category'), select=el('#legend-point');
    for (const opt of category.options) {
      category.value=opt.value; category.dispatchEvent(new Event('change'));
      const option = [...select.options].find(o => JSON.parse(o.value).slice(1).every(Number.isFinite));
      if (!option) continue;
      select.value=option.value;
      const [,x,y,z]=JSON.parse(option.value);
      return {x,y,z};
    }
  })()`);
  assert.ok(point, '没有可定位的图例点');
  writeShot(shots, {...point,x:point.x+2});
  await ready(`Math.abs(__view.player.x-(${point.x}+2))<0.1`,'图例附近未定位');
  await ev("el('#legend-direct').click()");
  await ready("!el('#route-complete').hidden && el('#route-complete').textContent==='确认到达' && el('#route-inspect').hidden",'图例未显示独立确认入口');
  await ev("el('#route-complete').click()");
  await ready("el('#route-summary').hidden",'确认到达后仍在直接导航');
  await ev("el('#legend-via').click()");
  await ready("!!el('#route-markers button')",'没有加入顺路图例');
  writeShot(shots, {...point,x:point.x+1});
  await ready(`Math.abs(__view.player.x-(${point.x}+1))<0.1 && !el('#route-markers button')`,'经过同层图例没有自动到达');
  await ev("el('#route-clear').click()");
  console.log('PASS 图例确认到达和顺路自动到达');
}

async function run() {
  const base = Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1] || 9478);
  await verifyCustomsSupply(base);
  const tasks = require('../data/quests-dump.json').tasks;
  const ids = ['兽医也是医', '芭蕾舞者'].map(name => tasks.find(t => t.name === name).id);
  const profile = makeProfile('carry-route-', {
    autoUpdateCheck: false, gameInputSetupDone: true, gameMode: 'pve', carryReminder: false, autoShowMap: false,
    experimentalScreenshot: false, goonAlert: false, minimizeToTray: false, miniVisible: true, miniRadar: true,
    routeTracking: { enabled: true, exitOnly: false },
    prestigeByMode: { pve: { prestigeLevel: 2 } },
    quests: { checkedOnly: true, taskColors: true, byMode: { pve: { checked: ids } } },
  });
  let app;
  try {
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const dir = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(dir);
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0,23).replace('T',' ');
    fs.writeFileSync(path.join(dir, session + ' application_000.log'), [
      'scene preset path:maps/city_preset.bundle rcid:city.scenespreset.asset',
      "TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-carry, Side: Usec'",
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94', 'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg => stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n').join(''));
    for (const restart of [false, true]) {
      const port = await nextFreePort(base);
      const result = await launchReady({ port, userData: profile.userData,
        args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
      app = result.app;
      const ev = expr => evaluate(result.target.webSocketDebuggerUrl,expr);
      const ready = async (expr,label) => assert.ok(await waitFor(() => ev(expr),12000),label);
      await ready("window.__view?.detail?.key === 'streets-of-tarkov' && window.__quest?.dump && __quest.checked.size === 2", '街区或已接任务未就绪');
      await ev(`window.el = s => document.querySelector(s);
        window.all = s => [...document.querySelectorAll(s)];
        window.row = () => el('.quest-row[data-task-id="${ids[0]}"]');
        window.setRouteEnd = value => {
          const end=el('#route-end');
          end.value=value;
          end.dispatchEvent(new Event('change',{bubbles:true}));
        };
        window.tile = () => all('#qcarry-body .qcarry-chip').find(t => t.dataset.tasks.includes('兽医也是医'));
        window.openCarry = () => tile().dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true,clientX:100,clientY:220}));
        window.detailOpen = () => { if (!row().querySelector('.quest-detail')) row().querySelector('.quest-row-name').click(); };
        if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()`);
      await ready('!!row()?.querySelector(".quest-task-skip")', '任务参与选择未出现');
      if (!restart) {
        await ready('!!tile()', 'X 光检查室钥匙未出现');
        await verifyMapLayout(ev, ready, port);
        await ready('!!tile()', '恢复侧栏后清单丢失');
        assert.ok(await ev(`(() => {
          const owner = tile().parentElement;
          owner.dispatchEvent(new PointerEvent('pointerenter',{clientX:100,clientY:150}));
          owner.dispatchEvent(new PointerEvent('pointermove',{clientX:120,clientY:180}));
          const p = el('.carry-pop').getBoundingClientRect();
          openCarry();
          const badge = el('.carry-pop.interactive .carry-task .quest-row-color.show');
          const strip = row().querySelector('.quest-row-color.show');
          return p.x === 132 && p.y === 192 && !!badge?.dataset.number && badge.dataset.number === strip?.textContent &&
            badge.style.backgroundColor === strip.style.backgroundColor;
        })()`), '简述未跟随鼠标或来源任务编号颜色不一致');
        await ev("el('.carry-pop .carry-skip').click()");
        await ready('!tile() && __quest.hiddenObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate', '物品跳过应仅作用于本人对应子目标');
        await ev("el('#qc-inactive').click()");
        await ready('all(".quest-row").length === 1 && row()?.querySelector(".quest-pause").textContent === "恢复本局"', '临时跳过未进入恢复列表');
        await ev("row().querySelector('.quest-pause').click()");
        await ready('!row() && !!tile()', '恢复后清单或筛选未更新');
        await ev("el('#qc-inactive').click(); openCarry(); all('.carry-pop label').find(l => l.textContent.includes('局里搜')).querySelector('input').click()");
        await ready('!!el(".qcarry-packed [data-search=true]") && __quest.carried.size === 0', '局里搜未移出待带或被当作真持钥');
        assert.ok(await ev('el("#qcarry-count").textContent.includes("局里搜 1")'), '收起清单仍要提示本局需要搜钥匙');
        await ready('window.api.checkGameInput().then(v => v && v.lastShot === null)', '初次监听不应回报历史截图');
        fs.writeFileSync(path.join(profile.shots, 'no-coordinates.png'), 'fixture');
        await ready("window.api.checkGameInput().then(v => v?.lastShot?.status === 'no-coordinates')", '未提示截图文件名缺少坐标');
        writeShot(profile.shots, { x: 86, z: -11, y: 3 });
        await ready('!!__view.player', '测试定位未生效');
        await ready("window.api.checkGameInput().then(v => v?.lastShot?.status === 'position')", '未回报已收到定位坐标');
        await ready("el('#btn-route').classList.contains('active')", '开启顺路后首张定位没有自动启动导航');
        await ready(`api.getState().then(s => s.localRoute?.points.length>2 &&
          s.localRoute.points.every(p=>!p.label.includes('搜钥匙')))`, '偏远的 X 光室刷点不应带人绕路');
        // 先去诊所，门前刷点离路线较远，贴着诊所的 #1、#2 在门锁投影之后。
        await ev("setRouteEnd('none')");
        writeShot(profile.shots, { x:200, z:60, y:3 });
        await ready(`api.getState().then(s=>s.localRoute?.points[0]?.x===200 &&
          s.localRoute.points[1]?.label.includes('兽医诊所') && !s.localRoute.points.some(p=>p.label.includes('搜钥匙')))`,
          '过门后才会经过的刷点不应插在诊所前');
        // 固定实际撤离点，起点到兽医诊所一段会先经过 #4、#5，排查一处仍有另一处可选。
        await ev("setRouteEnd([...el('#route-end').options].find(o=>o.value!=='auto' && o.text.includes('受损的房屋')).value)");
        writeShot(profile.shots, { x:170, z:115, y:3 });
        await ready('el("#route-status").textContent.includes("搜钥匙")', '顺路未先导航到钥匙刷点');
        const mini = await waitForTarget(port, t => t.url === 'app://renderer/minimap.html');
        assert.ok(mini, '雷达未启动');
        const radar = expr => evaluate(mini.webSocketDebuggerUrl, expr);
        const label = 'document.querySelector("#mini-nav-info").textContent';
        assert.ok(await waitFor(() => radar(label + '.includes("下一站 搜钥匙")')), '雷达未显示找钥匙站名');
        const layout = await ev(`(() => {
          const bar = el('#route-summary'), title = el('#route-status');
          const rect = s => el(s).getBoundingClientRect();
          const original = title.textContent;
          title.textContent = '下一站 ' + '在海关使用 MS2000 指示器标记拖车停车场'.repeat(5);
          const rows = rect('#route-status').bottom <= rect('#route-metrics').top &&
            rect('#route-metrics').bottom <= rect('#route-mode').top && title.scrollWidth > title.clientWidth;
          const fits = [680,420,305].every(width => {
            bar.style.width = width + 'px';
            return bar.scrollWidth <= bar.clientWidth + 1 && rect('#route-status').width > 80;
          });
          bar.style.removeProperty('width');
          title.textContent = original;
          el('#route-fold').click();
          const folded = !rect('#route-mode').width && !rect('#route-complete').width && !!rect('#route-status').width;
          el('#route-fold').click();
          return [rows, fits, folded, !!rect('#route-complete').width];
        })()`);
        assert.deepEqual(layout, [true,true,true,true], '下一站、路程、选项应分行显示，窄窗不溢出并可折叠');
        const first = await ev('api.getState().then(s => s.localRoute.points[1])');
        await ev(`window.atXraySpawn = (p,n) => __view.markersOfGroup('wikiKey',true)
          .some(m=>m.label.endsWith('#'+n) && m.keyItems?.some(i=>__quest.keyRoutes[0].ids.includes(i.id)) &&
            Math.hypot(m.x-p.x,m.z-p.z)<0.01)`);
        assert.ok(await ev('api.getState().then(s=>atXraySpawn(s.localRoute.points[1],4))'),'首站不是沿途的 X 光室第 4 处刷点');
        await ev("el('#route-inspect').click()");
        await ready(`api.getState().then(s => {const p = s.localRoute.points[1]; return p.label.includes('搜钥匙') && atXraySpawn(p,5) &&
          (p.x !== ${first.x} || p.z !== ${first.z})})`, '排查后未切到沿途的第 5 处刷点');
        console.log('PASS 偏远和过门后的钥匙不插入路线，沿途第 4、5 处可连续排查');
        await ev("el('#route-complete').click()");
        await ready(`api.getState().then(s=>__quest.carried.size===1 && s.localRoute?.points.some(p=>p.label.includes('去开门')))`,
          '确认找到钥匙后，实际路线缺少门锁站');
        await ev("setRouteEnd('none')");
        await ready(`api.getState().then(s => {
          const p = s.localRoute.points[1];
          return __quest.carried.size === 1 && p.label.includes('去开门') && __view.markersOfGroup('lock',true)
            .some(m => Math.hypot(m.x - p.x, m.z - p.z) < 0.01 && __quest.keyRoutes[0].ids.includes(m.keyId));
        })`, '确认持钥后未导航到对应门锁');
        assert.ok(await waitFor(() => radar(label + '.includes("下一站 去开门")')), '雷达仍显示上个目标');
        // 取当前真实路线，加一个雷达视野内的本机入口。只验屏幕上的线段，不写入口到本机存储。
        await ev(`api.getState().then(s => {
          const [start, door] = s.localRoute.points;
          const entrancePoint = {x:start.x-15, y:start.y, z:start.z+12};
          __view.setRoute({points:[start, {...door, entrancePoint}]}, {mode:'terrain'});
        })`);
        const bends = 'document.querySelector("#mini-nav-line").points.numberOfItems';
        assert.ok(await waitFor(() => radar(bends + ' >= 3')), '雷达没有复用本机入口折线');
        await ev("el('#btn-settings').click(); el('[data-settings-page=map]').click(); el('#set-mini-route-terrain').click()");
        assert.ok(await waitFor(() => radar(bends + ' === 2')), '关闭雷达折线没有切回直线');
        await ev("el('#set-mini-route-terrain').click(); el('#settings-close').click()");
        assert.ok(await waitFor(() => radar(bends + ' >= 3')), '重新开启雷达折线未生效');
        await ev("el('#route-inspect').click()");
        await ready('!el("#route-status").textContent.includes("去开门")', '到门口未恢复任务顺路');
        await ev("el('#route-clear').click(); detailOpen()");
        await ready('!!row().querySelector(".quest-obj-actions .quest-pause")', '子目标无暂停入口');
        await ev("row().querySelector('.quest-obj-actions .quest-pause').click()");
        await ready('__quest.pausedObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate', '子目标暂停未显示部分参与');
        await ev("el('#quest-skip-all').click(); el('#quest-restore').click()");
        await ready('__quest.pausedObjectives.size === 1 && !__quest.hiddenObjectives.size', '恢复本局误清多局暂停');
        assert.ok(await waitFor(() => JSON.parse(profile.read('settings.json')).quests.byMode.pve.pausedObjectives?.length === 1), '暂停未写入当前模式');
      } else {
        assert.ok(await ev('__quest.pausedObjectives.size === 1 && row().querySelector(".quest-task-skip").indeterminate'), '重启丢失子目标暂停');
        await ev("el('#qc-inactive').click(); detailOpen()");
        await ready('!!row()?.querySelector(".quest-obj-actions .quest-pause.paused")', '筛选中没有暂停的子目标');
        await ev("row().querySelector('.quest-obj-actions .quest-pause.paused').click()");
        await ready('!row() && __quest.pausedObjectives.size === 0', '无法单独恢复子目标');
        await ev("el('#qc-inactive').click(); row().querySelector('.quest-pause').click(); el('#qc-inactive').click()");
        await ready('__quest.pausedObjectives.size > 1 && row().querySelector(".quest-pause").textContent === "恢复参与"', '整项暂停未生效');
        await ev("row().querySelector('.quest-pause').click()");
        await ready('!row() && __quest.pausedObjectives.size === 0 && __quest.checked.size === 2', '整项恢复失败');
        await ev("el('#qc-inactive').click(); detailOpen(); row().querySelector('.quest-ignore-btn').click()");
        await ready(`api.getConfig().then(c=>c.quests.byMode.pve.ignored.includes('${ids[0]}') && !c.quests.byMode.pve.checked.includes('${ids[0]}'))`, '不想做未同步到查价进度');
        await ev(`if (!el('#quest-search-all').checked) el('#quest-search-all').click();
          el('#quest-q').value = '飞行记录仪'; el('#quest-q').dispatchEvent(new Event('input'))`);
        await ready("el('#quest-stories[open] .quest-story-row')?.textContent.includes('陨落星辰')", '剧情任务未按物品筛选');
        await ev("el('#quest-stories .quest-story-row .story-details').click()");
        await ready("!!el('#info-card:not(.hidden) .story-card-body')", '剧情详情未打开攻略卡');
        await ev("el('#info-card .story-full').click()");
        await ready("el('#story-dialog').open && el('#story-detail-title').textContent==='陨落星辰'", '未打开对应章节');
        await ev(`all('#story-steps .story-step').find(s=>s.textContent.includes('从飞机上回收飞行记录仪')).querySelector('input').click();
          el('#story-close').click()`);
        await ready("el('.quest-story-row')?.textContent.includes('将飞行记录仪留在指定交货位置')", '剧情任务进度未随勾选联动');
        await ev(`el('#quest-q').value = '新起点'; el('#quest-q').dispatchEvent(new Event('input'));
          window.stage3 = () => all('.quest-row').find(r => __quest.tasksById.get(r.dataset.taskId)?.prestigeStage === 3)`);
        await ready('!!stage3()', '未找到 PVE 三转新起点');
        const stageId = await ev("stage3().dataset.taskId");
        await ev("stage3().querySelector('.quest-row-name').click()");
        await ready("!!stage3()?.querySelector('.quest-ignore-btn')", '未接任务缺少不想做入口');
        await ev("stage3().querySelector('.quest-ignore-btn').click()");
        await ready(`api.getConfig().then(c=>c.quests.byMode.pve.ignored.includes('${stageId}') && !c.quests.byMode.pve.done.includes('${stageId}'))`, '三转任务未按 ID 保存不想做');
        await verifyRestaurant(ev, ready, profile.shots, tasks.find(t=>t.name==='好吃到上瘾').id);
        await verifyMarkerArrival(ev, ready, profile.shots);
        await ev(`window.outsidePanels=[el('#quest-panel').inert,el('#legend-panel').inert];
          api.setConfig({raidImmersive:true,carryPosition:'sidebar',carryRaidPosition:'top'})`);
        await ready("el('#quest-panel').inert && el('#legend-panel').inert && !!el('#map-root > #quest-carry')", '未进入局内布局');
        const endStamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,23).replace('T',' ');
        fs.appendFileSync(path.join(dir, session + ' application_000.log'), endStamp + '|1.1.5.1.47473|Info|application|MainMenuShown\n');
        await ready(`api.getState().then(s => !s.raidActive && !s.raidMapId && !!el('.quest-content > #quest-carry') &&
          outsidePanels.every((v,i)=>v===el(i?'#legend-panel':'#quest-panel').inert))`, '菜单日志未恢复局外布局');
        console.log('PASS 剧情步骤联动，回到主菜单后自动退出沉浸模式和局内清单');
      }
      await ev('setTimeout(() => window.close(),100)');
      assert.ok(await waitFor(() => !app.alive,10000), '隔离客户端未退出');
    }
    console.log('PASS 街区清单、局里搜、门锁顺路、雷达目标、筛选及重启后整项和子目标恢复');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
