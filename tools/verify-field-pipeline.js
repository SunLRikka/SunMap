'use strict';

// 独立静默实例，所有输入均在 makeProfile 的临时目录内。定位只需要文件名与修改时间。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

const version = '1.4.0.12345';
const soldItem = '5c06779c86f77426e00dd782';
const selection = { type: 'groupMatchRaidSettings', raidSettings: { side: 'Pmc', location: 'Shoreline' } };
const maps = require('../data/maps-dump.json').maps;
const idOf = key => maps.find(m => m.detail.key === key).detail.id;
function stamp(at) {
  return new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 23).replace('T', ' ');
}

function fixtures(profile) {
  const start = Math.floor(Date.now() / 1000) * 1000 - 1200000;
  const session = stamp(start).slice(0, 19).replaceAll('-', '.').replace(' ', '_').replaceAll(':', '-') + '_' + version;
  const dir = path.join(profile.logs, 'log_' + session);
  fs.mkdirSync(dir);
  function log(channel, at, body) {
    fs.appendFileSync(path.join(dir, session + ' ' + channel + '_000.log'),
      [stamp(at), version, 'Info', channel, body].join('|') + '\n');
  }
  const push = (body, at = Date.now()) => log('push-notifications', at, JSON.stringify(body));
  log('application', start, 'Session mode: Pve');
  for (let game = 0; game < 2; game++) {
    const t = start + 10000 + game * 300000;
    log('application', t - 2000, 'scene preset path:maps/customs_preset.bundle rcid:bigmap');
    log('application', t - 1000, "TRACE-NetworkGameCreate profileStatus: 'Location: bigmap, Sid: pipeline" + game + ", Side: Usec'");
    log('application', t, 'GameStarted: 1');
    log('network-connection', t + 5000, 'Statistics rtt:44 lose:0 sent:230 received:220');
    log('network-connection', t + 7000, 'Timeout');
    for (let i = 0; i <= 18; i++) {
      const at = t + 1000 + i * 10000;
      const date = stamp(at);
      const file = path.join(profile.shots, date.slice(0, 10) + '[' + date.slice(11, 16).replace(':', '-') +
        ']_' + (i * 34 - 200) + ', 1.75, 49.47_0, 0, 0, 1_15.47 (' + i + ').png');
      fs.writeFileSync(file, '', { flag: 'wx' });
      fs.utimesSync(file, new Date(at), new Date(at));
    }
    log('application', t + 200000, 'GameEnded');
  }
  const soldAt = start + 600000;
  push({ type: 'new_message', message: { type: 4, _id: 'test-sale', dt: soldAt / 1000, maxStorageTime: 86400,
    systemData: { soldItem, itemCount: 3 },
    items: { data: [{ _tpl: '5449016a4bdc2d6f028b456f', upd: { StackObjectsCount: 23457 } }] } } }, soldAt);
  push(selection, Date.now() - 30000);
  return push;
}

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 9493);
  const checked = require('../data/quests-dump.json').tasks.filter(t => ['医疗隐私 - 1', '麻醉'].includes(t.name)).map(t => t.id);
  assert.equal(checked.length, 2, '海岸线携带清单的测试任务缺失');
  const profile = makeProfile('field-pipeline-', {
    gameInputSetupDone: true, gameMode: 'pve', lastMapId: idOf('customs'), autoUpdateCheck: false, autoShowMap: false,
    minimizeToTray: false, experimentalScreenshot: false, goonAlert: false, carryReminder: true, squadPreview: true,
    raidReview: true, raidNetwork: true, personalEta: true, fleaLedger: true,
    quests: { checkedOnly: true, byMode: { pve: { checked } } },
  });
  let app;
  try {
    const push = fixtures(profile);
    const env = { ...process.env, TAKOV_VERIFY_QUIET: '1', HTTP_PROXY: '', HTTPS_PROXY: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    const instance = await launchReady({ port, userData: profile.userData, env,
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html',
      args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
    app = instance.app;
    const main = expr => evaluate(instance.target.webSocketDebuggerUrl, expr);
    const ready = async (expr, msg) => assert.ok(await waitFor(() => main(expr), 18000), msg);
    await ready("window.__view?.detail?.key === 'customs' && window.__quest?.checked?.size === 2", '海关或已接任务未就绪');
    await main('window.api.openReview()');
    const review = await waitForTarget(port,t=>t.url==='app://renderer/review.html');
    const rev = expr=>evaluate(review.webSocketDebuggerUrl,expr);
    assert.ok(await waitFor(()=>rev('document.querySelector("#field-review")?.open'),12000));
    const notes = await rev("window.api.fieldNotes({mode:'pve',section:'raids',refresh:true})");
    assert.equal(await main("api.fieldNotes({mode:'pve',section:'raids'}).then(()=>true,()=>false)"),false);
    const req = {mode:'pve',raidId:notes.raids[0].id};
    assert.equal(await main('api.fieldOutcome('+JSON.stringify(req)+')'),null);
    for (const invalid of [{mode:'pvps'}, {raidId:'unknown'}, {index:-1}, {index:0,at:1}, {bytes:'bogus'}])
      assert.equal(await rev('api.fieldOutcome('+JSON.stringify({...req,...invalid})+')'),null);
    assert.equal(await rev('api.fieldOutcome({...'+JSON.stringify(req)+',bytes:new Uint8Array(32)})'),null);
    if (fs.existsSync(path.resolve(__dirname,'../ocr-helper/onnx/out/SunMapOcr.exe'))) {
      const read = await rev(`(async()=>{
        const canvas=document.createElement('canvas'); canvas.width=840;canvas.height=420;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='black';ctx.fillRect(0,0,840,420);ctx.fillStyle='white';ctx.font='bold 54px Arial';
        ctx.fillText('RAID ENDED',120,140);ctx.fillText('SURVIVED',120,260);
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
        return api.fieldOutcome({...${JSON.stringify(req)},bytes:new Uint8Array(await png.arrayBuffer())});
      })()`);
      assert.equal(read?.status,'survived','合成结算图未通过本地 OCR');
      console.log('通过：结算图读取权限、格式校验、独立回顾窗口本机 OCR');
    }
    await rev("document.querySelector('.fr-close').click()");
    assert.ok(notes.available && !notes.partial, '战局历史读取失败');
    assert.equal(notes.raids.length, 2);
    for (const raid of notes.raids) {
      assert.equal(raid.mapId, idOf('customs'));
      assert.equal(raid.shots.length, 19);
      assert.equal(raid.network?.rtt, 44);
      assert.equal(raid.network?.timeouts, 1);
    }
    assert.equal(notes.profile?.games, 2);
    assert.equal(notes.profile.samples, 6);
    assert.equal(notes.profile.speed, 3.4);
    console.log('通过：独立窗口读取两局回顾、网络统计和个人速度样本');

    const visible = "(() => { const box = document.querySelector('#squad-preview'); " +
      "return box && !box.hidden && box.getClientRects().length && getComputedStyle(box).visibility !== 'hidden'; })()";
    const unchanged = "window.__view.detail.id === " + JSON.stringify(idOf('customs'));
    // 先让主进程的 3 秒轮询完整扫过仍在有效期内的旧预告。
    await sleep(3600);
    assert.equal(await main("document.querySelector('#squad-preview')?.hidden"), true, '启动时回放了旧组队预告');
    await ready("api.getState().then(s=>s.travelProfile?.mode==='pve' && s.travelProfile.samples===6)", '主窗口未收到估时数据');
    await main("api.setConfig({personalEta:false})");
    await ready("api.getState().then(s=>!s.travelProfile)", '关闭估时未清除样本');
    await main("api.setConfig({personalEta:true})");
    await ready("api.getState().then(s=>s.travelProfile?.samples===6)", '开启估时未重新加载样本');
    push(selection);
    await ready(visible, '未显示组队预告');
    await ready("document.querySelector('#squad-preview ul li')?.textContent?.trim()", '未显示预选地图携带清单');
    await ready("Array.from(document.querySelectorAll('#squad-preview li')).every(li => " +
      "Array.from(li.querySelectorAll('.carry-art img')).some(img => img.complete && img.naturalWidth > 0 && !img.src.includes('placeholder')))",
      '组队预选清单未加载真实物品图');
    assert.equal(await main("document.querySelector('#squad-preview').dataset.mapId"), idOf('shoreline'));
    assert.match(await main("document.querySelector('#squad-preview strong').textContent"), /海岸线/);
    assert.ok(await main(unchanged), '组队预告误切换主图');
    async function selectMap(value) {
      await main(`document.querySelector('#map-select').click();
        Array.from(document.querySelectorAll('#map-choice-list [role=option]')).find(x=>x.dataset.value===${JSON.stringify(value)}).click()`);
    }
    await selectMap('auto');
    await ready("api.getState().then(s=>s.config.autoSquadMap && s.lastMapSource==='squad' && !s.raidActive && window.__view.detail.key==='shoreline')",'自动档未立即采用有效预选');
    await main("api.setConfig({squadPreview:false})");
    push({ ...selection, raidSettings:{side:'Pmc',location:'Woods'} });
    await ready("window.__view.detail.key==='woods' && document.querySelector('#st-map-auto').ariaPressed==='true' && document.querySelector('#map-select').selectedOptions[0].textContent.includes('森林')",'关闭携带清单影响了自动跟图');
    await selectMap(idOf('customs'));
    await ready(unchanged,'手动选择海关失败');
    assert.equal(await main("document.querySelector('#st-map-auto').ariaPressed"),'true');
    await main("document.querySelector('#st-map-auto').click()");
    await ready("document.querySelector('#st-map-auto').ariaPressed==='false'", '关闭自动切图失败');
    await main("api.setConfig({squadPreview:true})");
    push(selection);
    await ready(visible,'手动选图后清单失效');
    assert.ok(await main(unchanged),'预选覆盖了手动选图');
    push({ type: 'groupMatchAbort' });
    await ready('!(' + visible + ')', '组队取消后预告未消失');
    assert.ok(await main(unchanged), '取消预告误切换主图');
    console.log('通过：跳过旧组队预告，自动档跟随海岸线与森林，手动选图保留自动，关闭自动后只显示清单');

    await main("window.api.openLibrary({tab:'ledger',mode:'pve'})");
    const target = await waitForTarget(port, t => t.url.split(/[?#]/)[0] === 'app://renderer/library.html', 18000);
    assert.ok(target, '隔离资料库未就绪');
    const library = expr => evaluate(target.webSocketDebuggerUrl, expr);
    const sales = await library("window.api.fieldNotes({mode:'pve',section:'sales',refresh:true})");
    assert.ok(sales.available && !sales.partial);
    assert.equal(sales.sales.length, 1);
    const { itemId, qty, currency, amount, season } = sales.sales[0];
    assert.deepEqual({ itemId, qty, currency, amount, season }, { itemId: soldItem, qty: 3, currency: 'RUB', amount: 23457, season: 2 });
    assert.ok(await waitFor(() => library("document.querySelector('.ledger [data-sale]')?.dataset.sale === " +
      JSON.stringify(soldItem)), 18000), '成交未显示在资料库账本');
    const regular = await library("window.api.fieldNotes({mode:'regular',section:'sales'})");
    assert.equal(regular.sales.length, 0, 'PVE 成交进入 PVP 账本');
    await main("api.setConfig({fleaLedger:false})");
    assert.ok(await waitFor(() => library("!document.querySelector('.ledger [data-sale]') && !!document.querySelector('.ledger [data-ledger=refresh]:disabled')"), 6000),'停用后仍显示原交易记录');
    await main("api.setConfig({fleaLedger:true})");
    assert.ok(await waitFor(() => library("!!document.querySelector('.ledger [data-sale]')"), 6000),'重新启用后未重算成交');
    await main("api.setConfig({gameMode:'regular'})");
    await ready("api.getState().then(s=>s.gameMode==='regular' && !s.travelProfile)",'普通档沿用了 PvE 估时');
    console.log('通过：资料库显示原币种成交，PVP 与 PVE 账本隔离');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
    assert.ok(!fs.existsSync(profile.userData), '隔离测试目录残留');
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
