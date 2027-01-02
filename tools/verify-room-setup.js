'use strict';
// 两个隔离用户目录，不读取或覆盖用户剪贴板。服务端端口由操作系统分配。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {launchReady}=require('./lib/spawn-electron');
const {makeProfile}=require('./lib/suite');
const {cdp,evaluate,waitFor,sleep}=require('./lib/cdp');
const {randomUUID}=require('node:crypto');
const port=Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]||9462);
const apps=[],profiles=[];
const routes = process.argv.includes('--loopback') && process.argv.includes('--routes');
const signed = process.argv.includes('--loopback') && process.argv.includes('--signed');
const identity = require('./lib/quest-test-identity');
const keys = signed && require('node:crypto').generateKeyPairSync('ed25519');
const publicKey = signed && keys.publicKey.export({type:'spki',format:'der'}).toString('base64');
async function freePort() {
  const server=require('node:net').createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const n=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return n;
}
async function open(i) {
  const checked=process.argv.includes('--loopback') ? require('../data/quests-dump.json').tasks
    .filter(t=>routes ? ['邪教','同事','礼节性拜访'].includes(t.name) : t.name==='损失惨重').map(t=>t.id) : [];
  const profile=makeProfile('room-setup-',{gameInputSetupDone:true,serverAutoStart:false,autoUpdateCheck:false,
    ...(i && {room:{}}),experimentalScreenshot:false,
    ...(signed && !i && {room:{enabled:false,peerId:identity.id}}),
    ...(checked.length && {gameMode:'pve',carryPosition:'top',quests:{carryOpen:true,byMode:{pve:{checked}}}}),
    gameImeGuard:false,goonAlert:false,autoShowMap:false,carryReminder:false});
  profiles.push(profile);
  if (signed) {
    fs.writeFileSync(profile.path('test-key.pub'),publicKey);
    if (!i) fs.writeFileSync(profile.path('leader-identity.pem'), keys.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});
  }
  if (routes || (i && !process.argv.includes('--loopback'))) {
    // 必须有进场记录。回放两分钟前的合成日志，避免触发开局按键。
    const session='2027.01.02_9-00-14_1.1.5.1.47473';
    const dir=path.join(profile.logs,'log_'+session);
    fs.mkdirSync(dir);
    const stamp=new Date(Date.now()-new Date().getTimezoneOffset()*60000-120000).toISOString().slice(0,23).replace('T',' ');
    fs.writeFileSync(path.join(dir,session+' application_000.log'),[
      routes ? 'scene preset path:maps/shoreline_preset.bundle rcid:shoreline.scenespreset.asset' : 'scene preset path:maps/woods_preset.bundle rcid:woods.scenespreset.asset',
      `TRACE-NetworkGameCreate profileStatus: 'Location: ${routes ? 'Shoreline' : 'Woods'}, Sid: server-raid-test, Side: Usec'`,
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94',
      'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg=>stamp+'|1.1.5.1.47473|Info|application|'+msg+'\n').join(''));
  }
  const {app,target}=await launchReady({port:i?await freePort():port,userData:profile.userData,logFile:profile.path('electron.log'),
    ...(signed && {appPath:require.resolve('./lib/quest-test-identity')}),
    args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    match:t=>t.url==='app://renderer/map.html'});
  apps.push(app);
  const ev=expression=>evaluate(target.webSocketDebuggerUrl,expression);
  const ready=async(expression,label)=>assert.ok(await waitFor(()=>ev(expression),16000),label);
  await ready('window.__quest?.dump && !!window.__view','地图启动失败');
  await ev(`window.el=id=>document.getElementById(id); el('btn-settings').click();
    document.querySelector('[data-settings-page=room]').click();
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.invite=text}}})`);
  return {ev,ready,url:target.webSocketDebuggerUrl,shots:profile.shots};
}

async function verifyLocation(a,b) {
  for (const page of [a,b]) {
    await page.ev("api.selectMap({key:'woods'})");
    await page.ready("__view.detail?.key==='woods' && !!document.querySelector('#legend-body input[data-group=player]')",'森林图例未加载');
  }
  await b.ev(`window.countFor=id=>Number(document.querySelector('#legend-body input[data-group='+id+']')?.closest('.legend-item')?.querySelector('.legend-count')?.textContent)`);
  // 只需要模拟游戏写入有坐标的文件名，不采集桌面画面。
  const locate=async(x,n)=>{
    fs.writeFileSync(path.join(b.shots,`2027-01-02[14-13]_${x}, 36.50, -290.30_0.01518, 0.90924, -0.03197, 0.41476 (0).png`),'fixture');
    await b.ready(`__view.player?.x===${x} && countFor('player')===1 && countFor('trail')===${n} && !!document.querySelector('.player-layer > *')`,'玩家箭头或轨迹图例没有随截图更新');
  };
  const peerAt=x=>a.ready(`api.roomStatus().then(r=>r.peers[0]?.pos?.x===${x} && !!document.querySelector('.peer-mark'))`,'另一端未收到位置或未绘制队友箭头');
  await locate(-155.8,1);
  await peerAt(-155.8);
  await locate(-130.4,2);
  await peerAt(-130.4);
  await b.ev("el('set-room-pos').click()");
  await a.ready("api.roomStatus().then(r=>r.peers[0]?.sharing?.position===false && !r.peers[0].pos)",'关闭位置共享未清除队友端位置');
  await locate(-111.7,3);
  assert.ok(await a.ev("api.roomStatus().then(r=>!r.peers[0]?.pos)"));
  await b.ev("el('set-room-pos').click()");
  await peerAt(-111.7);
  console.log('PASS 两端森林定位、图例计数、关闭共享只更新本机、恢复后补发当前位置');
}

async function verifyLeadership(a,b) {
  for (const page of [a,b]) await page.ev(`
    window.action=label=>[...el('room-roster').querySelectorAll('button')].find(x=>x.textContent===label);
    window.menu=op=>[...el('route-leader').options].find(x=>x.value.split(':')[0]===op);
    window.choose=op=>{const s=el('route-leader');s.value=menu(op).value;s.dispatchEvent(new Event('change',{bubbles:true}))};
    window.settings=()=>{el('btn-settings').click();document.querySelector('[data-settings-page=room]').click()};
  `);
  await a.ready("!!action('移交队长') && !action('申请队长')",'队长应仅能移交');
  await b.ready("!!action('申请队长') && !action('移交队长')",'成员未显示申请按钮');
  await b.ev("action('申请队长').click()");
  await a.ready("!!action('同意移交') && !!action('拒绝') && !!menu('decline')",'队长未看到申请');
  await b.ready("!!action('撤回申请') && !!menu('cancel') && !menu('request')",'申请后没有切到撤回');
  await b.ev("el('settings-close').click();choose('cancel')");
  await a.ready("!!action('移交队长') && !action('拒绝') && !menu('decline')",'撤回后仍有待批申请');
  await b.ready("!!menu('request') && !menu('cancel')",'撤回后没有恢复申请入口');
  await b.ev("choose('request')");
  await a.ready("!!menu('decline') && menu('transfer')?.textContent.includes('同意')",'顶栏缺少同意或拒绝');
  await a.ev("el('settings-close').click();choose('decline')");
  await a.ready("!menu('decline') && !menu('transfer')?.textContent.includes('同意')",'拒绝未撤销待批');
  await b.ready("!!menu('request') && !menu('cancel')",'成员未收到拒绝');
  await b.ev("choose('request')");
  await a.ev("settings()");
  await a.ready("!!action('同意移交') && !!action('拒绝')",'再次申请未到达名册');
  await a.ev("action('同意移交').click()");
  await b.ready("api.roomStatus().then(r=>r.leaderId===r.self.id && r.hostId===r.self.id && !r.leaderRequests.length)",'批准没有移交路线与报点');
  await b.ev("settings()");
  await b.ready("!!action('移交队长') && !action('拒绝') && !menu('request')",'新队长仍显示成员操作或旧申请');
  await a.ready("!!action('申请队长') && !action('拒绝') && !!menu('request')",'原队长未恢复成员操作');
  await b.ev("action('移交队长').click()");
  await a.ready("api.roomStatus().then(r=>r.leaderId===r.self.id && r.hostId===r.self.id && !r.leaderRequests.length)",'直接移交失败');
  await b.ready("!!action('申请队长')",'直接移交后角色未更新');
  console.log('PASS 双端名册与顶栏交叉申请、撤回、拒绝、同意移交、直接移交及申请清空');
}

// 同一台客户端先连新服，再连只支持统一队长的旧服，防止上个房间的能力残留。
async function verifyLegacyRoom(page) {
  const {WebSocketServer}=require('ws');
  const legacy=new WebSocketServer({host:'127.0.0.1',port:0,path:'/ws'});
  const actions=[];
  legacy.on('connection',ws=>ws.on('message',raw=>{
    const m=JSON.parse(raw);
    if (m.t==='route') actions.push(m.op);
    if (m.t==='ping') ws.send(JSON.stringify({t:'pong'}));
    if (m.t==='hello') ws.send(JSON.stringify({
      t:'welcome',proto:m.v,ver:'2.8.0',caps:['room-leader','route-leader','callouts'],
      self:{id:m.pid,nick:m.nick},peers:[{id:'oldlead',nick:'旧队长',routeCap:true}],
      hostId:'oldlead',leaderId:'oldlead',leaderRequests:[m.pid],annos:{},quests:{},callouts:[]
    }));
  }));
  try {
    await new Promise((resolve,reject)=>{legacy.once('listening',resolve);legacy.once('error',reject)});
    await page.ev(`el('set-room-port').value='${legacy.address().port}';el('room-connect').click()`);
    await page.ready("api.roomStatus().then(r=>r.status==='online' && r.leaderId==='oldlead' && !r.leaderRequests.length && el('room-roster').textContent.includes('旧队长') && !!menu('follow'))",'旧服未保留队长跟随');
    assert.ok(await page.ev("!action('申请队长') && !action('撤回申请') && !action('同意移交') && !action('拒绝') && !menu('request') && !menu('cancel') && !menu('decline')"),'旧服显示不支持的队长申请');
    assert.equal(await page.ev("api.roomRoute('request')"),false);
    await page.ev("el('room-disconnect').click()");
    assert.ok(await waitFor(()=>!legacy.clients.size),'客户端未离开旧服');
    assert.deepEqual(actions,[]);
    console.log('PASS 由新服切换至旧服，跟随可用，名册和顶栏隐藏申请入口且不发送申请');
  } finally {
    for (const socket of legacy.clients) socket.terminate();
    await new Promise(resolve=>legacy.close(resolve));
  }
}

async function verifyMemberMark(a,b) {
  const map=require('../data/maps-dump.json').maps.find(m=>m.detail.key==='interchange').detail.id;
  for (const p of [a,b]) {
    await p.ev(`el('settings-close').click();
      window.myMark=()=>document.querySelector('.carry-team button[data-settings-target="set-member-mark"]');
      window.marked=mark=>[...document.querySelectorAll('.carry-needed .carry-mark')].some(n=>n.textContent===mark);
      api.gotoMap({id:'${map}'})`);
    await p.ready("!!myMark()?.getClientRects().length && document.querySelectorAll('.carry-needed .carry-mark').length===2",'清单未同步两人的钥匙需求');
    assert.equal(await p.ev("document.querySelectorAll('.carry-team button').length"),1);
  }
  async function edit(selector, root='myMark()') {
    const point=await a.ev(`(()=>{const b=${root}.querySelector('${selector}').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
    await cdp(a.url,['mousePressed','mouseReleased'].map(type=>['Input.dispatchMouseEvent',{...point,type,button:'left',clickCount:1}]));
    await a.ready("el('settings-dialog').open && document.activeElement===el('set-member-mark') && el('set-member-mark').getClientRects().length>0",'未聚焦我的队号');
    assert.ok(await a.ev("myMark().closest('details').open"),'点击队号折叠了共享钥匙');
  }
  const type=text=>cdp(a.url,[['Input.insertText',{text}]]);
  async function synced(mark) {
    await a.ready(`myMark().querySelector('.carry-mark').textContent==='${mark}' && document.querySelector('.qcarry-self button .carry-mark')?.textContent==='${mark}' && marked('${mark}')`,'本机队号未即时更新');
    await b.ready(`api.roomStatus().then(r=>r.peers[0]?.memberMark==='${mark}' && marked('${mark}'))`,'队友未收到新队号');
  }
  await edit('.carry-mark');
  await type('q');
  await synced('Q');
  await a.ev("el('settings-close').click()");
  await edit('.carry-mark', "document.querySelector('.qcarry-self button')");
  assert.ok(await a.ev("el('set-member-mark').selectionStart===0 && el('set-member-mark').selectionEnd===1"),'已有队号未选中');
  await type('!');
  assert.ok(await a.ev("api.getConfig().then(c=>c.memberMark==='Q' && el('set-member-mark').getAttribute('aria-invalid')==='true')"),'无效编号覆盖已有队号');
  await type('７');
  await synced('7');
  await a.ev("el('settings-search').focus()");
  await type('编号');
  await a.ready("el('settings-hits').querySelector('[aria-selected=true]')?.textContent.includes('我的队号')",'搜索编号未命中我的队号');
  await a.ev("el('settings-hits').querySelector('[aria-selected=true]').click()");
  await type('@');
  await synced('向');
  await cdp(a.url,['keyDown','keyUp'].map(type=>['Input.dispatchKeyEvent',{type,key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8}]));
  await b.ready("api.roomStatus().then(r=>!r.peers[0]?.memberMark && marked('1') && marked('2'))",'清空后没有恢复自动编号');
  await b.ev('settings()');
  console.log('PASS 点击本人圆标或姓名聚焦队号，搜索编号、输入校验、首字与自动编号双端同步，分组保持展开');
}

// 只验本机房间时完全走回环，服务端和两个配置目录都不依赖本机已有服务或局域网地址。
async function verifyQuestEdits(a,b) {
  const entry = "el('quest-leader-edit')", dialog = "el('leader-quests')";
  await a.ready("!el('quest-leader-edit').hidden && !el('qcarry-leader-edit').hidden",'两个管理入口未同步');
  assert.ok(await b.ev("el('quest-leader-edit').hidden && el('set-room-leader-edits').checked"),'队员权限或默认授权错误');
  await a.ev("el('settings-close').click();el('quest-leader-edit').click()");
  await a.ready(dialog + ".open && !!document.querySelector('#leader-quests summary input[data-action=skip]')",'任务栏无法管理队友');
  if (signed) {
    await a.ready("!!document.querySelector('#leader-quests input[data-action=complete]')",'未识别临时身份');
    await a.ev("document.querySelector('#leader-quests details').open=true;document.querySelector('#leader-quests input[data-action=complete]').click()");
    await b.ready("__quest.completedObjectives.size===1 && __quest.checked.size===1",'完成子目标没有写入队员');
    await a.ready("!!document.querySelector('#leader-quests input[data-action=reopen]')",'队长未收到子目标完成');
    assert.ok(await a.ev("__quest.completedObjectives.size===0"),'签名操作影响队长自己');
    await a.ev("document.querySelector('#leader-quests input[data-action=reopen]').click()");
    await b.ready("__quest.completedObjectives.size===0",'撤销子目标没有写入队员');
    await a.ready("!document.querySelector('#leader-quests input[data-action=reopen]')",'队长未收到子目标撤销');
    console.log('PASS 临时身份完成子目标并撤销，队长自身和整条任务不变');
  } else assert.ok(await a.ev("!document.querySelector('#leader-quests input[data-action=complete]')"),'普通队长出现子目标完成权限');
  await a.ev("document.querySelector('#leader-quests summary input').click()");
  await b.ready("__quest.hiddenObjectives.size===2 && __quest.completedObjectives.size===0",'整条跳过没有到达队员');
  assert.ok(await a.ev("__quest.hiddenObjectives.size===0"),'操作影响了队长自己的进度');
  await a.ready("!!document.querySelector('#leader-quests summary input[data-action=resume]')",'跳过的共享任务无法恢复');
  await a.ev("el('leader-quests').close();el('qcarry-leader-edit').click()");
  await a.ready(dialog+".open && !!document.querySelector('#leader-quests summary input[data-action=resume]')",'本图要带入口无法恢复');
  await a.ev("document.querySelector('#leader-quests summary input').click()");
  await b.ready("__quest.hiddenObjectives.size===0",'恢复参与未同步');
  await a.ready("!!document.querySelector('#leader-quests summary input[data-action=skip]')",'队长未收到恢复状态');
  await a.ev("document.querySelector('#leader-quests details').open=true;document.querySelector('#leader-quests .leader-objective input').click()");
  await b.ready("__quest.hiddenObjectives.size===1",'单个目标跳过范围不正确');
  await a.ready("!!document.querySelector('#leader-quests summary input:indeterminate')",'部分参与状态错误');
  await a.ev("document.querySelector('#leader-quests summary input').click()");
  await b.ready("__quest.hiddenObjectives.size===0",'恢复部分参与未同步');
  await a.ready("!!document.querySelector('#leader-quests summary input[data-action=skip]:checked')",'未全部恢复');
  await a.ev("document.querySelector('#leader-quests summary button').click()");
  await b.ready("__quest.pausedObjectives.size===2 && __quest.hiddenObjectives.size===0",'多局暂停未同步');
  await a.ready("document.querySelector('#leader-quests summary button')?.textContent==='恢复参与'",'未显示跨局恢复入口');
  await a.ev("document.querySelector('#leader-quests summary button').click()");
  await b.ready("__quest.pausedObjectives.size===0 && __quest.hiddenObjectives.size===0",'多局恢复未同步');
  await a.ready("!!document.querySelector('#leader-quests summary input[data-action=skip]:checked')",'暂停后未收到恢复状态');
  assert.ok(await a.ev("el('leader-quests').scrollWidth<=el('leader-quests').clientWidth && document.querySelector('#leader-quests .leader-controls').getBoundingClientRect().height>0"),'弹窗排版溢出或控件不可见');
  await b.ev("el('set-room-leader-edits').click()");
  await a.ready(entry+".hidden && !el('leader-quests').open && el('qcarry-leader-edit').hidden",'撤回授权后仍可编辑');
  assert.ok(await a.ev("api.roomStatus().then(r=>Object.values(r.quests).flat().length>0)"),'撤回代改错误关闭任务共享');
  await b.ev("el('set-room-leader-edits').click()");
  await a.ready("!el('qcarry-leader-edit').hidden",'再次同意未生效');
  await a.ev("settings()");
  console.log('PASS 队长从任务栏和本图要带调整队友参与，整项与逐项恢复、关闭授权及保留共享');
}

// node tools/verify-room-setup.js --loopback --routes
async function verifyPersonalRoutes(a,b) {
  for (const page of [a,b]) {
    await page.ev(`el('settings-close').click();
      window.shore=__quest.dump.tasks.find(t=>t.name==='邪教').objectives[0].maps[0];
      window.chooseRoute=(id,value)=>{const e=el(id);e.value=value;e.dispatchEvent(new Event('change'))};
      window.pickSecond=()=>chooseRoute('route-next',el('route-next').options[2].value);
      window.nextPoint=async()=>JSON.stringify((await api.getState()).localRoute?.points[1]);
      api.selectMap({id:shore})`);
    await page.ready("__view.detail?.id===shore && __quest.checked.size>=3",'顺路测试地图或任务没有载入');
    const x = page === a ? 5.1 : 55.1;
    fs.writeFileSync(path.join(page.shots,`2027-01-02[14-13]_${x}, 2.00, 43.00_0.01518, 0.90924, -0.03197, 0.41476 (0).png`),'fixture');
    await page.ready(`__view.player?.x===${x}`,'未收到本机模拟定位');
  }
  await a.ev("el('btn-route').click()");
  await a.ready("el('route-next').getBoundingClientRect().width>0 && el('route-next').options.length>2",'队长没有下一站选项');
  await b.ready("el('route-summary').classList.contains('following')",'队员没有跟随');
  const before=await b.ev('nextPoint()');
  await a.ev('pickSecond()');
  await b.ready(`nextPoint().then(n=>n && n!==${JSON.stringify(before)})`,'队长调整后队员下一站没变');
  const team=await a.ev('nextPoint()');
  assert.equal(await b.ev('nextPoint()'),team);
  await b.ev("el('route-clear').click()");
  await b.ready("!el('route-summary').classList.contains('following') && el('route-next').getClientRects().length && el('route-next').options.length>2",'队员未能独立规划');
  const layer="document.querySelector('.peer-personal-route')";
  await a.ready(layer+"?.querySelector('polyline')?.points?.length>2",'队长没有看到队员路线');
  const old=await b.ev('nextPoint()');
  await b.ev('pickSecond()');
  await b.ready(`nextPoint().then(n=>n && n!==${JSON.stringify(old)})`,'个人下一站未更新');
  const own=await b.ev('nextPoint()');
  await a.ready(`api.roomStatus().then(r=>JSON.stringify(r.peers[0].personalRoute?.points[1])===${JSON.stringify(own)})`,'队长未收到队员新的下一站');
  assert.equal(await a.ev('nextPoint()'),team,'个人顺路覆盖了全队路线');
  await b.ev("chooseRoute('route-leader','follow:on')");
  await b.ready("el('route-summary').classList.contains('following')",'恢复跟随失败');
  await a.ready('!'+layer,'队长地图上仍有队员的旧路线');
  assert.equal(await b.ev('nextPoint()'),team);
  console.log('PASS 队长指定下一站、队员独立规划、队长查看路线、个人改道、恢复跟随、清除旧路线');
}

async function loopback(a,b) {
  if (signed) Object.assign(require('../server/protocol'),identity.testIdentity(publicKey));
  const service=require('../server/server').createRoomServer({host:'127.0.0.1',port:0,persist:false,logLevel:'error',roomSquadsJson:''});
  const address=await new Promise(resolve=>service.start(resolve));
  const id=randomUUID();
  try {
    for (const [page,nick] of [[a,'向导'],[b,'新手']]) {
      await page.ev(`el('set-room-url').value='127.0.0.1';el('set-room-port').value='${address}';
        el('set-room-id').value='${id}';el('set-room-pass').value='local-only';el('set-room-nick').value='${nick}';
        el('room-connect').click()`);
      await page.ready("api.roomStatus().then(r=>r.status==='online' && r.caps.includes('leader-request'))",'本机服务握手失败');
    }
    assert.ok(await b.ev("el('room-copy').disabled"),'独立回环服务不能把本机回环地址发给队友');
    if (routes) return await verifyPersonalRoutes(a,b);
    await verifyLeadership(a,b);
    await verifyQuestEdits(a,b);
    await verifyMemberMark(a,b);
    await b.ev("action('申请队长').click()");
    await a.ready("!!action('拒绝')",'断线验收前申请未显示');
    await b.ready("!!action('撤回申请')",'断线验收前申请人未收到确认');
    const pid=await b.ev("api.roomStatus().then(r=>r.self.id)");
    const socket=[...service.wss.clients].find(ws=>ws.peer?.id===pid);
    assert.ok(socket,'未找到本机申请人的连接');
    socket.terminate();
    await b.ready("api.roomStatus().then(r=>r.status==='online' && !r.leaderRequests.length && !!action('申请队长') && !!menu('request') && !action('撤回申请'))",'意外断线自动重连后仍显示旧申请');
    await a.ready("api.roomStatus().then(r=>r.peers.length===1 && !r.leaderRequests.length && !!action('移交队长') && !menu('decline'))",'重连后队长侧成员或申请异常');
    console.log('PASS 申请中意外断线，自动重连后双方恢复名册并清除旧申请');
    await b.ev("action('申请队长').click()");
    await a.ready("!!action('拒绝')",'重连后再次申请未显示');
    await b.ev("el('room-disconnect').click()");
    await a.ready("api.roomStatus().then(r=>!r.peers.length && !r.leaderRequests.length && !action('拒绝') && !menu('decline'))",'掉线成员的申请未清除');
    await b.ready("el('room-roster').hidden && el('route-leader').hidden",'离线仍显示名册或队长菜单');
    await b.ev("el('room-connect').click()");
    await b.ready("!!action('申请队长') && !action('撤回申请')",'重进后自动恢复了旧申请');
    await a.ready("!!action('移交队长')",'重进的成员未出现');
    await a.ev("el('room-disconnect').click()");
    await b.ready("api.roomStatus().then(r=>r.leaderId===r.self.id && r.hostId===r.self.id && !r.leaderRequests.length)",'队长离开后未递补');
    await b.ev("el('room-disconnect').click()");
    await b.ready("el('room-roster').hidden && el('route-leader').hidden",'离开新服后名册未清空');
    console.log('PASS 申请人离线、重进、队长离开后递补');
    await verifyLegacyRoom(b);
  } finally {
    await new Promise(resolve=>service.close(resolve));
  }
}
async function run(){
  try {
    const a=await open(0), b=await open(1);
    assert.ok(await b.ev(`['set-room-enabled','set-room-pos','set-room-anno','set-room-quests','set-room-hideout','set-host-callouts'].every(id=>el(id).checked)
      && !document.querySelector('.room-card [data-carry-pref=privateQuests]').checked`),'新配置默认共享项与用户选择不符');
    assert.ok(await a.ev("!el('set-room-enabled').checked"),'已保存的关闭设置不应被覆盖');
    assert.ok(await b.ev("api.roomStatus().then(s=>s.status==='off')"),'没有目标必须保持离线');
    if (process.argv.includes('--loopback')) return await loopback(a,b);
    await b.ready("document.querySelector('.room-sample img')?.naturalWidth>0",'房间预览地图载入');
    await b.ev("el('set-room-nick').value='新手';el('set-room-nick').dispatchEvent(new Event('input',{bubbles:true}))");
    await b.ready("el('room-sample-name').textContent==='新手'",'预览昵称随输入更新');
    assert.ok(await b.ev("!el('room-current').getClientRects().length && !!el('room-editor').getClientRects().length"));
    const address=await freePort();
    const id=randomUUID();
    await a.ev(`el('room-create-mode').click();el('set-server-port').value='${address}';
      el('set-room-id').value='${id}';el('set-room-pass').value='isolation-secret';el('set-room-nick').value='向导';
      el('room-create').click()`);
    await a.ready(`api.roomStatus().then(r=>r.status==='online' && r.leaderId===r.self.id)`,'未自动入房或未成为队长');
    await a.ready('el("set-room-adapter").options.length>0','网卡未加载');
    const adapter=await a.ev(`[...el('set-room-adapter').options].find(o=>o.value)?.value`);
    if(!adapter) throw Error('当前机器没有非回环 IPv4，不能验证邀请');
    await a.ev(`el('set-room-adapter').value=${JSON.stringify(adapter)};el('set-room-adapter').dispatchEvent(new Event('change'));el('room-copy').click()`);
    await a.ready('!!window.invite','复制邀请失败');
    const text=await a.ev('invite');
    assert.ok(text.includes(id) && !text.includes('secret') && !text.includes('127.0.0.1'));
    await b.ev(`el('set-room-invite').value=${JSON.stringify(text)};el('set-room-invite').dispatchEvent(new Event('input'));
      el('set-room-nick').value='新手';el('room-test').click()`);
    await b.ready(`el('room-hint').textContent.includes('连接正常') && !el('room-diagnostics')`,'协议探测未通过');
    assert.ok(await b.ev(`!el('set-room-pass').value && el('set-room-id').value==='${id}' && el('set-room-enabled').checked`));
    assert.ok(await b.ev("api.roomStatus().then(s=>s.status==='off')"),'预览邀请时不能自动加入');
    await b.ev(`el('set-room-pass').value='isolation-secret';el('room-connect').click()`);
    await a.ready(`api.roomStatus().then(r=>r.peers.length===1 && r.peers[0].sharing?.tasks)`,'队友共享状态缺失');
    await b.ready(`el('room-roster').textContent.includes('向导')`,'队长未显示');
    await b.ready(`el('room-copy').getClientRects().length && !el('room-copy').disabled &&
      el('room-invite-create').hidden && !el('room-invite-join').hidden`,'普通成员在加入页看不到复制邀请');
    await b.ev("el('room-copy').click()");
    await b.ready('!!window.invite','普通成员复制邀请失败');
    assert.equal(await b.ev('invite'),text,'成员转发应使用相同的服务器、端口和房间号，且不带口令');
    await verifyLocation(a,b);
    await b.ready("!el('room-team').hidden && el('room-team').querySelector('select').value===''",'新加入默认同队');
    await b.ev("el('room-team').querySelector('input').value='北队';el('room-team').querySelector('button').click()");
    await a.ready("el('room-roster').textContent.includes('北队') && document.querySelectorAll('#legend-body .team-layers').length===2",'名册与图例按分队更新');
    await a.ev("document.querySelector('.legend-my-team').click()");
    await a.ready("document.querySelectorAll('.legend-quest-player').length===1 && __view.hiddenMembers.size===1",'本队筛选隐藏其他队伍图层');
    await a.ev("document.querySelector('.legend-my-team').click()");
    await a.ready("document.querySelectorAll('.legend-quest-player').length===2 && __view.hiddenMembers.size===0",'恢复全房间图层');
    await b.ev("const teams=el('room-team').querySelector('select');teams.value='';teams.dispatchEvent(new Event('change'))");
    await a.ready("!el('room-roster').textContent.includes('北队') && document.querySelectorAll('#legend-body .team-layers').length===1",'退回默认队');
    console.log('PASS 分队、名册同步、本队筛选与恢复');
    await verifyLeadership(a,b);
    if(process.env.SUNMAP_VERIFY_SHOTS){
      const clip=await a.ev(`(() => {const {x,y,width,height}=el('settings-dialog').getBoundingClientRect();return {x,y,width,height,scale:1}})()`);
      const [shot]=await cdp(a.url,[['Page.captureScreenshot',{format:'png',clip}]],9000);
      fs.writeFileSync(path.join(process.env.SUNMAP_VERIFY_SHOTS,'room.png'),Buffer.from(shot,'base64'));
    }
    await b.ev("el('room-change').click();el('set-room-id').value='临时输入';el('room-change').click()");
    assert.ok(await b.ev("el('room-editor').hidden && !el('room-copy').disabled"),'取消换房后保留原连接和邀请');
    await b.ev("el('room-change').click()");
    await b.ev(`el('set-room-invite').value=${JSON.stringify(text+'-preview')};el('set-room-invite').dispatchEvent(new Event('input'));
      el('set-room-pass').value='draft-only';el('set-room-pass').dispatchEvent(new Event('change'))`);
    await sleep(400);
    assert.ok(await b.ev("el('room-copy').disabled"),'预览新邀请期间不应生成混合地址');
    assert.ok(await b.ev(`api.getConfig().then(cfg=>cfg.room.roomId==='${id}' && cfg.room.pass==='isolation-secret')`),
      '填写邀请时提前改写了原连接');
    await b.ev(`el('set-room-quests').click();el('set-room-pos').click()`);
    await a.ready(`api.roomStatus().then(s=>s.peers[0]?.sharing?.tasks===false && s.peers[0]?.sharing?.position===false)`,'关闭共享后状态未撤回');
    await a.ev("action('移交队长').click()");
    await b.ready(`api.roomStatus().then(s=>s.self.id===s.leaderId)`,'移交失败');
    await b.ev(`el('room-disconnect').click()`);
    await a.ready(`api.roomStatus().then(s=>s.peers.length===0 && s.self.id===s.leaderId)`,'离开后未递补');
    await a.ev(`el('room-disconnect').click();api.serverStop()`);
    console.log('PASS 创建自动加入、普通成员转发、邀请预览、服务检测、双客户端、关闭共享、队长移交和递补');
  } finally {
    for (const app of apps) app.kill();
    await sleep(1200);
    for (const p of profiles) p.cleanup();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
