'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRoomServer } = require('../server/server');
const { RoomClient } = require('../src/room-client');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function checkFocusedRoute(ev, ready) {
  await ev(`el('#settings-dialog').close();
    if (!el('#quest-search-all').checked) el('#quest-search-all').click();
    el('#quest-q').value = '美味香肠';
    el('#quest-q').dispatchEvent(new Event('input'));
    window.shops = __quest.dump.tasks.find(t=>t.name==='美味香肠');
    window.shopRow = () => el('#quest-list .quest-row[data-task-id="'+shops.id+'"]');
    window.shopStops = () => plans.at(-1).tasks.filter(p=>p.taskId===shops.id);
    window.shopObjective = () => shopRow().querySelector('.quest-obj[data-objective-index="1"]')`);
  await ready('!!shopRow()');
  await ev("shopRow().querySelector('.quest-row-main').click()");
  await ready('!!shopObjective()?.querySelector("[data-quest-location]")');
  await ev(`if (!el('#route-exit-only').checked) el('#route-exit-only').click();
    shopObjective().querySelector('[data-quest-location]').click();
    el('#quest-focus-route').click()`);
  await ready('shopStops().length===4 && !el("#route-exit-only").checked');
  assert.deepEqual(await ev('shopStops().map(p=>p.objectiveId).sort()'),
    await ev("shops.objectives.filter(o=>o.type==='visit').map(o=>o.id).sort()"));
  assert.ok(await ev('!__quest.checked.has(shops.id) && matchRoute(false)'));
  await ev("shopObjective().querySelector('.quest-obj-complete').click()");
  await ready('shopStops().length===3 && shopStops().every(p=>p.objectiveId!==shops.objectives[1].id)');
  await ev("el('#quest-focus-clear').click()");
  await ready('shopStops().length===0 && matchRoute(false)');
  console.log('PASS 临时定位四家商店，完成一处保留三处，清除定位仍保留已接任务');
}

