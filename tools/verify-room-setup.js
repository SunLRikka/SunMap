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
async function freePort() {
  const server=require('node:net').createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const n=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return n;
}
async function open(i) {
  const profile=makeProfile('room-setup-',{gameInputSetupDone:true,serverAutoStart:false});
  profiles.push(profile);
  const {app,target}=await launchReady({port:i?await freePort():port,userData:profile.userData,logFile:profile.path('electron.log'),
    args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    match:t=>t.url==='app://renderer/map.html'});
  apps.push(app);
  const ev=expression=>evaluate(target.webSocketDebuggerUrl,expression);
  const ready=async(expression,label)=>assert.ok(await waitFor(()=>ev(expression),16000),label);
  await ready('window.__quest?.dump && !!window.__view','地图启动失败');
  await ev(`window.el=id=>document.getElementById(id); el('btn-settings').click();
    document.querySelector('[data-settings-page=room]').click();
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.invite=text}}})`);
  return {ev,ready,url:target.webSocketDebuggerUrl};
}
async function run(){
  try {
    const a=await open(0), b=await open(1), address=await freePort();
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
    await b.ready(`el('room-diagnostics').textContent.includes('兼容')`,'协议探测未通过');
    assert.ok(await b.ev(`!el('set-room-pass').value && el('set-room-id').value==='${id}' && !el('set-room-enabled').checked`));
    await b.ev(`el('set-room-pass').value='isolation-secret';el('room-connect').click()`);
    await a.ready(`api.roomStatus().then(r=>r.peers.length===1 && r.peers[0].sharing?.tasks)`,'队友共享状态缺失');
    await b.ready(`el('room-roster').textContent.includes('向导')`,'队长未显示');
    if(process.env.SUNMAP_VERIFY_SHOTS){
      const clip=await a.ev(`(() => {const {x,y,width,height}=el('settings-dialog').getBoundingClientRect();return {x,y,width,height,scale:1}})()`);
      const [shot]=await cdp(a.url,[['Page.captureScreenshot',{format:'png',clip}]],9000);
      fs.writeFileSync(path.join(process.env.SUNMAP_VERIFY_SHOTS,'room.png'),Buffer.from(shot,'base64'));
    }
    await b.ev(`el('set-room-invite').value=${JSON.stringify(text+'-preview')};el('set-room-invite').dispatchEvent(new Event('input'));
      el('set-room-pass').value='draft-only';el('set-room-pass').dispatchEvent(new Event('change'))`);
    await sleep(400);
    assert.ok(await b.ev(`api.getConfig().then(cfg=>cfg.room.roomId==='${id}' && cfg.room.pass==='isolation-secret')`),
      '填写邀请时提前改写了原连接');
    await b.ev(`el('set-room-quests').click();el('set-room-pos').click()`);
    await a.ready(`api.roomStatus().then(s=>s.peers[0]?.sharing?.tasks===false && s.peers[0]?.sharing?.position===false)`,'关闭共享后状态未撤回');
    await a.ev(`el('room-roster').querySelector('button').click()`);
    await b.ready(`api.roomStatus().then(s=>s.self.id===s.leaderId)`,'移交失败');
    await b.ev(`el('room-disconnect').click()`);
    await a.ready(`api.roomStatus().then(s=>s.peers.length===0 && s.self.id===s.leaderId)`,'离开后未递补');
    await a.ev(`el('room-disconnect').click();api.serverStop()`);
    console.log('PASS 创建自动加入、邀请预览、服务检测、双客户端、关闭共享、队长移交和递补');
  } finally {
    for (const app of apps) app.kill();
    await sleep(1200);
    for (const p of profiles) p.cleanup();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
