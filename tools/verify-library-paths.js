'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { cdp, evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');
const { holidayIds } = require('../renderer/common/christmas-rules');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19567);
  const report = createReport('资料库跨页操作');
  const { items,categories } = require('../data/economy-dump.json');
  const find = name=>items.find(it=>it.name===name || it.short===name);
  const key = find('C-3'), sausage = find('咸狗牛肉肠'), mayo = find('蛋黄酱');
  const food = categories.find(c=>c.handbook && c.name==='食物');
  const ice = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='icebreaker').detail;
  const lock = ice.locks.find(l=>l.key?.id===key.id).position;
  const alk = find('碱'), fish = find('鲱鱼罐头'), drum = find('RPK-16 5.45x39 95发弹鼓');
  const recipe = require('../data/market-dump.json').barters.find(r=>r.mode==='pve' &&
    r.reward.some(i=>i.item===drum.id) && r.require.some(i=>i.item===fish.id));
  const profile = makeProfile('sunmap-library-paths-', {
    gameMode:'pve', libraryLegacyRecipes:true, gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false, priceReasons:true,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false, libraryWideDetail:false,
    quests:{checkedOnly:true, byMode:{pve:{checked:[holidayIds['圣诞晚餐']]}}},
  });
  let app;
  try {
    const started = await launchReady({port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app = started.app;
    const map = expr=>evaluate(started.target.webSocketDebuggerUrl,expr);
    const ready = async (run,expr,title)=>{
      if (!await waitFor(()=>run(expr),12000)) throw Error(title);
      report.check(title,true);
    };
    await ready(map, '!!window.__view && !!window.__quest?.dump','隔离地图已载入任务');
    await map("api.openLibrary({tab:'items',mode:'pve'})");
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',15000);
    const lib = expr=>evaluate(target.webSocketDebuggerUrl,expr);
    await lib(`window.el=s=>document.querySelector(s);
      window.all=s=>[...document.querySelectorAll(s)];
      window.search=value=>{el('#q').value=value;el('#q').dispatchEvent(new Event('input',{bubbles:true}))};
      window.tab=name=>el('.tab[data-tab="'+name+'"]').click();
      window.c3=()=>all('#list-host tr[data-idx]').find(row=>row.querySelector('.cell-name')?.textContent===${JSON.stringify(key.name)});
      window.current=()=>el('#detail [data-price-item]')?.dataset.priceItem;
      window.lock=()=>el('#key-extra button[data-jump-group=lock][data-jump-map="${ice.id}"]')`);
    // 某一组失败也要完成其他组的检查。
    const verify = async fn=>{
      try { await fn(); }
      catch (error) {
        report.check(fn.name,false,error.message);
        console.log(await lib(`({tab:el('.tab.active')?.dataset.tab,query:el('#q').value,item:current(),
          count:all('tr[data-idx]').length,category:el('[data-category][aria-pressed=true]')?.textContent,
          global:el('#library-search-all').checked,first:el('tr[data-idx] .cell-name')?.textContent,
          detail:el('#detail')?.innerText.slice(0,180)})`));
      }
    };
    await verify(async function filters() {
      await ready(lib, `!!el('[data-category="${food.id}"]')`,'物品分类包含食物');
      const wheel = await lib(`(()=>{
        const nav=el('#f-category nav');
        for(const group of nav.querySelectorAll('details')) group.open=true;
        const rect=nav.querySelector('button').getBoundingClientRect();
        return {x:rect.left+rect.width/2,y:rect.top+rect.height/2,top:el('.category-depth').getBoundingClientRect().top};
      })()`);
      await cdp(target.webSocketDebuggerUrl,[['Input.dispatchMouseEvent',{type:'mouseWheel',x:wheel.x,y:wheel.y,deltaX:0,deltaY:240}]]);
      await ready(lib,`el('#f-category nav').scrollTop>0 && el('.category-depth').getBoundingClientRect().top===${wheel.top} &&
        el('.list-tools').scrollTop===0`,'在分类按钮上滚轮滚动，分组下拉位置保持不变');
      await lib(`el('[data-category="${food.id}"]').click()`);
      await ready(lib,`el('[data-category="${food.id}"]')?.getAttribute('aria-pressed')==='true'`,'切换到食物分类');
      await lib("search('C-3')");
      await ready(lib,`el('[data-category="${food.id}"]')?.getAttribute('aria-pressed')==='true' &&
        !c3() && !el('#list-host tr[data-idx]')`,'食物分类内搜不到 C-3');
      const pickle = find('一罐酸黄瓜');
      await lib(`search('${pickle.id}')`);
      await ready(lib,`all('#list-host tr[data-idx]').length===1 &&
        el('#list-host .cell-name')?.textContent===${JSON.stringify(pickle.name)}`,'完整物品 ID 仍可精确检索');
      await lib("search('C-3')");
      await lib("el('#library-search-all').click()");
      await ready(lib,'!!c3() && el("#library-search-all").checked','搜索全部临时跨过食物分类');
      await lib("search('')");
      await ready(lib,`el('[data-category="${food.id}"]')?.getAttribute('aria-pressed')==='true' &&
        !!el('#list-host tr[data-idx]') && !c3()`,'清空搜索词后回到食物分类');
      await lib("search('C-3')");
      await ready(lib,'!!c3()','再次输入搜索词仍可跨分类');
      await lib("el('#library-clear-filters').click()");
      await ready(lib,`!el('#q').value && !el('#library-search-all').checked &&
        el('#f-category button[aria-pressed=true]')?.dataset.category===''`,'清空筛选同时复位分类、搜索词和范围');
    });
    await verify(async function keyPages() {
      for (const page of ['keys','items']) {
        const title = page==='keys' ? '钥匙页' : '物品页';
        await lib(`tab('${page}');el('#library-clear-filters').click();search('C-3')`);
        await ready(lib,`!!el('.tab.active[data-tab="${page}"]') && !!c3()`,title+'可检索 C-3');
        await lib('c3().click()');
        await ready(lib,`current()==='${key.id}' && all('#detail #item-supply').length===1 &&
          all('#detail #key-extra').length===1 && el('#key-extra').textContent.includes('开锁位置') &&
          lock()?.closest('tr').textContent.includes('破冰船') &&
          +lock().dataset.jumpX===${lock.x} && +lock().dataset.jumpZ===${lock.z}`,title+'的 C-3 详情含获取渠道和破冰船门锁');
        await ready(lib,"!!el('#detail .price-reason .key-value')",title+'有 C-3 钥匙估值说明');
        await lib("if(!el('#detail .price-reason').open) el('#detail .price-reason > summary').click()");
        await ready(lib,`el('.key-value').innerText.includes('无保证') &&
          all('.key-value .price-material').map(p=>p.children[1].textContent).join(',')==='×4,×1' &&
          el('.key-value').innerText.includes('每次开锁') && el('.key-value').innerText.includes('扣除钥匙成本')`,
          title+'展示开锁成本、房内收益和非保底提示');
        if (page==='keys') {
          await lib(`window.premium=()=>el('#detail .stable-premium[data-mode=pve]');
            window.estimate=()=>Number(el('#detail .estimate-value strong')?.textContent.replace(/[^0-9]/g,''));
            window.baseEstimate=estimate();
            premium().querySelector('input').value='12.5'; premium().requestSubmit()`);
          await ready(lib,`baseEstimate>0 && estimate()===Math.round(baseEstimate*1.125) &&
            premium().closest('details').open && premium().textContent.includes('× 1.125')`,
            '钥匙详情应用 PVE 统一涨幅并保留展开状态');
          await lib("premium().querySelector('[data-act=reset-premium]').click()");
          await ready(lib,`estimate()===baseEstimate && premium().querySelector('input').valueAsNumber===0 &&
            premium().textContent.includes('× 1.00')`,'恢复零涨幅，估值还原');
        }
      }
      await lib('lock().click()');
      await ready(map,`__view.detail?.id==='${ice.id}' && __view.libraryKey?.keyId==='${key.id}' &&
        __view.libraryKey.group==='lock' && Math.hypot(__view.libraryKey.x-${lock.x},__view.libraryKey.z-${lock.z})<0.01`,
        '从物品资料定位到破冰船 C-3 对应门锁');
    });
    await verify(async function dinner() {
      await map(`window.el=s=>document.querySelector(s);
        window.dinner=()=>el('.quest-row[data-task-id="${holidayIds['圣诞晚餐']}"]');
        if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click();
        if (!el('#quest-search-all').checked) el('#quest-search-all').click();
        el('#quest-q').value='圣诞晚餐';el('#quest-q').dispatchEvent(new Event('input'))`);
      await ready(map,'!!dinner()','任务列表找到圣诞晚餐');
      await map(`if(!dinner().querySelector('.quest-detail')) dinner().querySelector('.quest-row-name').click();
        window.foodLink=name=>[...dinner().querySelectorAll('.quest-item-link')].find(b=>b.textContent.includes(name))`);
      for (const item of [sausage,mayo]) {
        const name = item===sausage ? '咸狗牛肉肠' : '蛋黄酱';
        await ready(map,`!!foodLink('${name}')`,name+'有真实任务物品入口');
        await map(`foodLink('${name}').parentElement.querySelector('.qi-picture,.quest-item-icon').click()`);
        await ready(lib,`current()==='${item.id}' && !!el('#item-supply')`,name+'从任务打开物品资料');
        await lib("if(!el('#item-supply').open) el('#item-supply > summary').click()");
        await lib("el('#item-supply .trade-source').open=true");
        await ready(lib,`!!el('#item-supply[open] .trade-source .carry-report > *')`,name+'已完成获取渠道加载');
        await ready(lib,`el('#item-supply .trade-source .supply-market > img')?.naturalWidth===28`,name+'购买渠道采用游戏跳蚤市场图标');
        const craft = await lib(`(() => {const host=el('#item-supply .craft-source [data-craft-host]');
          const section=host.closest('details'); if(!section.hidden && !section.open)section.querySelector('summary').click();
          return {text:host.textContent ? section.textContent : '',visible:!!host.getClientRects().length,
            item:host.querySelector('.price-material.product [data-id]')?.dataset.id,
            action:host.querySelector('[data-act=recipe-detail]')?.dataset.kind};
        })()`);
        const valid = item===sausage ? craft.visible && craft.item===item.id && craft.action==='craft' &&
          craft.text.includes('产物带 √') : !craft.text && !craft.action;
        report.check(name+'带勾渠道'+(item===sausage?'含真实制作配方':'没有制作配方'),valid,
          valid ? '' : craft.text.slice(0,110));
      }
    });
    await verify(async function ledger() {
      await lib(`tab('ledger');search('碱');
        window.rpk=()=>all('.ledger-recipes').find(d=>d.querySelector('summary').textContent.includes('RPK-16'))`);
      await ready(lib,`el('[data-ledger=item]')?.value==='${alk.id}' && !!rpk()`,'账本搜索碱并找到 RPK 弹鼓配方变化');
      await lib("if (!rpk().open) rpk().querySelector('summary').click()");
      const cards = await lib(`[...rpk().querySelectorAll('ol.price-evidence > li')].map(li=>({
        old:li.textContent.includes('S1'),current:li.textContent.includes('当前配方'),
        product:li.querySelector('.price-material.product [data-id]')?.dataset.id,
        materials:[...li.querySelectorAll('.price-material:not(.product)')].map(el=>[el.querySelector('[data-id]')?.dataset.id,el.children[1]?.textContent]),
        recipe:li.querySelector('[data-act=recipe-detail]')?.dataset.id
      }))`);
      const correct = cards.length===2 && cards.every(c=>c.product===drum.id) && cards[0].old && !cards[0].recipe &&
        cards[1].current && cards[1].recipe===recipe.id &&
        [alk,fish].every((it,i)=>cards[i].materials.length===1 && cards[i].materials[0][0]===it.id &&
          cards[i].materials[0][1]==='×2');
      report.check('旧配方为碱 ×2，当前配方为鲱鱼罐头 ×2，旧卡不串入当前跳转', correct, correct ? '' : JSON.stringify(cards));
      const folded=await lib(`(()=>{
        const card=rpk().querySelector('li:last-child .price-recipe-card'), list=card.querySelector('.recipe-materials');
        if(!list.open)list.querySelector('summary').click();
        const size=card.querySelector('.price-material img').getBoundingClientRect().width;
        const height=card.offsetHeight;
        list.querySelector('summary').click();
        // Chromium 的 details 关闭后会保留子节点上次布局尺寸，按实际折叠高度和可见性验收。
        return {size,closed:!list.open,collapsed:height-card.offsetHeight,
          product:card.querySelector('.product').checkVisibility(),
          link:card.querySelector('[data-act=recipe-detail]').checkVisibility()};
      })()`);
      report.check('折叠材料后保留配方产物和跳转，图片至少 40 像素',
        folded.size>=40 && folded.closed && folded.collapsed>=40 && folded.product && folded.link,JSON.stringify(folded));
      await lib(`rpk().querySelector('[data-act=recipe-detail][data-id="${recipe.id}"]').click()`);
      await ready(lib,`!!el('.tab.active[data-tab=barter]') && !el('#q').value &&
        !!el('tr.selected .recipe-mat button[data-id="${fish.id}"]') &&
        !!el('tr.selected .recipe-output button[data-id="${drum.id}"]')`,'查看配方直达鲱鱼换弹鼓的兑换行');
      await lib(`el('tr.selected .recipe-mat button[data-id="${fish.id}"]').click()`);
      await ready(lib,`current()==='${fish.id}' && !!el('#material-back') && !!el('.tab.active[data-tab=items]')`,'兑换材料可反查鲱鱼罐头物品资料并显示返回按钮');
      await lib("el('#detail .detail-close').click()");
      await ready(lib,"!!el('.tab.active[data-tab=barter]') && !!el('tr.selected .recipe-output button[data-id=\""+drum.id+"\"]')",'关闭详情保留兑换选中行');
    });
    await verify(async function bomberOffers() {
      const bomber = find('Bomber');
      const task = require('../data/quests-dump.json').tasks.find(t=>t.name==='花花公子');
      const trader = require('../renderer/common/player-state').TRADER_IDS.ragman;
      const level = n=>lib(`api.setPlayerStatus('pve',{traders:{'${trader}':{level:${n}}}})`);
      const mark = field=>map(`(async()=>{
        const {quests}=await api.getConfig();
        quests.byMode.pve={...quests.byMode.pve, checked:[], done:[], ${field}:['${task.id}']};
        await api.setConfig({quests});
      })()`);
      const expect = (label,open,title)=>ready(lib,`el('#item-supply[open] .trade-source .supply-task')?.textContent==='${label}「花花公子」' &&
        el('.supply-task').closest('.supply-offer').querySelector('.supply-status').dataset.status==='${open?'open':'locked'}'`,title);
      await level(2);
      await lib(`tab('items');el('#library-clear-filters').click();search('${bomber.id}')`);
      await ready(lib,`el('tr[data-idx] .cell-name')?.textContent===${JSON.stringify(bomber.name)}`,'在物品页检索 Bomber');
      await lib("el('tr[data-idx]').click()");
      await ready(lib,`current()==='${bomber.id}' && !!el('#item-supply')`,'打开 Bomber 详情');
      await lib("if(!el('#item-supply').open) el('#item-supply > summary').click()");
      await expect('需接取',false,'服装商 2 级未接花花公子，Bomber 提示需接取');
      await mark('checked');
      await expect('已接取',true,'接取花花公子后，已打开的 Bomber 渠道直接解锁');
      await level(1);
      await expect('已接取',false,'已接任务但服装商不足 2 级时不可购买');
      await level(2);
      await expect('已接取',true,'服装商恢复 2 级后可购买');
      await mark('done');
      await expect('已完成',true,'任务转为已完成且不再勾选时仍可购买');
    });
    await verify(async function traits() {
      const fs=require('node:fs'), path=require('node:path');
      const traits=require('../data/traits-dump.json').traits;
      const missing=traits.filter(t=>!fs.existsSync(path.join(__dirname,'../data/trait-icons',t.id+'.webp'))).map(t=>t.id);
      await lib("tab('traits');el('#library-clear-filters').click();search('')");
      await ready(lib,`all('.trait-card').length===${traits.length}`,'特质完整显示');
      await lib("all('.trait-card img').forEach(img=>{img.loading='eager'})");
      await ready(lib,`all('.trait-card').every(card=>{
        const img=card.querySelector('img');
        return ${JSON.stringify(missing)}.includes(card.dataset.id) ?
          !img && card.textContent.includes('图标待补') && !!card.querySelector('.trait-points') :
          img?.naturalWidth>0;
      })`,'特质图标与本地文件一致，缺图保留点数和待补提示');
    });
    await verify(async function resale() {
      await lib("tab('resale'); el('#library-clear-filters').click()");
      await ready(lib,`!!el('.resale-card') && !!el('.resale-vendors button[aria-pressed=true]') && !!el('.pager [data-page=next]')`,
        '倒卖按报价展示商人头像和分页');
      await lib(`window.setResale=(key,value)=>{const input=el('#resale'+key); input.value=value;
        input.dispatchEvent(new Event('change',{bubbles:true}));};setResale('Kind','barter')`);
      await ready(lib,`!!el('.resale-card') && all('.resale-card').every(c=>c.querySelector('[data-kind=barter]'))`,'按兑换配方筛选');
      await lib(`window.saleTier=el('.resale-source b').textContent.split(' ')[1];setResale('Level',saleTier)`);
      await ready(lib,`!!el('.resale-card') && all('.resale-source b').every(b=>b.textContent==='LL '+saleTier)`,'按商人好感等级筛选');
      await lib("setResale('Traders','none')");
      await ready(lib,`!!el('.resale-board .empty-row') && !el('.resale-vendors [aria-pressed=true]')`,'全不选时保留商人筛选器');
      await lib("el('.resale-vendors button').click()");
      await ready(lib,`all('.resale-vendors [aria-pressed=true]').length===1 && el('#resaleTraders').value===el('.resale-vendors button').dataset.id`,'商人头像与下拉同步');
    });
  } catch (e) {
    report.check('隔离验收',false,e.message);
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