async function checkToolbar(ws, ev) {
  const original = await ev('({width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio,mobile:false})');
  await ev("el('#toolbar-more').click()");
  assert.ok(await ev("el('#btn-sungym').checkVisibility() && el('#btn-sungym').title.includes('离线')"));
  try {
    // 600 × 373 对应最小主窗口开启 150% 缩放，菜单必须能滚到最后一项。
    for (const [width,height,rows] of [[1920,1032,1],[1280,720,1],[900,560,2],[600,373,2]]) {
      // 新版 Chromium 会在调试连接断开时恢复视口，在同一连接内完成测量。
      const [,result]=await cdp(ws,[
        ['Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false}],
        ['Runtime.evaluate',{returnByValue:true,expression:`(() => {
        const popup=el('#toolbar-menu'), menu=popup.getBoundingClientRect();
        const trigger=el('#toolbar-more').getBoundingClientRect();
        const buttons=all('.topbar :is(button,select)').filter(b=>b.checkVisibility()&&!popup.contains(b));
        const pos=buttons.map(b=>b.getBoundingClientRect());
        return { width:innerWidth, rows:new Set(pos.map(r=>Math.round(r.y+r.height/2))).size,
          menu:menu.top>=trigger.bottom && menu.right<=innerWidth && menu.left>=0 && menu.bottom<=innerHeight &&
            (popup.scrollHeight<=popup.clientHeight || getComputedStyle(popup).overflowY==='auto'),
          clipped:buttons.filter((b,i)=>pos[i].left<0||pos[i].right>innerWidth||
            !b.contains(document.elementFromPoint(pos[i].x+pos[i].width/2,pos[i].y+pos[i].height/2))).map(b=>b.id) };
      })()`}],
        ['Emulation.clearDeviceMetricsOverride',{}],
      ]);
      assert.deepEqual(result,{width,rows,menu:true,clipped:[]});
    }
  } finally {
    // 兼容断开连接后仍保留视口覆盖的旧版。
    await cdp(ws,[['Emulation.setDeviceMetricsOverride',original],['Emulation.clearDeviceMetricsOverride',{}]]);
    await ev("el('#toolbar-menu').hidePopover()");
    // Chromium 可能在 CDP 返回之后才提交恢复的窗口尺寸。
    const expected = [original.width,original.height,original.deviceScaleFactor];
    const size = () => ev('[innerWidth,innerHeight,devicePixelRatio]');
    await waitFor(async () => (await size()).every((n,i)=>n===expected[i]),4000,75);
    assert.deepEqual(await size(),expected);
  }
  await ev("el('#toolbar-more').click();el('#ruler-mode').click()");
  assert.ok(await ev("el('#ruler-mode').checkVisibility()"),'选择测距起点时菜单保持展开');
  await ev("el('#btn-measure').click()");
  assert.ok(await ev("v.measureMode && !el('#toolbar-menu:popover-open')"),'进入测距后自动收起');
  await ev("el('#toolbar-more').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true,bubbles:true}))");
  assert.ok(await ev("v.measureMode && !el('#toolbar-menu:popover-open') && document.activeElement===el('#toolbar-more')"),'Esc 只关闭菜单并恢复焦点');
  await ev("el('#toolbar-more').click();el('#btn-measure').click();el('#toolbar-more').click();el('#btn-draw').click()");
  assert.ok(await ev("!v.measureMode && !el('#toolbar-menu:popover-open') && el('#anno-collapse').checkVisibility()"),'画板可从菜单展开');
  await ev("el('#anno-collapse').click()");
  assert.ok(await ev("el('#anno-bar').hidden && el('#btn-draw').getAttribute('aria-expanded')==='false'"),'标注行可直接收起');
  console.log('PASS 联机顶栏分组、紧凑窗口菜单、测距、Esc 和画板收起');
}

async function run() {
  // 「急诊室的故事」在三处物品坐标之外还补入了五处地标。按同一任务的快照逐点验，不能依赖表顺序。
  const taskId = '64f3176921045e77405d63b5';
  const expected = require('../data/atlas-deltas.json').records
    .filter(r=>r.taskId===taskId && r.kind==='spot' && r.confidence==='high')
    .map(({objectiveId,markerId,original,delta,precision,approach})=>({objectiveId,markerId,original,delta,precision,approach}));
  assert.ok(expected.filter(p=>p.precision==='item').length>=3, '物品校正点缺失');
  assert.ok(expected.filter(p=>p.precision==='landmark').length>=5, '地标校正点缺失');
  assert.equal(new Set(expected.map(p=>p.markerId)).size,expected.length,'校正标记重复');
  assert.equal(new Set(expected.map(p=>p.objectiveId)).size,1,'任务校正覆盖了多个目标，请分别核对');
  // 导航停在救护车旁的可达点，车内的校正标记不能代替落脚点。
  for (const {original,delta,approach} of expected) {
    assert.ok(Math.hypot(...['x','y','z'].map(k=>approach[k]-original[k]-delta['d'+k]))<6,'导航落脚点偏离校正标记');
  }
  const server = createRoomServer({host:'127.0.0.1',port:0,logLevel:'error',persist:false});
  const port = await new Promise(resolve => server.start(resolve));
  const peer = new RoomClient();
  const room = { enabled:true, nick:'玩家甲', url:'127.0.0.1', port, roomId:'controls' };
  const profile = makeProfile('map-controls-', {
    gameMode:'pve', room, goonAlert:false, gameInputSetupDone:true, gameImeGuard:false,
    autoUpdateCheck:false, autoShowMap:false, carryReminder:false, minimizeToTray:false,
    quests:{carryOpen:true,checkedOnly:true,byMode:{pve:{checked:[taskId,'6391372c8ba6894d155e77d7']}}},
  });
  let app,ev;
  const ready = async expr => assert.ok(await waitFor(() => ev(expr),12000,150),expr);
  try {
    const result = await launchReady({port:await nextFreePort(9522),userData:profile.userData,
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      logFile:profile.path('electron.log'),match:t=>t.url==='app://renderer/map.html'});
    app=result.app;
    ev=expr=>evaluate(result.target.webSocketDebuggerUrl,expr);
    await ready('window.__quest?.dump && window.__view && !!window.__settings');
    await ev(`window.el=s=>document.querySelector(s);window.all=s=>[...document.querySelectorAll(s)];
      window.v=__view;window.expected=${JSON.stringify(expected)};
      window.spots=__quest.tasksById.get('${taskId}').objectives.find(o=>o.id===expected[0].objectiveId).spots;
      window.scan=scope=>{
        const nodes=all(scope+' *').filter(n=>n.checkVisibility() && [...n.childNodes].some(t=>t.nodeType===3 && t.textContent.trim()));
        const tag=n=>n.id || n.className?.baseVal || n.className || n.tagName;
        const tiny=nodes.filter(n=>parseFloat(getComputedStyle(n).fontSize)<12);
        const unknown=nodes.filter(n=>n.matches('button, [role=button]')&&!n.title&&n.textContent.trim().length<=3);
        return {count:nodes.length,small:[...new Set(tiny.map(tag))].slice(0,30),unexplained:[...new Set(unknown.map(n=>n.textContent.trim()))].slice(0,22)};
      };api.gotoMap({id:spots[0].map})`);
    await ready("v.detail?.id===spots[0].map && !!el('#qcarry-body .qcarry-chip')");
    await ev("if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click()");
    await ready("api.getState().then(s=>s.room?.status==='online')");
    await checkToolbar(result.target.webSocketDebuggerUrl,ev);
    console.log('主界面',await ev('scan(".topbar")'),'任务栏',await ev('scan("#quest-panel")'));
    await ev(`window.tile=()=>el('#qcarry-body .qcarry-chip');
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
      tile().click()`);
    await ready("window.copied===tile().querySelector('img').alt && el('#story-toast').textContent.includes(copied)");
    await ev("tile().dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");
    await ready("!!el('.carry-pop.interactive') && /跳蚤|不可交易/.test(el('.carry-pop').textContent)");
    console.log('气泡',await ev('scan(".carry-pop")'));
    assert.ok(await ev("el('.carry-pop').textContent.includes('资料库') && !el('.carry-more,#qcarry-details-open')"));
    await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    assert.ok(await ev(`!tile().dispatchEvent(new MouseEvent('mousedown',{button:1,cancelable:true,bubbles:true}))`));
    await ev(`window.pack=()=>tile().dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));pack()`);
    await ready('__quest.carried.size===1');
    await ev('pack()');
    await ready('!__quest.carried.size');
    console.log('PASS 图标复制、Toast、中键勾选撤销和右键操作');
    await ev(`window.plans=[];window.setRoute=v.setRoute.bind(v);
      v.setRoute=(plan,opts)=>{plans.push(plan);return setRoute(plan,opts)};
      v.player={...spots[0]};el('#btn-route').click();
      window.calibrated=()=>spots.filter(p=>p.atlasDelta);
      window.matchRoute=enabled=>calibrated().length===expected.length && expected.every(({markerId,original,delta,approach})=>{
        const p=calibrated().find(s=>s.markerId===markerId);
        return p?.deltaKey && plans.at(-1)?.points.some(q=>q.spawnKey===p.deltaKey &&
          ['x','y','z'].every(k=>p[k]===original[k] && p.atlasDelta.delta['d'+k]===delta['d'+k] &&
            (!enabled || q.original?.[k]===original[k]) && Math.abs(q[k]-(enabled?approach[k]:original[k]))<1e-6));
      })`);
    await ready('matchRoute(false)');
    await ev("el('#btn-settings').click();el('[data-settings-page=map]').click()");
    await ready("el('#settings-dialog').open");
    await ev(`window.box=el('#toolbar-options input[value="btn-measure"]');
      box.closest('details').open=true;box.click();el('#set-route-delta').click()`);
    await ready('matchRoute(true) && el("#btn-measure").hasAttribute("data-toolbar-hidden") && el("#ruler-mode").hasAttribute("data-toolbar-hidden")');
    await ready("api.getConfig().then(c=>c.hiddenToolbarButtons.includes('btn-measure')&&c.routeUseDelta)");
    console.log('设置页',await ev('scan("#settings-dialog")'));
    await ev(`el('#toolbar-reset').click();el('#set-route-delta').click()`);
    await ready('matchRoute(false)&&!el("#btn-measure").hasAttribute("data-toolbar-hidden")&&el("#btn-settings").checkVisibility()');
    await ready('api.getConfig().then(c=>c.hiddenToolbarButtons.length===0 && !c.routeUseDelta)');
    console.log('PASS',expected.length,'处任务点可选反哺、还原和工具栏即时隐藏恢复');
    peer.applyConfig({...room, nick:'玩家乙',peerId:'peerB'});
    await ev("el('[data-settings-page=room]').click()");
    await ready("all('#room-roster > div').length===2 && !!el('#room-roster button')");
    assert.ok(await ev("el('#room-roster b').parentElement.textContent.includes('（我）')"));
    await ev("el('#room-roster button').click()");
    // 移交后原队长作为普通成员仍能申请，顶栏和名册应指向同一个新队长。
    await ready(`el('#room-roster b').parentElement.textContent.includes('玩家乙') &&
      el('#route-leader').selectedOptions[0]?.textContent.includes('玩家乙') &&
      all('#room-roster button').length===1 && el('#room-roster button').textContent==='申请队长'`);
    assert.ok(await waitFor(()=>peer.state.leaderId==='peerB'&&peer.state.hostId==='peerB'&&!!peer.state.calloutScope));
    peer.disconnect();
    await ready("all('#room-roster > div').length===1 && el('#room-roster b').parentElement.textContent.includes('（我）')");
    console.log('PASS 真实房间玩家列表、统一移交与退房递补');
    await checkFocusedRoute(ev, ready);
  } catch (error) {
    if(ev) console.error(await ev(`JSON.stringify({room:el('#room-roster')?.innerText,small:window.copied,
      status:el('#route-status')?.textContent,points:window.plans?.at(-1)?.points?.length,
      delta:window.calibrated?.().length,carried:__quest.carried.size,count:all('.qcarry-chip').length})`).catch(()=>null));
    throw error;
  } finally {
    peer.destroy();
    if(app?.alive){app.kill();await sleep(900);}
    await new Promise(resolve => server.close(resolve));
    profile.cleanup();
    assert.ok(!fs.existsSync(profile.userData));
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
