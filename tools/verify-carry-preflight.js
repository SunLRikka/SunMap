'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { makeProfile } = require('./lib/suite');
const { cdp, evaluate, waitFor, sleep, screenshot } = require('./lib/cdp');
const { nextFreePort } = require('./verify-all');
const { createRoomServer } = require('../server/server');
const { PROTO, roomKey } = require('../server/protocol');
const { carryRequestRecord } = require('../renderer/common/carry-request');

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 19430);
  const out = process.argv.find(a => a.startsWith('--screens='))?.slice(10);
  const tasks = require('../data/quests-dump.json').tasks;
  const mine = ['背景调查','水瓶座行动'].map(name => tasks.find(t => t.name === name));
  const keys = mine.map(task => 'k:' + task.objectives.find(o => o.requiredKeys?.length).requiredKeys[0][0]);
  const hose = require('../data/economy-dump.json').items.find(i => i.name === '波纹软管').id;
  const request = carryRequestRecord({ itemId:hose, count:3, token:'0123456789ab', source:'hideout' });
  const roomId = '进图核对', pass = 'test';
  const server = createRoomServer({ host:'127.0.0.1', port:0, logLevel:'error' });
  const localPort = await new Promise(resolve => server.start(resolve));
  let app, profile, peer;
  try {
    profile = makeProfile('carry-preflight-', {
      gameMode:'pve', gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
      goonAlert:false, minimizeToTray:false, carryReminder:true, autoShowMap:false, squadPreview:false,
      room:{ enabled:true, url:'127.0.0.1', port:localPort, roomId, pass, nick:'我', peerId:'selfTEST', shareQuests:true },
      quests:{ carryOpen:true, checkedOnly:true, byMode:{ pve:{ checked:mine.map(t=>t.id) } } },
    });
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const dir = path.join(profile.logs,'log_' + session);
    fs.mkdirSync(dir);
    const file = path.join(dir, session + ' application_000.log');
    fs.writeFileSync(file,'');
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url.endsWith('/map.html') });
    app = started.app;
    const url = started.target.webSocketDebuggerUrl;
    const ev = expr => evaluate(url,expr);
    const ready = async expr => assert.ok(await waitFor(()=>ev(expr),12000),expr);
    await ready("!!window.__quest?.dump && !!window.__view && api.roomStatus().then(r=>r.status==='online')");
    await ev("window.el=s=>document.querySelector(s);window.all=s=>[...document.querySelectorAll(s)];api.selectMap({key:'customs'})");
    await ready("__view.detail?.key==='customs' && __quest.checked.size===2");
    const map = await ev('__view.detail.id');
    peer = new WebSocket('ws://127.0.0.1:' + localPort + '/ws');
    const send = msg => peer.send(JSON.stringify(msg));
    peer.onopen = () => send({ t:'hello', v:PROTO, room:roomKey(roomId,pass), nick:'同伴', pid:'mateTEST' });
    await ready("api.roomStatus().then(r=>r.peers.some(p=>p.id==='mateTEST'))");
    send({t:'map',map});
    const share = carried => send({t:'quests', ids:[mine[0].id], plan:{ map, carried:[request,...carried] }});
    share(keys);
    await ready("all('#qcarry-body .carry-choice[data-carried=true]').length>=2 && !!el('[data-group^=\"request:\"] .qcarry-chip')");
    await ev(`el('[data-group^="request:"] .qcarry-chip').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
    await ready("el('.carry-pop .carry-discard')?.textContent.includes('每人每局可丢 1 件')");
    assert.ok(await ev("el('.carry-pop .carry-discard').textContent.includes('超出部分')"));
    if (out) await screenshot(url,path.join(out,'carry-limit.png'));
    await ev("el('#qcarry-request').click()");
    await ready("!!el('#cr-items button')");
    await ready("!!el('#cr-filters [data-category]') && !!el('#cr-items .category-section') && el('#cr-items img')?.naturalWidth>0");
    const bounds = () => ev(`(()=>{
      const box=el('#carry-request'),r=box.getBoundingClientRect(),h=el('#cr-handle').getBoundingClientRect();
      return {x:r.left,y:r.top,w:r.width,h:r.height,bar:h.top+h.height/2};
    })()`);
    const start = await bounds();
    const drag = (x,y,dx,dy) => cdp(url,[
      ['Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,x,y,clickCount:1}],
      ['Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:x+dx,y:y+dy}],
      ['Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',x:x+dx,y:y+dy,clickCount:1}],
    ]);
    assert.ok(await ev(`getComputedStyle(el('#carry-request')).resize==='both' &&
      el('#cr-items img').offsetWidth>=64 && parseFloat(getComputedStyle(el('#cr-items button')).fontSize)>=16`));
    await drag(start.x+start.w-5,start.y+start.h-5,-70,-50);
    const resized = await bounds();
    assert.ok(resized.w<start.w && resized.h<start.h,JSON.stringify({start,resized}));
    await drag(resized.x+48,resized.bar,30,20);
    const moved = await bounds();
    assert.ok(moved.x>resized.x && moved.y>resized.y,JSON.stringify({resized,moved}));
    await ev(`(()=>{const select=el('#cr-filters select');select.value='0';select.dispatchEvent(new Event('change'));})()`);
    await ready("!el('#cr-items .category-section') && !!el('#cr-items button')");
    console.log('PASS 提出需求可拖动、双向缩放，高清图文及仓库分组可散开');
    assert.ok(await ev(`(() => {
      const button=all('#cr-items button').find(b=>b.title.includes('每人每局可丢'));
      if(!button) return false;
      button.click();
      return el('#cr-status').textContent.includes('每人每局可丢') && !el('#cr-send').disabled;
    })()`));
    if (out) await screenshot(url,path.join(out,'carry-request.png'));
    await ev("el('#cr-close').click()");
    console.log('PASS 本机房间接收多件代带需求，详情和提出需求分别显示每人每局限额');

    const now = new Date();
    const stamp = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0,-1).replace('T',' ');
    fs.appendFileSync(file, ['MatchingCompleted:0','scene preset path:maps/customs_preset.bundle rcid:bigmap',
      "TRACE-NetworkGameCreate profileStatus: 'Location: bigmap, Side: Usec'"]
      .map(line => stamp+'|1.4.0.0|Info|application|'+line+'\n').join(''));
    await ready("api.getState().then(s=>!!s.preflight && s.raidRole==='pmc')");
    assert.ok(await ev("!el('#carry-check').open && __quest.hiddenObjectives.size===0 && __quest.carried.size===0"));
    share(keys.slice(0,1));
    await ready("el('#carry-check').open");
    assert.deepEqual(await ev("all('#carry-proposals input[data-key^=track]').map(n=>n.dataset.key)"), ['track:'+keys[1]]);
    if (out) await screenshot(url,path.join(out,'carry-mixed.png'));
    share(keys);
    await ready("!el('#carry-check').open");
    assert.ok(await ev("__quest.checked.size===2 && __quest.hiddenObjectives.size===0 && __quest.carried.size===0"));
    console.log('PASS 两把钥匙由队友携带免核对，缺一把只核对一把，队友补齐后关闭且继续跟踪');
  } finally {
    peer?.close();
    if (app?.alive) { app.kill(); await sleep(900); }
    await new Promise(resolve=>server.close(resolve));
    profile?.cleanup();
  }
}
run().catch(e=>{ console.error(e); process.exitCode=1; });
