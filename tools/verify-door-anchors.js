'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function run() {
  const map = require('../data/maps-dump.json').maps.find(m => m.detail.key === 'streets-of-tarkov');
  const task = '6391372c8ba6894d155e77d7';
  const profile = makeProfile('door-anchors-', {
    gameMode: 'pve', gameInputSetupDone: true, autoUpdateCheck: false, autoShowMap: false,
    goonAlert: false, gameImeGuard: false, minimizeToTray: false, carryReminder: false,
    quests: { carryOpen: true, checkedOnly: true, byMode: { pve: { checked: [task] } } },
  });
  let app, ev;
  const ready = async expression => assert.ok(await waitFor(() => ev(expression), 12000, 150), expression);
  try {
    const result = await launchReady({ port: await nextFreePort(9517), userData: profile.userData,
      args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    await ready('!!window.__settings && !!window.__quest?.dump && !!window.__view');
    assert.equal(await ev('api.getConfig().then(c=>c.logsPath)'), profile.logs);
    // 只验证快照中的图片绑定，验收不向 Wiki 请求图片。
    await ev(`window.el = s => document.querySelector(s); window.v = __view;
      window.srcProperty = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      Object.defineProperty(HTMLImageElement.prototype,'src',{ ...srcProperty, set(url) {
        if (String(url).startsWith('https://www.eftarkov.com/')) this.dataset.snapshot = url;
        else srcProperty.set.call(this,url);
      }});
      api.gotoMap({id:${JSON.stringify(map.id)}})`);
    await ready("v.detail?.key==='streets-of-tarkov' && !!el('.key-menu')");
    assert.ok(await ev(`(async () => {
      const id='64ccc246ff54fb38131acf29';
      const markers = v.markersOfGroup('wikiKey',true).filter(m=>m.keyItems?.some(k=>k.id===id));
      const points = (await api.keyInfo(id)).spawns.flatMap(g=>g.points);
      return points.length===6 && markers.length===6 &&
        points.every((p,i)=>p.ordinal===i+1 && markers.some(m=>m.x===p.x && m.z===p.z && m.wikiDetails.description===p.locationHint)) &&
        points[1].locationHint.includes('鱼缸') && points[1].x===219.362;
    })()`),'X 光检查室六个点的定位、编号和钥匙资料应一致');
    const locks = await ev(`(() => {
      const all = v.markersOfGroup('lock', true);
      const byId = new Set(all.map(m => m.keyId));
      const repeated = all.find(m => all.filter(p => p.keyId === m.keyId).length > 1);
      const key = 'lock:' + repeated.keyId;
      const menu = el('.lock-menu');
      menu.open = true;
      const rows = [...menu.querySelectorAll('.lock-option')];
      const option = rows.find(node => node.querySelector('input').value === key);
      const name = option.querySelector('[data-lock-label]');
      const icon = option.querySelector('input');
      const filter = menu.querySelector('input[type=search]');
      filter.value = repeated.shortLabel;
      filter.dispatchEvent(new Event('input'));
      const searched = !option.hidden && rows.some(row => row.hidden);
      if (!name.checked) name.click();
      if (icon.checked) icon.click();
      const parent = el('#legend-body input[data-group=lock]');
      const partial = parent.indeterminate && parent.closest('.legend-section').querySelector('.legend-group-box').indeterminate;
      const hidden = v.markersOfGroup('lock').length === all.filter(m => m.keyId !== repeated.keyId).length;
      return { key, grouped: rows.length === byId.size, searched, partial, hidden,
        named: name.checked && v.labelToggles[key] === true, independent: !v.keyFilter };
    })()`);
    for (const field of ['grouped','searched','partial','hidden','named','independent']) assert.ok(locks[field], field);
    assert.ok(await waitFor(() => {
      const cfg = JSON.parse(profile.read('settings.json'));
      return cfg.markerToggles?.[locks.key] === false && cfg.labelToggles?.[locks.key] === true;
    }), '门锁图例没有保存图标和文字的独立设置');
    assert.ok(await ev(`(() => {
      const parent = () => el('#legend-body input[data-group=lock]');
      const menu = () => el('.lock-menu');
      const text = () => menu().querySelector('[data-lock-label="' + ${JSON.stringify(locks.key)} + '"]');
      const count = () => v.markersOfGroup('lock').length;
      const n = v.markersOfGroup('lock',true).length;
      menu().querySelector('button').click();
      if (count() !== n || !parent().checked || !text().checked) return false;
      parent().click();
      if (count() || !menu().open || !text().checked) return false;
      menu().querySelector('.lock-option input').click();
      if (!count() || count() === n || !parent().indeterminate) return false;
      parent().click();
      const globalText = parent().closest('.legend-section').querySelector('.legend-text-box');
      if (!globalText.checked) globalText.click();
      globalText.click();
      if (text().checked || count() !== n) return false;
      menu().querySelector('.legend-goto').click();
      return !!el('#info-card h4') && count() === n;
    })()`));
    await ev("el('#info-close').click()");
    console.log('PASS 同钥匙多门合并、独立图标与名称、三态、选中记忆、定位和批量恢复');
    await require('./verify-key-card').checkDoorCard(ev);
    await ev(`window.armory = v.markersOfGroup('lock',true).find(m=>m.shortLabel==='TerraGroup军械库钥匙');
      v.onMarkerClick(armory)`);
    await ready("!!el('#key-acq .key-lib')");
    const card = await ev("el('#key-acq').innerText");
    assert.match(card, /使用次数 40/);
    assert.match(card, /房门 · TerraGroup军械库 ·/);
    assert.match(card, /跳蚤解锁等级 25/);
    assert.match(card, /1层/);
    assert.doesNotMatch(card, /固定位置刷新/);
    assert.ok(await ev(`!v.keyLink && !!el('#key-acq .wiki-details-image[data-snapshot]') &&
      !v.markersOfGroup('wikiKey',true).some(m=>m.keyItems.some(k=>k.id===armory.keyId))`));
    console.log('PASS 开锁卡片、开门图绑定与无固定刷点的钥匙');
    assert.ok(await ev(`(() => {
      const markers=v.markersOfGroup('wikiKey',true);
      const row=[...document.querySelectorAll('.key-menu label')].find(r =>
        markers.filter(m=>m.keyItems.some(k=>k.id===r.firstChild.value)).length>1);
      const points=markers.filter(m=>m.keyItems.some(k=>k.id===row.firstChild.value));
      const box=row.firstChild, checked=box.checked, jump=row.querySelector('.legend-goto');
      for (const p of [...points,points[0]]) {
        jump.click();
        if (!el('#info-card h4').textContent.includes(p.shortLabel) || box.checked!==checked) return false;
      }
      const cats=document.querySelectorAll('.legend-doll-category label');
      return cats.length===3 && cats[0].textContent.includes('新起点') &&
        [...cats].slice(1).every(r=>r.querySelector('.legend-goto') && Number(r.querySelector('.legend-count').textContent)>0);
    })()`));
    console.log('PASS 钥匙逐点循环与玩偶非零子项');
    await ev(`el('#info-close').click();
      window.carry=()=>el('#qcarry-body .qcarry-chip[aria-label*="废弃工厂符号钥匙"]');
      window.pack=()=>carry().dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));
      window.historyPlans=[];window.saveRoute=v.setRoute.bind(v);
      v.setRoute=(plan,opts)=>{historyPlans.push(plan);return saveRoute(plan,opts)};
      window.goal=()=>historyPlans.at(-1)?.points.find(p=>p.taskId===${JSON.stringify(task)});
      v.player={...armory.wikiDetails.position};el('#btn-route').click()`);
    await ready('!!carry() && historyPlans.length>0');
    assert.ok(await ev('!__quest.carried.size && !goal()'));
    await ev('pack()');
    await ready("goal()?.entrancePoint?.source==='auto-lock' && goal().entrancePoint.locked===false");
    await ev('pack()');
    await ready('!goal() && !__quest.carried.size');
    console.log('PASS 真实勾选变更即时重排路线');
    await ev("el('#btn-settings').click()");
    await ready("el('#settings-dialog').open");
    await ev(`el('[data-settings-page=map]').click();
      window.range=el('#set-nearby-guide-opacity');window.setAlpha=n=>{
        range.value=n;range.dispatchEvent(new Event('input',{bubbles:true}));
        range.dispatchEvent(new Event('change',{bubbles:true}));
      };setAlpha(61)`);
    await ready("getComputedStyle(el('.sp-nearby-stage .nearby-spawn-image')).opacity==='0.61'");
    const saved = value => waitFor(() => JSON.parse(profile.read('settings.json')).nearbyGuideOpacity === value);
    assert.ok(await saved(61));
    await ev("range.nextElementSibling.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}))");
    await ready("range.value==='100' && getComputedStyle(el('.sp-nearby-stage .nearby-spawn-image')).opacity==='1'");
    assert.ok(await saved(100));
    console.log('PASS 透明度预览、持久化与双击恢复');
  } catch (error) {
    if (ev) console.error(await ev(`JSON.stringify({mode:__quest.progressMode,active:__quest.checked.size,
      plans:window.historyPlans?.length, status:el('#route-status').textContent,
      range:window.range?.value, next:window.range?.nextElementSibling?.outerHTML,
      opacity:el('.sp-nearby-stage .nearby-spawn-card')?.style.getPropertyValue('--guide-opacity'),
      carry:el('#qcarry-body').textContent.slice(0,140),task:__quest.tasksById.has(${JSON.stringify(task)})})`).catch(() => null));
    throw error;
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
    assert.ok(!fs.existsSync(profile.userData));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
