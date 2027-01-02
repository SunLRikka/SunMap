'use strict';

const { targets, waitForTarget, evaluate, waitFor } = require('./lib/cdp');
const { createReport } = require('./lib/suite');
const port = Number(process.argv.find(x=>x.startsWith('--port='))?.split('=')[1]);
const report = createReport('个人任务和估值');
const item = name => require('../data/economy-dump.json').items.find(i=>i.name === name).id;

(async () => {
  try {
    if (!process.env.TAKOV_USER_DATA || !port) throw Error('请使用 verify-all 的隔离配置');
    const main = (await targets(port)).find(t => t.url === 'app://renderer/map.html');
    const map = code => evaluate(main.webSocketDebuggerUrl,code);
    const ready = async (run, code, title) => {
      if (!report.check(title, await waitFor(()=>run(code),14000))) throw Error(title);
    };
    await ready(map, '!!window.__quest?.dump','地图和任务加载');
    await map(`window.el = s=>document.querySelector(s);
      window.searchTask = q => {
        if(!el('#quest-search-all').checked) el('#quest-search-all').click();
        el('#quest-q').value=q;el('#quest-q').dispatchEvent(new Event('input'));
      };
      api.setConfig({showOperations:true,trackStoryQuests:true,priceReasons:true}).then(()=>searchTask('塔科夫之旅'))`);
    await ready(map, "!!el('#quest-stories .story-complete')","塔科夫之旅显示完成按钮");
    report.check('折叠状态与本局参与、暂停、详情、完成', await map(`(()=>{
      const r=el('#quest-stories .quest-story-row'), panel=r.querySelector('.quest-detail');
      const main=r.querySelector('.quest-row-main');
      window.alignActions = node => {
        const row = node.querySelector('.quest-row-main');
        return ['.quest-row-participation','.quest-row-actions'].map(s=>
          row.getBoundingClientRect().right - row.querySelector(s).getBoundingClientRect().left);
      };
      window.storyColumns=alignActions(r);
      if(main.clientWidth && main.scrollWidth>main.clientWidth+1) return false;
      const ok=panel.hidden && r.querySelector('.quest-row-participation .quest-task-skip, .quest-row-participation input')?.checked &&
        r.querySelector('.quest-pause') && r.querySelector('.quest-row-actions .story-complete');
      r.querySelector('.story-toggle').click();
      if (!ok || panel.hidden || !panel.textContent.includes('逃离中心区')) return false;
      r.querySelector('.story-details').click();
      return !!el('.story-card-body .qg-rich') && el('.story-card-body').textContent.includes('新手教程');
    })()`));
    await map("el('#info-close').click();searchTask('陨落星辰')");
    await ready(map,"el('.quest-story-row .story-toggle')?.textContent.includes('陨落星辰')","带攻略图的剧情阶段");
    await map("el('.quest-story-row .story-details').click()");
    await ready(map,"el('.story-gallery img')?.naturalWidth>0 && !el('.story-card-body .qg-rich img')","详情列出本地攻略图，正文不重复");
    await map("el('.story-gallery img').click()");
    await ready(map,"el('#shot-viewer')?.open && el('#shot-viewer-img').naturalWidth>0","剧情攻略图可点开查看");
    await map("el('#shot-viewer-close').click();el('#info-close').click();searchTask('在森林找到通讯基站下的设备')");
    await ready(map,"el('.quest-story-row .story-toggle')?.textContent.includes('Boreas')","通过寻找设备定位到 Boreas");
    await map("el('.quest-story-row .story-details').click()");
    const repair = require('../data/storylines.json').storylines.find(s=>s.name==='Boreas').steps.find(s=>s.title==='在森林修复通讯基站下的设备');
    const point = require('../data/story-point-fixes.json')[repair.objId][repair.map.markerId];
    await ready(map,`(() => {
      const card=el('.story-card-body'), images=card?.querySelectorAll('.story-gallery img');
      return images?.length===2 && [...images].every(i=>i.naturalWidth>0) &&
        !card.textContent.includes('一套工具') && card.querySelector('.story-jump')?.textContent.includes('定位');
    })()`,"寻找设备的详情显示两张现场图和定位，未提前要求工具");
    await map("el('.story-card-body .story-jump').click()");
    await ready(map,`__view.detail?.id==='${repair.map.mapId}' && __view.storyPin?.x===${point.worldX} &&
      __view.storyPin.z===${point.worldZ}`,"寻找设备跳转到下一步核准的基站位置");
    await map("el('#info-close').click();searchTask('撤离地点')");
    await ready(map,"!!el('#quest-operations:not([hidden]) .op-collapse')","行动任务分组");
    await map(`const header=el('.op-head');[...header.querySelectorAll('button')].find(b=>b.textContent==='手动添加').click();
      window.field = label => [...el('.op-form').querySelectorAll('input,select')].find(n=>n.ariaLabel===label);
      if (getComputedStyle(field('任务类型')).backgroundColor==='rgb(255, 255, 255)') throw Error('手动添加白底');
      field('任务类型').value='撤离地点';field('任务类型').onchange();
      field('地图').value=Object.keys(__quest.dump.maps).find(id=>__quest.dump.maps[id].name==='工厂');
      field('地图').onchange();field('撤离点').value='地下室';field('目标数量').value='3';el('.op-form').requestSubmit()`);
    await ready(map,"el('.op-card .quest-obj-go')?.textContent.includes('地下室')","指定工厂地下室并识别目标");
    report.check('行动任务组和单行可分别折叠', await map(`(()=>{
      const btn=el('.op-collapse');btn.click();const closed=btn.getAttribute('aria-expanded')==='false';btn.click();
      el('.op-toggle').click(); const ok=!el('.op-detail').hidden && el('.op-target').value==='3';
      el('.op-detail .quest-obj-go').click();return closed && ok;
    })()`));
    await ready(map,"__view.detail?.name==='工厂' && !!__view.questFocus","跨图定位到撤离点");
    await ready(map,"__view.getLegend().find(g=>g.id==='g-quest').items.some(i=>i.id==='quest:operation:zone' && i.count>0)","行动任务撤离区出现在图例中");
    report.check('行动任务的图例定位与地图区域一致',await map("!!__view.markersOfGroup('quest:operation:zone',true).find(m=>m.questZone.label.includes('地下室'))"));
    report.check('检测截图键与 F3 冲突',await map("api.checkScreenshotConflict('F3').then(x=>x.state==='conflict' && x.message.includes('截图'))"));
    await map("el('.op-card .quest-obj-complete').click()");
    await ready(map,"el('.op-card .quest-obj-complete')?.checked && el('.op-current')?.value==='3' && !__quest.operations.activeForCounts().length","子目标勾选完成后区域需求移除，整任务仍可编辑");
    await map("el('.op-card .quest-obj-complete').click()");
    await ready(map,"el('.op-current')?.value==='0' && __quest.operations.activeForCounts().length===1","撤销子目标后恢复本局需求");
    await map("searchTask('寻物上交')");
    await ready(map,"!!el('.op-head') && !el('.op-card')","行动任务按名称筛选");
    report.check('同一截图多条行动任务可分别核对，简卡补齐、重拍与撤销均保留正确状态',await map(`(async()=>{
      const {operationReview,canApplyTasks}=await import('app://renderer/common/operation-tasks.js');
      const host=document.createElement('div');
      const takenAt=Date.now(), board=__quest.operations;
      const card={kind:'daily',title:'寻物上交',location:'任意地点',trader:'医生',summaryOnly:true,goal:'',takenAt,expiresAt:takenAt+18000000};
      const result={operations:[card,{...card,trader:'俄商'}],operationSources:[
        {number:1,operationIndex:0,image:'mock'}, {number:1,operationIndex:1,imageIndex:0}]};
      let preview;
      operationReview(host,result,null,()=>{}, {dump:__quest.dump,showCapture:image=>{preview=image}});
      const checks=host.querySelectorAll('input[type=checkbox]');
      host.querySelectorAll('.op-source')[1].click();
      if (preview!=='mock' || !canApplyTasks(result) || checks.length!==2) throw Error(JSON.stringify({preview,canApply:canApplyTasks(result),checks:checks.length}));
      checks[1].checked=false;
      checks[1].dispatchEvent(new Event('change'));
      const first=board.apply(result.operations);
      const visible=()=>document.querySelectorAll('.op-card .op-summary').length;
      const summary=visible()===1 && el('.op-summary .op-time') && !el('.op-card .quest-row-participation');
      const filled=board.apply([{...card,summaryOnly:false,goal:'上交物品:绷带 1/2'}]);
      const repeat=board.apply([card]);
      const intact=!visible() && !!el('.op-card .quest-row-participation') && document.querySelectorAll('.op-card').length===1;
      board.undo(repeat);
      board.undo(filled);
      const restored=visible()===1;
      board.undo(first);
      if (!(summary && intact && restored && !el('.op-card'))) throw Error(JSON.stringify({summary:!!summary,intact,restored,empty:!el('.op-card'),first:first.after.length,filled:filled.after.length}));
      return true;
    })()`));
    report.check('识别核对可校正地图，再按地图选择指定出口',await map(`(async()=>{
      const {operationReview}=await import('app://renderer/common/operation-tasks.js');
      const host=document.createElement('div');
      const takenAt=Date.now();
      const result={operations:[{kind:'daily',title:'撤离地点',location:'未识别',trader:'俄商',goal:'通过某个撤离点撤离 1/3',takenAt,expiresAt:takenAt+100000}]};
      operationReview(host,result,null,()=>{}, {dump:__quest.dump});
      const selector=name=>host.querySelector('[aria-label="'+name+'"]');
      const location=selector('撤离地图');
      location.value=Object.keys(__quest.dump.maps).find(id=>__quest.dump.maps[id].name==='工厂');
      location.onchange();
      const exit=selector('指定撤离点');
      exit.value=[...exit.options].find(o=>o.text==='地下室').value;
      exit.onchange();
      const r=result.operations[0];
      host.hidden=true;
      document.body.append(host);
      try {
        const valid = r.location==='工厂' && r.goal.includes('地下室') && r.goal.endsWith('1/3') && host.querySelector('textarea').value===r.goal;
        host.querySelector('.quest-obj-complete').click();
        const done=r.goal.endsWith('3/3') && host.querySelector('.op-progress').value===3 && host.querySelector('.scan-task-heading input').checked;
        host.querySelector('.quest-obj-complete').click();
        return valid && done && r.goal.endsWith('0/3') && host.querySelector('textarea').value===r.goal;
      } finally { host.remove(); }
    })()`));
    await map(`(()=>{
      [...el('.op-head').querySelectorAll('button')].find(b=>b.textContent==='手动添加').click();
      [...el('.op-form').querySelectorAll('button')].find(b=>b.textContent==='添加目标').click();
      const items = Object.entries(__quest.dump.items).filter(([id,name])=>name && __quest.dump.wikiItems?.[id] &&
        Object.values(__quest.dump.items).filter(n=>n===name).length===1).slice(0,2);
      window.checkItemName=__quest.dump.wikiItems[items[0][0]].name;
      [...el('.op-form').querySelectorAll('.op-goal-field')].forEach((box,i)=>{
        box.querySelector('input').value=items[i][1];
        box.querySelector('input[type=checkbox]').checked=i===0;
        box.querySelector('[aria-label="目标数量"]').value=i===0?'3':'1';
      });
      el('.op-form').requestSubmit();
    })()`);
    await ready(map,"el('.op-card .op-row-items')?.querySelectorAll('.quest-item-link').length===2","同一个行动任务录入两件上交物品");
    report.check('剧情和行动右侧操作列对齐',await map(`(()=>{
      const r=el('.op-card'), main=r.querySelector('.quest-row-main');
      return main.scrollWidth<=main.clientWidth+1 && alignActions(r).every((v,i)=>v>0 && Math.abs(v-storyColumns[i])<2);
    })()`));
    await map("el('.op-card .op-inline').click();el('.op-card .op-details').click()");
    await ready(map,`['.op-card ','.op-card-body '].every(s=>{
      const panel=el(s+'.quest-inventory');
      return panel && !panel.hidden && panel.querySelectorAll('.qi-item:not([hidden])').length===2 &&
        panel.querySelectorAll('.qi-picture .qi-fir-badge:not([hidden])').length===1 &&
        panel.querySelectorAll('.qi-stock').length===2 && panel.querySelectorAll('.qi-name[data-item-copy]').length===2 &&
        panel.querySelector('.qi-submit-progress')?.max===3;
    })`,"行动任务列表和详情复用支线上交物品、库存和右下角带勾标识");
    await map("el('.op-card-body .qi-partial-plus').click()");
    await ready(map,`['.op-card ','.op-card-body '].every(s=>el(s+'.qi-submit-progress')?.value===1 &&
      el(s+'.qi-counts').textContent.includes('1/3') && el(s+'.qi-submitted').indeterminate)`,"两处已交进度同步到 1/3");
    await map("el('.op-card .qi-submitted').click()");
    await ready(map,"el('.op-card-body .qi-submit-progress')?.value===3 && !el('.op-card-body .qi-submitted')?.indeterminate && document.querySelectorAll('.op-card-body .qi-submitted:checked').length===1","一键上交只改当前项目");
    await map("el('.op-card-body .qi-submitted').click()");
    await ready(map,"el('.op-card .qi-submit-progress')?.value===0 && el('.op-card-body .qi-submit-progress')?.value===0","取消已交并恢复两处进度条");
    await map("el('.op-card-body .qi-picture').click()");
    await ready(map,"el('#quest-wiki-item')?.open && el('#quest-wiki-item h3').textContent===checkItemName","行动任务与支线共用物品详情");
    await map("el('#quest-wiki-item').close();el('#info-close').click()");
    const rec = require('../renderer/common/story-items').buildStoryItems(require('../data/storylines.json'));
    const recorder = [...rec.values()].find(i=>i.short==='飞行记录仪').id;
    const open = id => map("api.openLibrary("+JSON.stringify({tab:'items',id,mode:'regular',priceReport:true})+")");
    await open(recorder);
    const lib = await waitForTarget(port,t=>t.url==='app://renderer/library.html');
    const library = code => evaluate(lib.webSocketDebuggerUrl, 'window.el = s=>document.querySelector(s);' + code);
    await ready(library,"!!el('#detail .big')?.naturalWidth && el('#detail .detail-name').textContent.includes('飞行记录仪')","剧情专用物品大图");
    report.check('物品详情默认宽屏，列表可随时恢复',await library(`(()=>{
      const list=el('.lib-list'), detail=el('#detail'), btn=el('[data-act=toggle-list]');
      const wide=!list.offsetWidth && detail.offsetWidth>innerWidth*.9 && el('#detail .big').offsetWidth>=120;
      btn.click(); const split=list.offsetWidth>0 && btn.textContent==='收起列表'; btn.click();
      return wide && split && !list.offsetWidth;
    })()`));
    await library("el('#detail .big').click()");
    await ready(library,"el('#shot-viewer')?.open && el('#shot-viewer-img').naturalWidth>0","物品高清图可放大");
    await library("el('#shot-viewer-close').click();el('[data-act=close-detail]').click()");
    report.check('分类树按层级展示且清除数据占位名', await library(`(()=>{
      const tree=el('#f-category nav'), ok=tree.querySelector('details details button')&&!/\\[!\\]|[a-f0-9]{24}/.test(tree.textContent);
      if (!el('#f-category').open || !tree.offsetWidth || tree.getBoundingClientRect().right>el('.table-wrap').getBoundingClientRect().left) return false;
      const category=[...tree.querySelectorAll('button')].find(b=>b.textContent.startsWith('弹药'));
      category.click(); return !!ok;
    })()`));
    await ready(library,"el('#f-category > summary').textContent.includes('弹药') && !!el('.lib-table tbody tr[data-idx]')","父分类能筛出后代物品");
    report.check('宽屏详情关闭后保留原分类、列表和滚动位置',await library(`(()=>{
      const host=el('#list-host'), row=el('.lib-table tbody tr[data-idx]'), title=el('#f-category summary').textContent;
      host.scrollTop=200; const top=host.scrollTop;
      row.click(); document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      return el('#detail').classList.contains('hidden') && el('.lib-list').offsetWidth>0 &&
        host.contains(row) && title===el('#f-category summary').textContent && host.scrollTop===top;
    })()`));
    await library(`(()=>{const nav=el('#f-category nav');
      for (const branch of nav.querySelectorAll('details')) branch.open=true;
      nav.scrollTop=120;window.treeTop=nav.scrollTop;
    })()`);
    for (const tab of ['ammo','gear','keys','items']) {
      await library("el('[data-tab="+tab+"]').click()");
      await ready(library,`(()=>{
        const nav=el('#f-category[open] nav'), table=el('.table-wrap');
        return nav?.closest('#f-category').dataset.scope.endsWith('/${tab}') &&
          nav.clientHeight>0 && nav.getBoundingClientRect().right<=table.getBoundingClientRect().left &&
          !!nav.querySelector('[data-category]:not([data-category=""])');
      })()`,tab+' 分类常驻表格左侧');
    }
    report.check('切回物品页保留分类、分支和滚动位置', await library(`el('#f-category > summary').textContent.includes('弹药') &&
      el('#f-category nav').scrollTop===treeTop && !el('#f-category nav details:not([open])')`));
    await open(item('Killa 与 Tagilla 海报'));
    await ready(library,"!!el('.price-reason[open] .estimate-value')","海报固定估值和波动区间");
    report.check('试算实际配方和技术细节隔离',await library(`(()=>{
      const panel=el('.price-reason'); for(const d of panel.querySelectorAll('details')) if(!d.closest('dialog')) d.open=true;
      return !/计算与 ID|扫描记录|按主图等权|成交价未知|收藏溢价/.test(panel.innerText) &&
        ['全物品统一涨幅','基础估值','行情仅作核对'].every(t=>panel.querySelector('.stable-premium')?.innerText.includes(t)) &&
        !!el('[data-trial-card] .price-material') && !!el('[data-trial-card] [data-act=recipe-detail]');
    })()`));
    await library("el('[data-act=price-technical]').click()");
    await ready(library,"el('dialog.price-technical')?.open && ['供需系数','需求 / 供给分值','供需差额权重'].every(t=>el('dialog.price-technical').textContent.includes(t))","独立技术细节窗口");
    await library("el('dialog.price-technical').close();el('[data-trial-card] [data-act=recipe-detail]').click()");
    await ready(library,"el('tr.selected')?.textContent.includes('Altyn')","跳转到实际交换报价");
    const smoke = require('../data/economy-dump.json').items.find(i=>i.short==='阿波罗' && i.name.includes('香烟'));
    await open(smoke.id);
    await ready(library,"!!el('.price-chain [data-act=map-detail]') && !!el('.price-chain [data-act=recipe-detail]')","用料路径给出任务和逐级配方");
    await library("el('.price-chain [data-act=map-detail]').click()");
    await ready(map,"!!el('#info-card:not(.hidden)[data-task-id] .quest-card-body')","用料路径跳转到地图任务详情");
  } catch (e) { report.check('界面流程',false,e.message); }
  finally { report.finish(); }
})();
