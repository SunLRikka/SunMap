'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, waitForTarget, sleep, screenshot } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');
const { TRADER_IDS } = require('../renderer/common/player-state');
const { DEFAULT_LEAD, MAX_LEAD } = require('../renderer/common/restock-contract');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 19429);
  const out = process.argv.find(a => a.startsWith('--screens='))?.slice(10);
  const now = Date.now();
  const profile = makeProfile('trader-restocks-', {
    gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    goonAlert:false, minimizeToTray:false, carryReminder:false, autoShowMap:false,
    playerStatusByMode:{ pve:{ pmcLevel:22 } },
    traderRestocks:{ pve:{ fetchedAt:now, traders:{
      [TRADER_IDS.prapor]:{ nextAt:now+3600000 }, [TRADER_IDS.therapist]:{ nextAt:now+4800000 },
    } } },
  });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url.endsWith('/map.html') });
    app = started.app;
    const mapURL = started.target.webSocketDebuggerUrl;
    const map = expr => evaluate(mapURL, expr);
    const ready = async (ev, expr) => assert.ok(await waitFor(() => ev(expr),12000),expr);
    const helpers = `window.el=s=>document.querySelector(s);window.all=s=>[...document.querySelectorAll(s)];
      window.bell=i=>all('.restock-bell')[i];window.choice=i=>all('.restock-choice')[i];
      window.lead=i=>choice(i).querySelector('[type=number]');window.check=i=>choice(i).querySelector('[type=checkbox]');
      window.submit=()=>el('.restock-dialog [type=submit]').click();`;
    const fits = "all('.trader-tile,.restock-timer,.restock-dialog,.restock-choice').every(n=>n.scrollWidth<=n.clientWidth+1)";
    await ready(map,'!!window.__quest?.dump && !!window.__view');
    await map(helpers + "el('#btn-settings').click();el('[data-settings-page=levels]').click();el('#set-mode-bar [data-mode=pve]').click()");
    await ready(map,"bell(0)?.dataset.enabled==='false' && el('.restock-timer span').textContent!=='--:--:--'");
    assert.equal(await map("all('.restock-bell').length"),Object.keys(TRADER_IDS).length);
    const skierName = `el('.trader-tile[data-trader="${TRADER_IDS.skier}"] strong')?.textContent`;
    assert.equal(await map(skierName),'滑雪者');
    assert.ok(await map("all('.restock-bell').every(b=>b.dataset.enabled==='false') && all('.restock-timer span')[2].textContent==='--:--:--'"));
    await map("el('[data-restock-all]').scrollIntoView({block:'center'});window.first=el('.restock-timer span').textContent");
    await ready(map,"el('.restock-timer span').textContent!==first");
    assert.ok(await map(fits));
    if (out) await screenshot(mapURL,path.join(out,'restock-map.png'));
    await map("bell(0).click()");
    assert.ok(await map("all('.restock-choice').length===1 && !check(0).checked && lead(0).disabled"));
    assert.equal(await map('lead(0).valueAsNumber'),DEFAULT_LEAD);
    await map("check(0).click();lead(0).value=" + (MAX_LEAD+1) + ";submit()");
    assert.ok(await map("el('.restock-dialog').open && !lead(0).validity.valid"));
    await map("lead(0).value=0;submit()");
    await ready(map,"!el('.restock-dialog') && bell(0).dataset.enabled==='true' && bell(0).title.includes('补货时提醒')");
    assert.ok(await map("getComputedStyle(el('.trader-tile small')).display!=='none' && getComputedStyle(bell(0)).color!==getComputedStyle(bell(1)).color"));
    console.log('PASS 默认关闭、倒计时走秒、单人到点、范围校验和信任度未解锁态');

    await map("api.openLibrary({tab:'player-status',mode:'pve'})");
    const target = await waitForTarget(port,t=>t.url.endsWith('/library.html'),12000);
    assert.ok(target,'无法打开资料库');
    const url = target.webSocketDebuggerUrl;
    const lib = expr => evaluate(url,expr);
    await lib(helpers + 'true');
    await ready(lib,"bell(0)?.dataset.enabled==='true'");
    assert.equal(await lib(skierName),'滑雪者');
    await lib("window.draft=el('[name=pmc]');draft.value=28;draft.dispatchEvent(new Event('input',{bubbles:true}));el('[data-restock-all]').click()");
    assert.equal(await lib("all('.restock-choice').length"),Object.keys(TRADER_IDS).length);
    await lib("check(1).click();lead(1).value=7");
    if (out) await screenshot(url,path.join(out,'restock-all.png'));
    // 总设置打开后，另一个窗口修改第一个商人，保存时只能提交改动过的第二个商人。
    await map("bell(0).click();lead(0).value=8;submit()");
    await ready(lib,"bell(0).title.includes('8 分钟')");
    await lib("submit()");
    await ready(map,"bell(0).title.includes('8 分钟') && bell(1).title.includes('7 分钟')");
    assert.ok(await lib("el('[name=pmc]')===draft && draft.value==='28' && bell(1).dataset.enabled==='true'"));
    assert.equal(await map("el('#settings-player-inline [name=pmc]').value"),'22');
    await lib("bell(1).click();check(0).click();el('.restock-dialog [type=button]').click()");
    await ready(lib,"!el('.restock-dialog') && bell(1).dataset.enabled==='true'");
    await cdp(url,[['Emulation.setDeviceMetricsOverride',{width:940,height:600,deviceScaleFactor:1,mobile:false}]]);
    await lib("el('[data-restock-all]').scrollIntoView({block:'start'});bell(1).click()");
    if (out) await screenshot(url,path.join(out,'restock-single.png'));
    assert.ok(await lib(fits),'角色页窄窗溢出 ' + JSON.stringify(await lib("all('.trader-tile,.restock-timer,.restock-dialog,.restock-choice').filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth])")));
    await lib("check(0).click();submit()");
    await ready(map,"bell(1).dataset.enabled==='false'");
    console.log('PASS 两窗口同步、批量仅保存改动、独立角色草稿、取消和关闭提醒');

    await lib("window.old=el('trader-restocks');el('#mode-switch [data-mode=regular]').click()");
    await ready(lib,"!old.isConnected && !old.cleanup && bell(0)?.dataset.enabled==='false'");
    await lib("el('#mode-switch [data-mode=pve]').click()");
    await ready(lib,"bell(0)?.dataset.enabled==='true'");
    await map("el('[data-settings-page=general]').click()");
    await ready(map,"!el('trader-restocks').cleanup");
    await map("el('[data-settings-page=levels]').click()");
    await ready(map,"!bell(0).disabled && bell(0).dataset.enabled==='true'");
    await map("el('#settings-dialog').close()");
    await ready(map,"!el('trader-restocks').cleanup");
    console.log('PASS 分模式隔离、切页和关闭清理、重新进入恢复');

    // 用独立副本注入读取失败和乱序返回，保留两个真实窗口的 preload 接口。
    await map(`window.copy=el('trader-restocks').cloneNode(true);
      window.btn=copy.querySelector('[data-restock-all]');window.icon=copy.querySelector('.restock-bell');
      window.stale=api.getTraderRestocks('pve');window.readCount=0;window.released=0;
      copy.bind({
        onTraderRestocks(fn){window.pushSnapshot=fn;return ()=>window.released++},
        getTraderRestocks(){if(!readCount++)throw Error();return new Promise(resolve=>window.resolveRead=resolve)},
        saveTraderRestocks(){throw Error()}
      },'pve','PVE');
      document.body.append(copy);true`);
    await ready(map,"btn.textContent.includes('重试') && icon.disabled");
    await map(`(async()=>{btn.click();const data=await stale;const fresh=structuredClone(data);
      Object.values(fresh.traders)[0].enabled=false;pushSnapshot(fresh);resolveRead(data)})()`);
    assert.ok(await map("icon.dataset.enabled==='false' && !icon.disabled && readCount===2"));
    await map("icon.click();check(0).click();lead(0).value=13;submit()");
    await ready(map,"el('.restock-dialog [role=alert]')?.textContent.includes('失败') && !lead(0).disabled && lead(0).value==='13'");
    await map("copy.remove()");
    await ready(map,"released===1 && !el('.restock-dialog')");
    console.log('PASS 读取重试、旧结果不覆盖广播、失败保留输入、移除后释放订阅与弹窗');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
