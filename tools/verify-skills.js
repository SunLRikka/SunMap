'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, waitForTarget, sleep, screenshot } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');
const { startingSkills } = require('../renderer/common/progress-data');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 19428);
  const out = process.argv.find(a => a.startsWith('--screens='))?.slice(10);
  const profile = makeProfile('skill-library-', {
    gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    playerStatusByMode:{ pve:{ pmcLevel:22,pmcXp:623003,skills:{
      ...Object.fromEntries(startingSkills.map(id => [id,{level:1,xp:4.25}])),
      Endurance:{level:3,xp:17.8}, Strength:{level:8,xp:54},
      Health:{level:51,xp:0}, Vitality:{level:2,xp:13}, Attention:{level:4,xp:12.4} } },
      regular:{skills:{Endurance:{level:12,xp:7}}} },
  });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url.endsWith('/map.html') });
    app = started.app;
    const map = expr => evaluate(started.target.webSocketDebuggerUrl, expr);
    const ready = async (ev, expr) => assert.ok(await waitFor(() => ev(expr),12000),expr);
    await ready(map,'!!window.__quest?.dump && !!window.__view');
    await map("window.el=s=>document.querySelector(s);el('#btn-settings').click();el('[data-settings-page=levels]').click()");
    await map("el('#set-mode-bar [data-mode=pve]').click()");
    await ready(map,"el('#settings-player-inline [data-skill=Endurance] progress')?.max===40");
    await map("el('#settings-player-inline .skill-editor').open=true;el('#settings-player-inline [data-skill=Endurance] .skill-link img').click()");
    const target = await waitForTarget(port,t=>t.url.endsWith('/library.html'),12000);
    assert.ok(target,'点击技能图标未打开资料库');
    const url = target.webSocketDebuggerUrl;
    const lib = expr => evaluate(url,expr);
    const wait = expr => ready(lib,expr);
    await wait("!!document.querySelector('[data-skill-detail=Endurance]')");
    await lib("window.el=s=>document.querySelector(s); window.all=s=>[...document.querySelectorAll(s)]");
    await wait("all('.sk-card img').length===35 && all('.sk-card img').every(i=>i.naturalWidth)");
    console.log('验收角色',await map("[el('#set-game-mode').value,el('#settings-player-inline [data-skill=Endurance] .skill-progress').innerText]"),
      await lib("[el('#mode-switch .active').textContent,el('.sk-status').innerText]"));
    assert.equal(await lib("el('.sk-detail progress').max"),40);
    assert.ok(await lib("el('.sk-detail').innerText.includes('22.2') && el('.sk-detail').innerText.includes('冲刺')"));
    assert.equal(await lib("all('.sk-detail [data-act=open-url]').length"),2);
    const fits = "all('.sk-card,.sk-detail,.sk-ref,.list-host,.detail-body').every(n=>n.scrollWidth<=n.clientWidth+1)";
    if (out) await screenshot(url,path.join(out,'skills.png'));
    const overflow = "all('.sk-card,.sk-detail,.sk-ref,.list-host,.detail-body').filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth,n.innerText.slice(0,12)]).slice(0,5)";
    assert.ok(await lib(fits),'技能列表或详情横向溢出 ' + JSON.stringify(await lib(overflow)));
    console.log('PASS 设置图标直达耐力、进度、提升说明、双 Wiki 和 35 项图标');
    await lib("el('[data-mode=regular]').click()");
    await wait("el('.sk-detail progress')?.value===7 && el('.sk-detail progress').max===100");
    await lib("el('[data-mode=pve]').click()");
    await wait("el('.sk-detail progress')?.value===17.8");
    await lib("el('[data-skill-edit]').click()");
    await wait("document.activeElement===el('[data-skill=Endurance] [name=skillLevel]') && !!document.activeElement");
    assert.ok(await lib(`(() => {
      const panel=el('.skill-panel'), last=el('.skill-panel > .skill-rows .skill-row:last-child');
      const pmc=el('[data-experience] progress');
      return panel.clientHeight>=panel.scrollHeight-1 && last.getBoundingClientRect().bottom<=el('.trader-strip').getBoundingClientRect().top &&
        parseFloat(getComputedStyle(el('[name=skillXp]')).fontSize)>=16 &&
        pmc.max===78369 && pmc.value===45025 && pmc.parentElement.innerText.includes('33,344') &&
        el('[data-skill=Health] progress').position===1;
    })()`),'角色经验、精英进度或技能展开高度异常');
    if (out) await screenshot(url,path.join(out,'player-status.png'));
    await lib("window.draft=el('[data-skill=Endurance] [name=skillXp]');draft.value='18.9';draft.dispatchEvent(new Event('input',{bubbles:true}));el('[data-skill=Endurance] .skill-link strong').click()");
    await wait("!!el('[data-skill-detail=Endurance]')");
    await lib("el('[data-skill-edit]').click()");
    await wait("el('[data-skill=Endurance] [name=skillXp]')===draft && draft.value==='18.9'");
    console.log('PASS 模式独立、点击技能名称查阅和返回编辑保留草稿');
    await lib("el('[data-tab=skills]').click()");
    await wait("!!el('[data-skill-filter=combat]')");
    await lib("el('[data-skill-filter=combat]').click()");
    await wait("all('.sk-card').length===15");
    await lib("el('#q').value='smg';el('#q').dispatchEvent(new Event('input'))");
    await wait("all('.sk-card').length===1 && !!el('[data-skill-id=SMG]')");
    await lib("el('[data-tab=items]').click()");
    await wait("el('[data-tab=items]').classList.contains('active') && !el('#q').value");
    await lib("el('#q').value='布洛芬';el('#q').dispatchEvent(new Event('search'));el('[data-tab=skills]').click()");
    await wait("el('#q').value==='smg' && !!el('[data-skill-id=SMG]')");
    await lib("el('[data-tab=items]').click()");
    await wait("el('#q').value==='布洛芬'");
    console.log('PASS 技能和物品的搜索词独立恢复');
    await map("el('#settings-player-inline [data-skill=Health] .skill-link').click()");
    await wait("el('[data-skill-detail=Health]')?.innerText.includes('精英') && !el('#q').value && all('.sk-card').length===35");
    await cdp(url,[['Emulation.setDeviceMetricsOverride',{width:940,height:600,deviceScaleFactor:1,mobile:false}]]);
    await lib("el('#library-theme').value='wiki';el('#library-theme').dispatchEvent(new Event('change',{bubbles:true}))");
    await wait("!!document.querySelector('[data-library-theme=wiki]')");
    assert.ok(await lib(fits),'窄窗技能列表或详情横向溢出');
    if (out) await screenshot(url,path.join(out,'skills-light.png'));
    const taskId = await lib("el('.sk-detail [data-kind=task]').dataset.id");
    await lib("el('.sk-detail [data-kind=task]').click()");
    await ready(map,"!el('#settings-dialog').open && el('#info-card').dataset.taskId==='" + taskId + "' && !!el('#info-card').getClientRects().length");
    await lib("el('[data-skill-id=Endurance]').click();el('[data-skill-module=heating]').click()");
    await wait("el('[data-tab=hideout]').classList.contains('active') && el('#detail').innerText.includes('供暖')");
    console.log('PASS 分类、搜索、跨窗口重新定位、精英进度、浅色窄窗、任务及设施跳转');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
