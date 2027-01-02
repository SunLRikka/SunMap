'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { cdp, evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');
const { items } = require('../data/economy-dump.json');
const tasks = require('../data/task-items.json').items;
const descriptions = require('../data/item-labels/description.json');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19563);
  const report = createReport('离线物品资料');
  const profile = makeProfile('sunmap-catalog-', { gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    autoShowMap:false, goonAlert:false, minimizeToTray:false, carryReminder:false });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url==='app://renderer/map.html' });
    app = started.app;
    const map = code=>evaluate(started.target.webSocketDebuggerUrl,code);
    const taskId = Object.keys(tasks).find(id=>tasks[id].name==='装有可疑物质的容器');
    const knife = items.find(it=>it.name==='杀手锋刃');
    const sausage = items.find(it=>it.name.includes('咸狗'));
    const labels = require('../data/item-labels/ch.json');
    if (!await waitFor(()=>map('!!window.api?.openLibrary && document.readyState === "complete"'),15000)) throw Error('主窗口未就绪');
    await map('api.openLibrary(' + JSON.stringify({ tab:'items', id:taskId }) + ')');
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',20000);
    const lib = code=>evaluate(target.webSocketDebuggerUrl,code);
    const ready = async (code, title) => {
      if (!report.check(title, await waitFor(()=>lib(code),15000))) throw Error(title);
    };
    await ready("!!document.querySelector('#list-host tr[data-idx]')", '资料库就绪');
    await lib('window.el=s=>document.querySelector(s)');
    await ready("el('#detail .detail-name')?.textContent==='装有可疑物质的容器' && !el('#item-supply')", '任务道具按 ID 直达，不展示市场渠道');
    const relief = items.find(it=>it.name==='老兵浅浮雕');
    const dorm = items.find(it=>it.name==='宿舍306房间钥匙');
    const aliases = require('./item-art-aliases.json');
    for (const item of [knife, { id:taskId, ...tasks[taskId] }, relief, dorm, sausage]) {
      await lib("el('#q').value=" + JSON.stringify(item.name) + ";el('#q').dispatchEvent(new Event('input',{bubbles:true}))");
      await ready("document.querySelectorAll('table tbody tr[data-idx]').length===1 && el('tr[data-idx] .cell-name')?.textContent===" + JSON.stringify(item.name), item.name+' 可按名称唯一检索');
      await lib("el('tr[data-idx]').click()");
      await ready("el('#detail [data-inspect-item]')?.dataset.inspectItem==='" + item.id + "' && el('#detail img')?.naturalWidth>0", item.name+' 详情载入图片');
      const original='app://data/item-art/'+(aliases[item.id]||item.id)+'.webp';
      await ready(`(()=>{const img=el('#detail .detail-title img');return img?.src===${JSON.stringify(original)}
        && Math.max(img.naturalWidth,img.naturalHeight)>=512})()`,item.name+' 使用高清原图');
      if (item === dorm) {
        await ready(`el('#detail .detail-title .item-picture')?.dataset.gameLabel===${JSON.stringify(labels[item.id])}`,'共图钥匙保留各自房号');
      }
      if (item === relief) {
        await lib("el('#detail .detail-title img').click()");
        await ready(`(()=>{const img=el('#shot-viewer[open] #shot-viewer-img');
          return img?.naturalWidth===1024 && img.naturalHeight===1024 && getComputedStyle(img).objectFit==='contain'})()`,'放大时按原比例呈现 SPT 浮雕正面');
        await lib("el('#shot-viewer-close').click()");
      }
      if (item.id === taskId) {
        await ready(`el('#detail .detail-title .item-picture')?.dataset.gameLabel===${JSON.stringify(item.short)}`,'无交易记录的任务道具沿用本地简称');
      }
      if (item === sausage) {
        const src='app://data/item-art/'+item.id+'.webp';
        await lib("el('#detail.wide-item [data-act=toggle-list]')?.click()");
        const localized = `['tr[data-idx]','#detail .detail-title'].every(s=>{
          const frame=el(s+' .item-picture');
          return frame?.dataset.gameLabel===${JSON.stringify(labels[item.id])} && frame.querySelector('img').src===${JSON.stringify(src)}
            && getComputedStyle(frame,'::after').content!=='none' && frame.offsetWidth>0;
        })`;
        await ready(localized,'列表和详情复用香肠原图及右上角中文简称');
        const language = code => map(`(()=>{
          const select = document.querySelector('[data-item-language]');
          select.value = ${JSON.stringify(code)};
          select.dispatchEvent(new Event('change'));
        })()`);
        await language('original');
        await ready(`['tr[data-idx]','#detail .detail-title'].every(s=>{
          const frame = el(s+' .item-picture');
          return frame && !frame.dataset.gameLabel && frame.querySelector('img').src===${JSON.stringify(src)};
        })`,'设置仅看原图后已打开的资料库同步隐藏简称');
        await language('ch');
        await ready(localized,'切回中文后列表和详情恢复简称');
        await lib("el('#detail .detail-title img').click()");
        await ready(`el('#shot-viewer.item-lightbox[open] [data-item-photo]')?.src===${JSON.stringify(src)}
          && el('#shot-viewer-img').getBoundingClientRect().width>innerWidth*.25 && !el('#shot-viewer .item-picture')`,'大图无缩略图角标，居中放大');
        await lib("el('#shot-viewer-close').click()");
      }
      await lib("el('#detail [data-inspect-item]').click()");
      await ready("el('.game-inspect[open] p')?.textContent===" + JSON.stringify(descriptions[item.id]) +
        " && el('.game-inspect img')?.naturalWidth>0 && el('.game-inspect img').src===" + JSON.stringify(original),
        item.name+' 检视显示真实本地图和中文说明');
      if (item === sausage) {
        await lib("el('.game-inspect .inspect-stage img').click()");
        await ready("!!el('#shot-viewer.item-lightbox[open]') && !!el('.game-inspect[open]')", '检视内可继续放大');
        await lib("el('#shot-viewer-close').click()");
        await ready("!el('#shot-viewer[open]') && !!el('.game-inspect[open]')", '关闭大图返回检视');
      }
      await lib("el('.game-inspect').close()");
    }
    for (const id of ['57347d9c245977448b40fa85','5c0e530286f7747fa1419862']) {
      const item=items.find(it=>it.id===id);
      const terms=id.startsWith('573') ? ['使用时间5 秒','能量+47','水分-3'] :
        ['最多 2 件','移除疼痛持续 240 秒','移除脑震荡持续 240 秒','生命恢复','300 秒','延迟 270 秒','双手颤栗','管视效应'];
      await lib("el('#q').value=" + JSON.stringify(item.name) + ";el('#q').dispatchEvent(new Event('input',{bubbles:true}))");
      await ready("el('tr[data-idx] .cell-name')?.textContent===" + JSON.stringify(item.name),item.name+' 可检索');
      await lib("el('tr[data-idx]').click()");
      await ready(`el('#item-supply')?.nextElementSibling?.textContent==='物品属性' &&
        ${JSON.stringify(terms)}.every(t=>el('[data-inspection-stats]')?.textContent.includes(t))`,item.name+' 渠道下展示可核对的属性');
      await lib("el('#detail .footprint-button').click()");
      await ready("!!el('.footprint[open]') && el('.footprint-grid img')?.naturalWidth>0 && el('.footprint footer').textContent.includes('共 1 格')",item.name+' 单格预览装入物品图');
      await lib("el('.footprint').close();el('#detail [data-inspect-item]').click()");
      await ready(`el('.game-inspect[open] .inspect-stage img')?.naturalWidth>0 &&
        el('.inspect-stage b').textContent==='${item.weight.toFixed(3)} kg' &&
        el('.inspect-stage small').textContent.includes('›') &&
        el('.game-inspect').offsetWidth>=Math.min(1060,innerWidth-30) &&
        el('.inspect-body').scrollWidth<=el('.inspect-body').clientWidth+1 &&
        ${JSON.stringify(terms)}.every(t=>el('.game-inspect .inspection-stats')?.textContent.includes(t))`,item.name+' 检视宽度、分类、重量和效果');
      if (process.env.SUNMAP_VERIFY_SHOTS) {
        const [png]=await cdp(target.webSocketDebuggerUrl,[['Page.captureScreenshot',{format:'png'}]],9000);
        require('fs').writeFileSync(require('path').join(process.env.SUNMAP_VERIFY_SHOTS,'inspect-'+id+'.png'),Buffer.from(png,'base64'));
      }
      await lib("el('.game-inspect').close()");
    }
    await lib(`window.tab=name=>el('.tab[data-tab="'+name+'"]').click();
      window.depth=(selector,value)=>{const e=el(selector+' .category-depth');e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}))};
      el('#library-clear-filters').click()`);
    for (const [tab,name] of Object.entries({items:'物品',ammo:'弹药',gear:'防具',keys:'钥匙'})) {
      await lib("tab('"+tab+"')");
      await ready(`!!el('.tab.active[data-tab=${tab}]') && !!el('.list-tools .category-depth') && !!el('tr[data-idx]')`,name+'页提供仓库分组');
      await lib("depth('.list-tools',3)");
      await ready(`!!el('tr.category-heading') && el('.list-tools .category-depth').value==='3'`,name+'页可精细分类');
      const toggle = await lib(`(()=>{
        const b=el('[data-fold-category]'),row=el('tr[data-idx]');
        b.click();
        if(!row.hidden) return false;
        b.click();
        return !row.hidden && row.dataset.idx==='0';
      })()`);
      if (!report.check(name+'页折叠和恢复分组后物品索引正确',toggle)) throw Error(name);
      await lib("depth('.list-tools',0)");
      await ready("!el('tr.category-heading') && !!el('tr[data-idx]')",name+'页可恢复散开');
    }
    await lib(`tab('gear');
      window.chooseGear = value => {
        const select=el('#f-gear-type'); select.value=value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      window.searchGear = value => {
        el('#q').value=value;
        el('#q').dispatchEvent(new Event('input',{bubbles:true}));
      };`);
    await ready("!!el('#f-gear-type option[value=backpack]')",'防具筛选包含背包');
    await lib("chooseGear('rig');searchGear('BlackRock')");
    await ready(`el('tr[data-idx] .cell-name')?.textContent.includes('BlackRock') &&
      el('tr[data-idx] .space-button')?.textContent==='20 格' && el('tr[data-idx] .item-weight')?.textContent==='1.8 kg'`,
      'BlackRock 胸挂显示空重和实际容量');
    await lib(`window.beforeSpace = el('tr[data-idx]'); beforeSpace.querySelector('.space-button').click()`);
    await ready(`!!el('.container-layout[open]') && !beforeSpace.matches('.selected') &&
      el('.space-facts').textContent.includes('外部占格 3×4') &&
      document.querySelectorAll('.space-plan .compartment').length===11 &&
      document.querySelectorAll('.space-plan rect:not(.compartment)').length===20 &&
      el('.space-plan svg').getBoundingClientRect().height>100`, '点空间只打开分仓，外部 3×4、内部 20 格分 11 仓');
    await lib("el('.container-layout button').click()");
    await ready(`!el('.container-layout[open]') && el('tr[data-idx]')===beforeSpace &&
      el('#q').value==='BlackRock' && el('#f-gear-type').value==='rig'`,'关闭后保留列表、检索和筛选');
    await lib("searchGear('');chooseGear('backpack')");
    await ready("el('#f-gear-type').value==='backpack' && document.querySelectorAll('tr[data-idx] .space-button').length>30 && !el('th[data-sort=cls]')",
      '背包按类型筛选，隐藏无关的护甲列');
    for (const [key,selector,dir] of [['capacity','.space-button',-1],['weight','.item-weight',1]]) {
      await lib("el('th[data-sort="+key+"]').click()");
      await ready(`(()=>{const values=[...document.querySelectorAll('tr[data-idx] ${selector}')].map(el=>parseFloat(el.textContent));
        return values.length>30 && values.every((n,i)=>Number.isFinite(n) && (!i || (n-values[i-1])*${dir}>=0));})()`,
        '背包可按'+(dir===1?'重量升序':'容量降序')+'排列');
    }
    await lib("searchGear('Oakley')");
    await ready(`el('tr[data-idx] .cell-name')?.textContent.includes('Mechanism') &&
      el('tr[data-idx] .item-weight')?.textContent==='0.997 kg'`, '背包重量保留到克');
    await lib("el('tr[data-idx]').click();el('#detail .space-button').click()");
    await ready(`el('.space-facts')?.textContent.includes('32 格') &&
      document.querySelectorAll('.space-plan .compartment').length===5`,'背包详情可看 4×4 主仓和四个 2×2 分仓');
    await lib("el('.container-layout button').click();el('#library-clear-filters').click();tab('items')");
    await ready("!!el('th[data-sort=cells]')",'物品页可查外部占格');
    await lib("searchGear('Beta 2')");
    await ready(`el('tr[data-idx] .space-button')?.textContent==='30 格'`,'物品行显示 Beta 2 的内部容量');
    await lib("el('tr[data-idx] .space-button').click()");
    await ready(`el('.space-facts')?.textContent.includes('外部占格 5×5') &&
      el('.container-layout footer')?.textContent.includes('5×6 格')`, '单仓外部占格与内部尺寸分开显示');
    await lib("el('.container-layout button').click();el('tr[data-idx]').click();el('#detail [data-inspect-item]').click()");
    await ready("!!el('.game-inspect .space-button') && !!el('#detail .space-button')",'物品详情和检视都提供空间入口');
    await lib("el('.game-inspect .footprint-button').click()");
    await ready("el('.footprint-grid')?.style.getPropertyValue('--cols')==='5' && el('.footprint-grid')?.style.getPropertyValue('--rows')==='5' && el('.footprint-grid img')?.naturalWidth>0 && !!el('.game-inspect[open]')",'背包占用 5×5 格，图置于格子内');
    await lib("el('.footprint').close();el('.game-inspect .space-button').click()");
    await ready("!!el('.container-layout[open]') && !!el('.game-inspect[open]')",'查看排版保留检视窗口');
    await lib("el('.container-layout button').click();el('.game-inspect').close();el('#library-clear-filters').click()");
    await lib("tab('ritual')");
    await ready("!!el('.ritual-rules > summary')",'仪式圈限制清单已载入');
    await lib(`(()=>{const q=el('.ritual-find'); q.value='沙拉'; q.dispatchEvent(new Event('input')); el('.ritual-options button').click()})()`);
    await ready("el('.ritual-fixed strong')?.textContent.includes('沙拉')",'支持搜索并固定自备沙拉');
    await lib("el('.ritual-fixed input').value=2; el('.ritual-fixed input').dispatchEvent(new Event('change'))");
    await ready("document.querySelectorAll('.ritual-fixed').length===1 && [...document.querySelectorAll('.ritual-cost')].filter(c=>c.textContent.includes('自备')).length===2", '自备件数与献祭格一致');
    await lib(`(()=>{ const bill=el('.ritual-checkout');bill.open=true;
      const fields=bill.querySelectorAll('.ritual-order input');
      fields[0].value='8'; fields[1].value='160000'; fields[1].dispatchEvent(new Event('input'));
      window.pinnedSlots=el('.ritual-slots');
    })()`);
    await lib("(async()=>{const mod=await import('app://renderer/library.js');await mod.invalidatePriceDumps()})()");
    await ready("el('.ritual-slots')===window.pinnedSlots && el('.ritual-checkout summary').textContent.includes('160,000') && el('.ritual-checkout summary').textContent.includes('多买') && el('.ritual-refresh').textContent.includes('有新价格')",'后台更新不会替换献祭格和整包账单');
    await lib("el('.ritual-refresh').click()");
    await ready("el('.ritual-slots')!==window.pinnedSlots && el('.ritual-refresh').textContent==='刷新方案' && el('.ritual-fixed input').value==='2'",'手动刷新只更新报价并保留自备件数');
    await lib(`(()=>{const bill=el('.ritual-checkout');bill.open=true;
      const bar=bill.querySelector('.ritual-toolbar');bar.querySelector('button:last-child').click();
      bar.querySelectorAll('input').forEach((e,i)=>{e.value=i?'580000':'700000';e.dispatchEvent(new Event('input'))});
      [...bar.querySelectorAll('button')].find(b=>b.textContent.includes('确认实付')&&!b.hidden).click();
    })()`);
    await ready("el('.ritual-checkout summary').textContent.includes('本次实付 120,000')",'核对余额后确认本单实付');
    await lib("el('.ritual-stock').click()");
    await ready("el('.ritual-stock').getAttribute('aria-pressed')==='true' && !el('.ritual-stock').disabled",'仓库参与开关读取当前模式推荐卖出清单');
    await lib("el('.ritual-stock').click();el('.ritual-fixed button:last-child').click()");
    await lib("el('.ritual-rules > summary').click()");
    const {ordinary,sixHourRewards}=require('../renderer/common/ritual-exclusions');
    const ids=[...Object.values(ordinary).flat(),...sixHourRewards].flatMap(r=>r.slice(2)).sort();
    await ready(`!!el('.ritual-rule-list details') && JSON.stringify([...document.querySelectorAll('[data-ritual-item]')].map(b=>b.dataset.ritualItem).sort())===${JSON.stringify(JSON.stringify(ids))} &&
      [...document.querySelectorAll('[data-ritual-item] img')].every(img=>img.naturalWidth>0 && !img.src.includes('placeholder'))`,'普通献祭及六小时限制逐项提供本地图、分组和对应跳转');
    await lib("depth('.ritual-browser',0)");
    await ready("!el('.ritual-rule-list details') && !!el('.ritual-rule-list [data-ritual-item]')",'仪式圈清单可散开');
    const id=await lib("(()=>{ const b=el('.ritual-rule-list [data-ritual-item]'); b.click(); return b.dataset.ritualItem; })()");
    await ready(`!!el('.tab.active[data-tab=items]') && el('#detail [data-inspect-item]')?.dataset.inspectItem==='${id}'`,'排除项按模板直达资料库详情');
  } catch (e) {
    report.check('隔离验收',false,e.message);
    console.error(profile.read('electron.log').slice(-1200));
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
