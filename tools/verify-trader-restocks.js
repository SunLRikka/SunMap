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
      args:['--mute-audio','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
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
    await lib("bell(1).click();check(0).click();el('.restock-dialog [data-cancel]').click()");
    await ready(lib,"!el('.restock-dialog') && bell(1).dataset.enabled==='true'");
    await cdp(url,[['Emulation.setDeviceMetricsOverride',{width:940,height:600,deviceScaleFactor:1,mobile:false}]]);
    await lib("el('[data-restock-all]').scrollIntoView({block:'start'});bell(1).click()");
    if (out) await screenshot(url,path.join(out,'restock-single.png'));
    assert.ok(await lib(fits),'角色页窄窗溢出 ' + JSON.stringify(await lib("all('.trader-tile,.restock-timer,.restock-dialog,.restock-choice').filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth])")));
    await lib("check(0).click();submit()");
    await ready(map,"bell(1).dataset.enabled==='false'");
    console.log('PASS 两窗口同步、批量仅保存改动、独立角色草稿、取消和关闭提醒');

    // 两窗均用静音输出。检查实际送给 Web Audio 的片段、增益和次数，不依赖外接音箱。
    const soundProbe = `window.probe=[];
      const startAudio = AudioBufferSourceNode.prototype.start, connectAudio = AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(node,...args) {
        if(node instanceof GainNode) this.testVolume=node.gain.value;
        return connectAudio.call(this,node,...args);
      };
      AudioBufferSourceNode.prototype.start=function(...args) {
        if(this.context instanceof AudioContext) probe.push([this.buffer.length,Math.round(this.testVolume*100)]);
        return startAudio.apply(this,args);
      };
      window.sound=()=>choice(0).querySelector('select');window.volume=()=>el('.restock-volume input');true`;
    await map(soundProbe);
    await lib(soundProbe);
    await map("el('[data-restock-all]').click()");
    assert.ok(await map("all('.restock-sound select').every(s=>s.value==='mute' && s.options.length===1)"));
    assert.ok(await map(fits));
    await map("volume().value=37;volume().dispatchEvent(new Event('input'));choice(0).querySelector('[data-listen]').click()");
    await ready(map,"probe.length===0 && el('.restock-dialog [role=alert]').textContent.includes('静音')");
    await map(`(() => {
      const wave=new Uint8Array(44+8000).fill(128), view=new DataView(wave.buffer);
      const text=(i,s)=>wave.set(new TextEncoder().encode(s),i);
      const u32=(i,n)=>view.setUint32(i,n,true),u16=(i,n)=>view.setUint16(i,n,true);
      text(0,'RIFF');u32(4,wave.length-8);text(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);
      u32(24,8000);u32(28,8000);u16(32,1);u16(34,8);text(36,'data');u32(40,8000);
      for(let i=44;i<wave.length;i++) wave[i]+=Math.round(60*Math.sin(i*.36));
      const transfer=new DataTransfer(),input=choice(0).querySelector('[type=file]');
      transfer.items.add(new File([wave],'test.wav',{type:'audio/wav'}));
      input.files=transfer.files;input.dispatchEvent(new Event('change'));
    })()`);
    await ready(map,"sound().value==='custom'");
    await map("submit()");
    await ready(map,"!el('.restock-dialog')");
    await lib("bell(0).click()");
    assert.ok(await lib("sound().value==='custom' && volume().value==='37'"));
    await lib("choice(0).querySelector('[data-listen]').click()");
    await ready(lib,"probe.length===1 && probe[0][0]===24000 && probe[0][1]===37");
    // 当前倒计时不到一小时，进入提醒窗口会走与定时到点相同的 tick。
    await lib("lead(0).value=61;submit()");
    await ready(map,"probe.length===1 && probe[0][0]===24000 && probe[0][1]===37");
    await lib("bell(0).click();lead(0).value=62;submit()");
    await ready(map,"bell(0).title.includes('62 分钟')");
    assert.equal(await map("probe.length"),1);
    assert.equal(await lib("probe.length"),1);
    await lib("bell(0).click();sound().value='mute';choice(0).querySelector('[data-listen]').click()");
    await ready(lib,"el('.restock-dialog [role=alert]').textContent.includes('静音')");
    await lib("el('.restock-dialog [data-cancel]').click()");
    console.log('PASS 默认仅文字、自定义 WAV、跨窗试听、音量、静音和同批单次主窗口播放');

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
