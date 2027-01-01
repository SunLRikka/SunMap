'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');
const { libraryBossRows } = require('../renderer/common/boss-library');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19569);
  const report = createReport('换装图标');
  const {traders} = require('../data/quests-dump.json');
  const bosses = libraryBossRows([],require('../data/wiki-boss-details.json'))
    .filter(b => ['big-pipe','birdeye','vengeful-killa'].includes(b.normalizedName))
    .map(b => ({slug:b.normalizedName,id:b.id,portrait:b.portrait}));
  const profile = makeProfile('sunmap-costumes-', {
    gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    mascotBossUnlocked:true, mascotTrader:false, mascotBoss:false, showTrader:true,
  });
  let app;
  try {
    const started = await launchReady({port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t=>t.url==='app://renderer/map.html'});
    app = started.app;
    const map = expr=>evaluate(started.target.webSocketDebuggerUrl,expr);
    async function ready(run,expr,title) {
      if (!await waitFor(()=>run(expr),9000)) throw Error(title);
      report.check(title,true);
    }
    await ready(map,'!!window.__view?.iconSet && !!window.__quest?.dump','隔离地图与任务已加载');
    await map(`performance.setResourceTimingBufferSize(3000);
      window.el=s=>document.querySelector(s);
      window.russian=()=>el('.trader-portrait[data-slug=prapor]');
      if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click();
      if (!el('#quest-search-all').checked) el('#quest-search-all').click();
      el('#quest-q').value='打靶训练';el('#quest-q').dispatchEvent(new Event('input'));
      api.openLibrary({tab:'boss',mode:'pve'})`);
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',15000);
    const lib = expr=>evaluate(target.webSocketDebuggerUrl,expr);
    await lib(`performance.setResourceTimingBufferSize(3000);
      window.el=s=>document.querySelector(s);
      window.bosses=${JSON.stringify(bosses)};
      window.row=b=>el('[data-boss="'+b.id+'"]');
      window.thumb=b=>row(b)?.closest('tr').querySelector('img');
      window.normal=()=>bosses.length===3 && bosses.every(b=>thumb(b)?.src.endsWith('/boss-portraits/'+b.portrait+'.webp'))`);
    await ready(lib,'normal()','三名增补 Boss 默认使用原版头像');
    await ready(map,"russian()?.src.endsWith('/prapor.webp') && russian().naturalWidth>0",'任务列表默认使用俄商原版头像');
    await map("el('#mascot-trader').click()");
    const sticker = await map("(async()=>{const {chibiInstalled}=await import('./common/mascot-portraits.js');return {installed:chibiInstalled,hidden:el('#mascot-trader-style').hidden}})()");
    report.check('只提供已安装的商人换装风格',sticker.hidden === !sticker.installed);
    const activeFile = sticker.installed ? '/chibi-prapor.webp' : '/cos_prapor.svg';
    await ready(map,"russian()?.src.endsWith('"+activeFile+"') && russian().naturalWidth>0",'已挂载的任务头像随换装即时切换');
    await map('russian().click()');
    await ready(map,"el('#shot-viewer[open] #shot-viewer-img')?.src===russian().src",'任务列表商人头像可原图放大');
    await map("el('#shot-viewer-close').click()");
    report.check('商人开关独立于 Boss',await lib('normal()'));
    const bad = await lib(`(async()=>{
      const {traderPortraitUrl}=await import('./common/mascot-portraits.js');
      const slugs=${JSON.stringify(Object.values(traders).map(t=>t.slug))};
      return (await Promise.all(slugs.map(async slug=>{
        const img=new Image();img.src=traderPortraitUrl(slug);
        try {await img.decode()} catch {return slug}
        const file = ${sticker.installed} ? 'chibi-'+slug+'.webp' : 'cos_'+slug+'.svg';
        return img.src==='app://data/trader-portraits/'+file ? '' : slug;
      }))).filter(Boolean);
    })()`);
    report.check('16 位商人均可加载所选风格',Object.keys(traders).length===16 && !bad.length,bad.join(','));
    await map("el('#mascot-boss').click()");
    await ready(lib,"bosses.every(b=>thumb(b)?.src.endsWith('/icons/cos_'+b.slug+'.svg'))",'三名 Boss 列表换装使用各自的 SVG');
    for (const [index,b] of bosses.entries()) {
      const zoom = await lib(`(async()=>{
        const b=bosses[${index}]; row(b).click();
        const hero=el('#detail .boss-hero'), small=thumb(b);
        small.loading='eager';await Promise.all([small.decode(),hero.decode()]);
        hero.click();
        const image=el('#shot-viewer[open] #shot-viewer-img');
        await image?.decode();
        const same=small.src===hero.src && !hero.dataset.fallback && image?.src===small.src;
        el('#shot-viewer-close')?.click();
        return same;
      })()`);
      report.check(b.slug+' 列表、详情和放大共用一张矢量图',zoom);
    }
    // 增补 Boss 未必有当期地图刷新点。独立视图只测试图标映射，不写入用户地图数据。
    const legend = await map(`(()=>{
      const slugs=${JSON.stringify(bosses.map(b=>b.slug))};
      const view=new __view.constructor(document.createElement('div'));
      view.iconSet=__view.iconSet;
      view.costumes=__view.costumes;
      view.detail={id:'test',wikiBossRanges:slugs.map((bossKey,x)=>({
        bossKey,bossKeys:[bossKey],position:{x,y:0,z:0}
      }))};
      return view.getLegend().flatMap(g=>g.items).filter(m=>m.id.startsWith('boss:')).map(m=>m.icon);
    })()`);
    report.check('地图图例按稳定名称匹配三张 SVG',bosses.every(b=>legend.includes('cos_'+b.slug+'.svg')),legend.join(','));
    await map("el('#mascot-trader').click()");
    await ready(map,"russian()?.src.endsWith('/prapor.webp') && russian().naturalWidth>0",'关闭商人换装后恢复普通头像');
    await map("el('#mascot-boss').click()");
    await ready(lib,'normal()','关闭 Boss 换装后恢复普通头像');
    const requested = `performance.getEntriesByType('resource').filter(e=>
      e.name.includes('/trader-portraits/cos_') && e.name.endsWith('.webp')).map(e=>e.name)`;
    const old = [...await map(requested), ...await lib(requested)];
    report.check('地图与资料库均未请求旧版商人换装图',!old.length,old.join(','));
  } catch (error) {
    report.check('隔离验收',false,error.message);
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
