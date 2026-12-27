'use strict';

const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function run() {
  const profile = makeProfile('settings-preview-', {
    gameInputSetupDone:true, autoUpdateCheck:false, autoShowMap:false, miniVisible:false,
    goonAlert:false, minimizeToTray:false, miniSpawnGuide:true, miniRadar:true, gameImeGuard:false,
  });
  let app;
  try {
    const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1]) || 9489;
    const result = await launchReady({ port: await nextFreePort(port), userData: profile.userData,
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ws = result.target.webSocketDebuggerUrl;
    const ev = expr => evaluate(ws, expr);
    const ready = async expr => assert.ok(await waitFor(async () => (await ev(expr)) === true, 12000), expr);
    await ready('!!window.__settings');
    assert.equal(await ev('api.getConfig().then(c=>c.logsPath)'), profile.logs);
    await ev("window.el = selector => document.querySelector(selector); window.setSample = (id,v) => {" +
      " const input = el('#set-'+id); input.value = v; input.dispatchEvent(new Event('input',{bubbles:true})); }; " +
      "window.page = name => el('[data-settings-page='+name+']').click(); el('#btn-settings').click()");
    await ready("el('#settings-dialog').open");
    assert.equal(await ev("setSample('health-position','bottom');el('.sp-screen').dataset.position"),'bottom');
    await ev("page('value');setSample('backpack-scale',1.5)");
    assert.equal(await ev("el('.sp-hud table').style.zoom"),'1.5');
    await ready("el('.sp-hud tr[data-advice=review] img')?.naturalWidth > 0");
    await ev("for(const key of ['keep','low','value','food']) el('#set-backpack-filter-'+key).click()");
    await ready("document.querySelectorAll('.sp-hud tr[data-advice]').length===1 && !!el('.sp-hud tr[data-advice=review]')");
    await ev("el('#set-backpack-filter-food').click()");
    await ready("el('.sp-hud tr[data-advice=food]')?.textContent.includes('瓶装水')");
    await ev("el('#set-stash-sell-first').click(); el('#set-stash-sell-hints').click()");
    await ready("api.getConfig().then(c=>!c.stashSellFirst && !c.stashSellHints && el('#set-stash-sell-first').disabled)");
    await ev("page('map');setSample('marker-max',90);setSample('marker-scale',2)");
    assert.equal(await ev("el('.sp-exit img').style.width"),'52px');
    await ev("setSample('nearby-guide-size',700);setSample('nearby-guide-position','center')");
    await ready("el('.sp-nearby-stage img')?.naturalWidth>0 && Math.abs(el('.sp-nearby-stage .nearby-spawn-card').offsetWidth-700)<2");
    await ev("setSample('nearby-guide-x',30);setSample('nearby-guide-y',-10)");
    await ready("(()=>{const p=el('.sp-nearby-stage'),c=p.querySelector('.nearby-spawn-card');return Math.abs(c.offsetLeft+(c.offsetWidth-p.offsetWidth)/2-30)<2 && Math.abs(c.offsetTop+(c.offsetHeight-p.offsetHeight)/2+10)<2})()");
    await ev("setSample('mini-size',320);setSample('mini-guide-size',225);setSample('mini-guide-x',80);setSample('mini-guide-y',-17)");
    await ready("(()=>{const a=el('.sp-radar'),b=el('#mini-guide');return b.offsetWidth===720&&b.offsetLeft===-120&&Math.abs(b.offsetTop+(b.offsetHeight-a.offsetHeight)/2+17)<1})()");
    await ev("setSample('mini-guide-x',0);setSample('mini-guide-y',0)");
    await ev("setSample('mini-size',400);setSample('mini-guide-size',85)");
    await ready("el('#mini-guide-image').naturalWidth > 0 && el('.sp-radar').getBoundingClientRect().width > 0");
    for (const pos of ['top','bottom','left','right','center']) {
      const sample = await ev("setSample('mini-guide-position','" + pos + "');(() => {" +
        "const a=el('.sp-radar').getBoundingClientRect(), b=el('#mini-guide').getBoundingClientRect();" +
        "return [b.width/a.width,(b.x+b.width/2-a.x)/a.width,(b.y+b.height/2-a.y)/a.height]})()");
      const [ratio,x,y] = sample;
      assert.ok(Math.abs(ratio-.85)<.01 && Math.sign(Math.round((x-.5)*100)) === (pos==='left'?-1:pos==='right'?1:0)
        && Math.sign(Math.round((y-.5)*100)) === (pos==='top'?-1:pos==='bottom'?1:0), pos + ' ' + sample);
    }
    await ev("setSample('mini-indoor-zoom',2.25);el('.sp-fit').click()");
    assert.equal(await ev("el('.sp-radar .sp-tile').style.backgroundSize"), '225%');
    await ev("el('.sp-toggle').click()");
    assert.equal(await ev("el('#sp-canvas').hidden"), true);
    await ev("el('.sp-toggle').click()");
    for (const [width,height] of [[1440,900],[990,700],[740,560],[540,720]]) {
      await cdp(ws,[['Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false}]]);
      await sleep(150);
      const metrics = await ev("(() => {const d=el('#settings-dialog');d.scrollTop=d.scrollHeight;" +
        "const p=el('#display-preview').getBoundingClientRect(),a=d.getBoundingClientRect(),c=el('#sp-canvas').getBoundingClientRect();" +
        "return {fits:d.scrollWidth<=d.clientWidth+2,shown:p.top>=a.top && p.bottom<=a.bottom && c.width>0,space:a.height-p.height,overflow:d.scrollWidth-d.clientWidth}})()");
      console.log(width,height,metrics);
      assert.ok(metrics.fits && metrics.shown && metrics.space>140);
    }
    await cdp(ws,[['Emulation.clearDeviceMetricsOverride',{}]]);
    await ev("el('#settings-dialog').close();el('#btn-settings').click();page('value')");
    assert.equal(await ev("el('#set-stash-sell-first').checked"), false);
    assert.equal(await ev('api.getConfig().then(c=>c.miniVisible)'),false);
    const groups = await ev("(async()=>{const {groupScanRows}=await import('./common/scan-changes.js');" +
      "const panel=document.createElement('div');panel.innerHTML='<div id=\"stash-shot-rows\"></div><div id=\"stash-shot-status\"></div><details id=\"stash-shot-unresolved\"><summary></summary><pre></pre></details>';" +
      "const ui=AquaStashShotUI.wire({panel,groupScanRows,getMode:()=> 'pve'});" +
      "ui.openMixed({mode:'pve',saleStatus:'ready',sellFirst:true,rows:[" +
      "{name:'天线',count:2,keepReason:'任务'},{name:'材料',count:1,previousTotal:1,canSell:true},{name:'弹药',count:1,canSell:true,quantityUncertain:true}]});" +
      "const first=panel.querySelector('[data-scan-group]');return [first.dataset.scanGroup,first.open,panel.querySelectorAll('.stash-sale').length,panel.querySelectorAll('.stash-keep').length,panel.querySelectorAll('.stash-review').length]})()");
    assert.deepEqual(groups,['sell',true,1,1,1]);
    console.log('PASS 地图、雷达五种位置、健康提示、估值、仓库分组与设置回读');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
