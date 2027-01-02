'use strict';

// 只用隔离配置。空目录验证真实入口，再用合成记录检查核对和复制，不接触系统剪贴板。
const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep, waitForTarget } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');

async function run() {
  const port = Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1] || 9487);
  const profile = makeProfile('field-review-', {
    gameMode:'pve', gameInputSetupDone:true, autoUpdateCheck:false, goonAlert:false, carryReminder:false,
    raidReview:true, raidNetwork:true, legacyPassPoints:true,
  });
  let app;
  try {
    const result = await launchReady({port,userData:profile.userData,logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app=result.app;
    let ev=expr=>evaluate(result.target.webSocketDebuggerUrl,expr);
    const ready=async (expr,reason)=>assert.ok(await waitFor(()=>ev(expr),12000),reason);
    await ready('document.readyState==="complete" && document.querySelector("#btn-field-review")?.hidden===false && !!window.__quest?.dump','战局回顾入口未就绪');
    await ev('window.frEl = selector => document.querySelector(selector)');
    await ev('window.dispatchEvent(new Event("sunmap-open-review"))');
    const review = await waitForTarget(port,t=>t.url==='app://renderer/review.html');
    const rev=expr=>evaluate(review.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>rev('document.querySelector("#field-review")?.open && /暂无已结束|未找到本机/.test(document.body.textContent)'),12000),'独立窗口未就绪');
    // 保持真实窗口直至入口关闭，合成留图测试也在同一 CSP 的独立窗口里做。
    const mapId = require('../data/maps-dump.json').maps.find(m=>m.detail.key==='woods').detail.id;
    await ev('api.gotoMap({id:'+JSON.stringify(mapId)+'})');
    await ready('window.__view.detail?.key==="woods" && __view.getLegend().some(g=>g.items.some(it=>it.id.startsWith("season1:") && it.icon))','S1 未与 S2 单独分组');
    const targets = await rev(`(async()=>{
      const {loadMapsWithPass} = await import('./common/pass-documents.js');
      const {attachReviewTasks,reviewCandidates} = await import('./common/field-review.js');
      const {tasksForMode} = await import('./common/quest-filter.js');
      const dump = await loadMapsWithPass();
      const quests = await fetch('app://data/quests-dump.json').then(r=>r.json());
      const d = attachReviewTasks(dump,tasksForMode(quests.tasks,'pve')).maps.find(m=>m.detail.key==='woods').detail;
      const points = [d.freeDoors.find(p=>!p.room), d.locks[0].position,
        ...['zone','spot'].map(part=>d.reviewTasks.find(t=>t.part===part).point)];
      const hits = reviewCandidates({mapId:d.id,shots:points},d);
      return ['door','lock','zone','spot'].map((kind,i)=>{
        const t=hits.find(t=>(t.part||t.kind)===kind && t.point===points[i]);
        return {id:d.id,legend:t.legend,doorId:t.doorId,x:t.point.x,z:t.point.z,part:t.part,taskId:t.taskId};
      });
    })()`);
    const previous = await ev('api.getState().then(s=>JSON.stringify(s.config.quests))');
    for (const t of targets) {
      await rev('api.gotoMap('+JSON.stringify(t)+')');
      if (t.part) {
        await ready(`__view.questPreview?.id===${JSON.stringify(t.taskId)} && __view.questPreview.${t.part}s.length===1 &&
          __view.questFocus?.x===${t.x} && !!frEl('#legend-body input[data-group="quest:${t.part}"]')?.offsetWidth`,'任务未定位到对应的'+t.part);
        await ev('frEl("#quest-focus-clear").click()');
      } else {
        const selector=t.doorId?'.free-door-menu[open]':'.lock-menu[open]:not(.free-door-menu)';
        const test=t.doorId?'m.door?.id==='+JSON.stringify(t.doorId):'Math.hypot(m.x-('+t.x+'),m.z-('+t.z+'))<.2';
        await ready(`(()=>{const m=__view.markersOfGroup('${t.legend}',true).find(m=>${test});
          return m && [...document.querySelectorAll('${selector} .lock-option input:checked')].some(el=>
            el.value===(m.doorToggle||'lock:'+(m.keyId||'unknown')) && el.offsetWidth)})()`,'未展开点位图例 '+t.legend);
      }
    }
    assert.equal(await ev('api.getState().then(s=>JSON.stringify(s.config.quests))'), previous);
    for (const reviewPoint of ['death','exit']) {
      const {id,x,z}=targets[0];
      await rev('api.gotoMap('+JSON.stringify({id,x,y:1,z,reviewPoint})+')');
      await ready(`!!frEl('.review-point.${reviewPoint} text') && document.querySelectorAll('.review-point').length===1`,'回顾地点未显示或上次定位未移除');
    }
    console.log('PASS 阵亡截图位置与已核对出口独立高亮');
    console.log('PASS 回顾定位未命名门、钥匙锁、任务区域和刷新点，参与状态保持不变');
    const wiki = new Map(require('../data/economy-dump.json').items.map(i=>[i.id,i.wiki]));
    const checkCard = async (condition, seasons) => {
      const marker = `__view.markerCache.find(m=>m._el?.isConnected && ${condition})`;
      await ready('!!'+marker, '森林标记没有挂载 '+condition);
      const expected = await ev(`(()=>{
        const m=${marker};
        m._el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0}));
        return [['S2',m.passType],['S1',m.legacyItem]].filter(([,k])=>k).map(([season,k])=>[season,k.name,k.itemId]);
      })()`);
      assert.deepEqual(expected.map(([season])=>season),seasons);
      // 真实按钮只读取文字及链接，不触发系统浏览器。
      const rows = `[...document.querySelectorAll('#info-card .info-actions')].filter(r=>/^S[12] · /.test(r.firstElementChild?.textContent))`;
      await ready(`${rows}.filter(r=>r.querySelectorAll('.wiki-links > button.wiki-link').length===2).length===${seasons.length}`,'双语 Wiki 按钮未就绪');
      const actual = await ev(`${rows}.map(r=>[r.firstElementChild.textContent,...[...r.querySelectorAll('button.wiki-link')]
        .filter(b=>b.offsetWidth && b.offsetHeight && !b.disabled).map(b=>[b.textContent,b.dataset.url])])`);
      assert.deepEqual(actual,expected.map(([season,name,id])=>[season+' · '+name,
        ['中文 Wiki','https://www.eftarkov.com/item/'+id], ['英文 Wiki',wiki.get(id)]]));
    };
    assert.equal(await ev("api.itemWiki('invalid')"),null);
    for (const [condition,seasons] of [['m.group.startsWith("season1:")',['S1']], ['m.passType',['S2','S1']]]) {
      await checkCard('m.legacyImage && '+condition,seasons);
      await ready('frEl("#info-card figure img")?.naturalWidth>0 && frEl("#info-card figcaption").textContent.includes("S1 实拍视角")','旧赛季图未标注原始视角');
      await ev('frEl("#info-card figure img").click()');
      await ready('frEl("#shot-viewer").open && frEl("#shot-viewer-img").src.startsWith("app://data/season-images/")','本地旧图无法放大');
      await ev('frEl("#shot-viewer-close").click();frEl("#info-close").click()');
    }
    await ev('api.setConfig({raidReview:false,legacyPassPoints:false})');
    await ready('frEl("#btn-field-review").textContent==="战局网络" && !__view.getLegend().some(g=>g.items.some(it=>it.id.startsWith("season1:") && it.icon))','单关核对或旧点无效');
    assert.ok(await ev('!__view.markerCache.some(m=>m.legacyImage || m.legacyItem)'));
    await checkCard('m.passType',['S2']);
    await ev('frEl("#info-close").click()');
    console.log('PASS 森林 S1 参考点、S2 邻点及关闭旧点后的双语 Wiki 目标');
    await ev('api.setConfig({raidNetwork:false})');
    await ready('frEl("#btn-field-review").hidden','回顾和网络都关后入口仍可见');
    await ev('api.setConfig({raidReview:true,raidNetwork:true})');
    await ready('!frEl("#btn-field-review").hidden','入口未重启');
    await ev("api.openReview()");
    const isolated=await waitForTarget(port,t=>t.url==='app://renderer/review.html');
    ev=expr=>evaluate(isolated.webSocketDebuggerUrl,expr);
    await ready('document.querySelector("#field-review")?.open','回顾窗口未重启');
    await ev(`(async()=>{
      window.frEl = selector => document.querySelector(selector);
      const {mountFieldReview}=await import('./common/field-review.js');
      // 已关闭真实控制器。隔离测试节点与所有真实按钮、配置监听。
      frEl('#field-review')?.remove();
      frEl('#btn-field-review').id='btn-field-review-off';
      const entry=document.createElement('button');
      entry.id='btn-field-review'; document.body.append(entry);
      const {loadMapsWithPass}=await import('./common/pass-documents.js');
      const detail=(await loadMapsWithPass()).maps.find(m=>m.detail.key==='woods').detail, doc=detail.passDocuments[0];
      const fixture={id:'isolated',mapId:detail.id,role:'pmc',start:1234,end:3456,
        shots:[{x:doc.x,y:doc.y,z:doc.z,at:2345,yaw:null}],
        network:{rtt:39,lose:.02,sent:42,received:30,timeouts:0}};
      const frame = document.createElement('canvas');
      frame.width=64;frame.height=48;
      window.frFixture=mountFieldReview({
        standalone:true,
        api:{fieldOutcome:async()=>({status:null,exitName:detail.extracts.find(e=>e.faction==='pmc').name}),
          gotoMap:p=>{window.frJump=p;},fieldFrame:async req=>req.analyze?'可互动项':frame.toDataURL(),fieldNotes:async ({mode})=>({mode,available:true,raids:[fixture,{...fixture,id:"second",shots:[],network:{rtt:84,timeouts:1}}]})},
        loadMapsDump:async ()=>({maps:[{detail}]}),modeLabel:m=>m,
        copyPoint:async text=>{window.frCopied=text},
        exportPoints:text=>{window.frExported=text}
      });
      frFixture.update({},'pve');
      entry.click();
    })()`);
    await ready('frEl(".fr-filter")?.options.length===4', '未按数据提供战局筛选');
    await ev('frEl(".fr-filter").value="出现超时";frEl(".fr-filter").dispatchEvent(new Event("change"))');
    assert.ok(await ev('frEl(".fr-raid").options.length===1 && frEl(".fr-network").textContent.includes("84 ms") && !frEl(".fr-report .fr-row")'));
    await ev('frEl(".fr-filter").value="有定位截图";frEl(".fr-filter").dispatchEvent(new Event("change"))');
    const first = '.fr-report > details:not(:first-of-type) .fr-row .fr-actions:not(.fr-photos)';
    await ready(`!!frEl('${first}') && frEl('.fr-network').textContent.includes('39 ms')`,'单帧候选或网络缺失');
    await ev(`frEl('.fr-ending-scan').click();frEl('.fr-stats summary').click();`);
    await ready("frEl('.fr-ending-feedback').textContent.includes('只读到出口')",'未提示出口');
    assert.ok(await ev("frEl('.fr-ending-save').disabled && !frEl('.fr-exit-counts b')"));
    await ev(`window.frSelect=(selector,value)=>{const s=frEl(selector);s.value=value;s.dispatchEvent(new Event('change'))};
      frSelect('.fr-ending-status','survived');frEl('.fr-ending-save').click()`);
    assert.ok(await ev("frEl('.fr-exit-counts b')?.textContent==='1' && frEl('.fr-raid').selectedOptions[0].textContent.includes('幸存撤离')"));
    await ev(`frSelect('.fr-stats-role','scav')`);
    assert.ok(await ev("!frEl('.fr-exit-counts b')"));
    await ev(`frSelect('.fr-stats-role','');frSelect('.fr-ending-status','death');
      frEl('.fr-ending-pin').click();frEl('.fr-ending-save').click();frEl('.fr-death-list button:last-child').click()`);
    assert.ok(await ev("!frEl('.fr-exit-counts b') && Number.isFinite(frJump.x) && Number.isFinite(frJump.z) && frEl('.fr-stats summary').textContent.includes('已核对 1 局')"));
    assert.ok(await ev(`frEl('${first}').lastChild.disabled && !window.frCopied`));
    await ev(`frEl('${first}').querySelector('[aria-pressed]').click();frEl('${first}').lastChild.click()`);
    const copy=await ev('JSON.parse(window.frCopied)');
    assert.deepEqual(Object.keys(copy).sort(),['finding','kind','mapId','source','x','y','z']);
    assert.equal(copy.finding,'seen');
    await ev('frFixture.update({raidNetwork:false},"pve")');
    await ready(`frEl('${first}')?.querySelector('[aria-pressed]').getAttribute('aria-pressed')==='true' && !frEl('.fr-network')`,'本机核对未保持或网络未关闭');
    await ev('frEl(".fr-report summary").click();frEl(".fr-report details .fr-actions button").click();frEl(".fr-report details .fr-actions").lastChild.click()');
    assert.equal(await ev('JSON.parse(frCopied).source'),'player-position');
    await ev('frEl(".fr-batch summary").click();frEl(".fr-copy").click();frEl(".fr-export").click()');
    await ready('window.frCopied===window.frExported && JSON.parse(frCopied).points.length===2','脱敏批次复制或导出失败');
    await ev(`window.frOther=JSON.stringify({...JSON.parse(frCopied).points.find(p=>p.source==="map-point"),finding:"absent"});
      for (let i=0;i<2;i++) { frEl(".fr-batch textarea").value=frOther; frEl(".fr-merge").click(); }`);
    await ready('frEl(".fr-batch summary").textContent.includes("冲突 1") && document.querySelectorAll(".fr-evidence .fr-row").length===2','重复导入或冲突汇总异常');
    await ev('frEl(".fr-copy").click()');
    assert.ok(await ev('frCopied===frExported && !frCopied.includes("absent")'));
    await ev('frEl(".fr-batch textarea").value=JSON.stringify({...JSON.parse(frOther),name:"unexpected"});frEl(".fr-merge").click()');
    assert.ok(await ev('frEl("#field-review footer [role=status]").textContent.includes("未合并")'));
    await ev('frFixture.update({},"pvps")');
    await ready(`frEl('${first}')?.lastChild.disabled && frEl('.fr-mode').textContent==='pvps'`,'模式切换串用本机核对');
    assert.ok(await ev('frEl(".fr-copy").disabled && !frEl(".fr-batch textarea").value'));
    assert.ok(await ev("frEl('.fr-stats summary').textContent.includes('已核对 0 局')"));
    await ev('frFixture.update({},"pve")');
    await ready('!frEl(".fr-batch").hidden && frEl(".fr-batch summary").textContent.includes("冲突 1")','切换模式后丢失记录');
    assert.ok(await ev("frEl('.fr-stats summary').textContent.includes('阵亡 1') && frEl('.fr-death-list button:last-child')!==null"));
    await ev("frEl('.fr-ending-reset').click()");
    assert.ok(await ev("frEl('.fr-stats summary').textContent.includes('已核对 0 局') && !frEl('.fr-death-list button')"));
    console.log('PASS 读秒不计数、按阵营筛选、改判阵亡、坐标定位、模式隔离和撤销');
    await ev('frEl(".fr-batch summary").click();frEl(".fr-clear").click();frEl(".fr-clear").click()');
    assert.ok(await ev(`frEl(".fr-copy").disabled && frEl('${first}').lastChild.disabled && !frEl('.fr-evidence').children.length`));
    console.log('PASS 战局筛选、网络统计、脱敏反馈批次及冲突、S1 参考开关');
    await ev(`frEl(".fr-gallery button:last-child").click()`);
    await ready('frEl(".fr-gallery span").textContent.includes("可互动项")','OCR 结果没有显示');
    // 拦截 ZIP 下载，不把测试文件写进系统下载文件夹。
    await ev(`window.frGroup=Array.from(document.querySelectorAll('.fr-report details')).find(d=>d.querySelector('summary').textContent.includes('S2 文件'));
      frGroup.open = true;
      window.frMain = frGroup.querySelector('.fr-row');
      window.frPhoto = frMain.querySelector('.fr-photos');
      window.frChoice = frPhoto.querySelector('input[type=checkbox]');
      frPhoto.querySelector('button').click();`);
    await ready('!frChoice.disabled && frPhoto.querySelector("img").naturalWidth===64','未生成留图副本');
    assert.equal(await ev("frMain.textContent.includes('没看见')"),false);
    assert.ok(await ev("frMain.closest('details').querySelector('summary').textContent.startsWith('已有图片')"));
    await ev(`frMain.querySelector('[aria-pressed]').click();frChoice.click();
      window.frLink=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){ window.frZip=this.download; };
      frEl('.fr-send button').click()`);
    await ready(`window.frZip==='SunMap-pve-screenshots.zip' && !frEl('.fr-send button:last-child').hidden`,'无法打包截图');
    await ev(`HTMLAnchorElement.prototype.click=frLink;frEl('.fr-send button:last-child').click()`);
    await ready(`frEl('.fr-report').textContent.includes('已提交待处理')`,'打包后无法标为已提交');
    assert.ok(await ev(`(async()=>{const p=await import('./common/field-photos.js');
      const row=await p.readPhoto((await p.photoKeys())[0]);
      return row.point.finding==='seen' && row.image.type==='image/jpeg' && row.submitted;})()`));
    console.log('PASS 画面交互提示、本机留图、核对后打包与标记待处理');
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
