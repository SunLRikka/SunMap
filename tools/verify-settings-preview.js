'use strict';

const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

// 只向隔离页面派发事件，不移动系统鼠标，不向游戏发键。
async function drag(ws, selector, dx, dy, fraction = .5) {
  const [x,y] = await evaluate(ws, "(()=>{const r=document.querySelector(" + JSON.stringify(selector) + ").getBoundingClientRect();return [r.x+" + fraction + "*r.width,r.y+r.height/2]})()");
  const mouse = (type, x, y, buttons) => ['Input.dispatchMouseEvent',{type,x,y,buttons,button:'left',clickCount:1}];
  await cdp(ws, [mouse('mousePressed', x,y,1),mouse('mouseMoved',x+dx,y+dy,1),mouse('mouseReleased',x+dx,y+dy,0)]);
  await sleep(100);
}

async function checkRitualPrice(ev, ready) {
  const box = "[...el('#f3-fields').children].find(l=>l.textContent.includes('仪式圈基准价')).querySelector('input')";
  const config = "api.getConfig().then(c=>c.f3Display)";
  assert.equal(await ev(box + '.checked'), false);
  // 在隔离实例里用真实浮窗模板和本地价格，替换 OCR 事件源，不触发屏幕识别。
  const html = await ev("fetch('app://renderer/ocr-price.html').then(r=>r.text())");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const item = require('../data/economy-dump.json').items.find(i => i.short === 'ComTac 2');
  const ritual = require('../renderer/common/ritual-plan').ritualValue(item, 'pve');
  const inspect = async storyUse => {
    const data = { storyUse, name: item.name, mode: 'pve', match: { ritual, avg24: 12345 }, display: await ev(config) };
    return ev(`(() => {
      const frame = document.createElement('iframe');
      frame.width = 360;
      document.body.append(frame);
      try {
        const document = frame.contentDocument;
        document.documentElement.innerHTML = ${JSON.stringify(html)};
        const window = {api: {onOcrResult: fn => fn(${JSON.stringify(data)})}};
        ${script}
        if (${!!storyUse}) return document.querySelector('#rows .need')?.textContent;
        const line = document.querySelector('#rows .ritual');
        return line && [line.textContent, line.matches('.primary:first-child'), line.scrollWidth <= line.clientWidth];
      } finally { frame.remove(); }
    })()`);
  };
  assert.match(await inspect('陨落星辰 · 从飞机上回收飞行记录仪'), /剧情所需.*陨落星辰.*回收飞行记录仪/);
  const expected = '仪式圈基准价₽ ' + item.p.pve.base.toLocaleString('en-US');
  assert.equal(await inspect(), null);
  await ev(box + '.click()');
  await ready(config + '.then(d=>d.ritual===true)');
  assert.deepEqual(await inspect(), [expected, false, true]);
  await ev("el('#settings-dialog').close();el('#btn-settings').click();page('value')");
  await ready(box + '.checked');
  await ev(box + '.click()');
  await ready(config + '.then(d=>d.ritual===false)');
  await ev("el('#f3-primary').value='ritual';el('#f3-primary').dispatchEvent(new Event('change'))");
  await ready(config + ".then(d=>d.ritual && d.primary==='ritual')");
  assert.deepEqual(await inspect(), [expected, true, true]);
  await ev(box + '.click()');
  await ready(config + ".then(d=>!d.ritual && d.primary==='avg24')");
  assert.equal(await inspect(), null);
  console.log('PASS F3 仪式圈基准价默认关闭、单独显示、回读、主价与关闭恢复');
}

async function checkLowNeed(ev, ready) {
  const { valueBackpackRows } = require('../src/backpack-value');
  const { createBackpackPurchaseLookup } = require('../src/backpack-purchase');
  const { normalizeBackpackSettings } = require('../src/backpack-value-contract');
  assert.ok(await ev("!el('#set-backpack-warn-low-needs').checked && el('#need-options').hidden"));
  await ev("el('#set-backpack-warn-low-needs').click(); el('#set-backpack-grid').click()");
  await ready("!el('#need-options').hidden && el('#need-options .drop-mark').dataset.icon==='cross'");
  await ev(`setSample('backpack-need-icon','down'); setSample('backpack-need-position','center');
    setSample('backpack-need-size',35); setSample('backpack-need-color','#112233');
    el('#set-backpack-need-color').dispatchEvent(new Event('change',{bubbles:true}))`);
  await ready(`api.getConfig().then(c=>c.backpackWarnLowNeeds && c.backpackGridEnabled && c.backpackNeedIcon==='down'
    && c.backpackNeedSize===35 && c.backpackNeedColor==='#112233' && c.backpackNeedPosition==='center'
    && c.backpackDropPosition==='top-right' && c.backpackDropIcon==='cross' && c.backpackDropSize===60)`);
  assert.ok(await ev(`(()=>{const m=el('#need-options .drop-mark');
    return m.style.width==='35%' && m.style.backgroundColor==='rgb(17, 34, 51)' && m.dataset.position==='center'
      && getComputedStyle(m,'::before').content.includes('↓') && el('#drop-options .drop-mark').style.width==='60%'})()`));
  const keys = JSON.stringify(Object.keys(normalizeBackpackSettings()));
  const display = await ev(`api.getConfig().then(c=>Object.fromEntries(${keys}.map(k=>[k,c[k]])))`);
  const prices = {stocked:80000,peroxide:14087};
  const occurrences = ['need','peroxide','fir','stocked','blocked'].map((id,i) => ({
    item:{id,name:id==='peroxide'?'过氧化氢溶液':id,minFlea:30,fleaAllowed:id!=='blocked',p:{pve:{last:prices[id]??3000,
      sell:id==='blocked'?[{t:'trader',p:80000}]:[]}}}, source:'backpack', count:1, fir:'confirmed', wishlist:true,
    box:{cols:1,rows:1,x:20+i*80,y:20,w:70,h:70},
  }));
  const result = valueBackpackRows({mode:'pve', occurrences, policy:display, threshold:display.backpackValueThreshold,
    getNeeds:id=>id==='peroxide' ? {rows:[]} : {rows:[{kind:'task',text:'交付示例',count:1,fir:id!=='need'}],
      flea:{protect:true,locked:true}, inventory:{remaining:['need','fir'].includes(id)?1:0,firRemaining:id==='fir'?1:0}}});
  const purchase = createBackpackPurchaseLookup({mode:'pve',context:{playerStatus:{pmcLevel:5}}});
  for (const [i,row] of result.rows.entries()) {
    row.purchaseQuotes = purchase(occurrences[i].item);
    if (['peroxide','fir'].includes(row.itemId)) row.conversionHint = {kind:'craft',ownerName:'医疗站',level:1,
      inputCount:1,outputs:[{name:'示例产物',count:1}],perSlot:53628,extraPerSlot:40854};
  }
  const payload = {status:'inventory',imageSize:{width:800,height:450},display,...result};
  // 在隔离实例内加载正式格内标记和列表，仅替换截图事件源，不触发游戏或 OCR。
  const actual = await ev(`(async()=>{
    const out={};
    for(const name of ['grid','overlay']){
      const frame=document.createElement('iframe');
      frame.width=800; frame.height=450; document.body.append(frame);
      try {
        const w=frame.contentWindow,d=frame.contentDocument;
        const url='app://renderer/backpack-value-'+name;
        d.documentElement.innerHTML=await (await fetch(url+'.html')).text();
        w.api={onBackpackValue:fn=>{fn(${JSON.stringify(payload)})}};
        for(const tag of [...d.querySelectorAll('script[src]')]) await new Promise((ok,fail)=>{
          const s=d.createElement('script'); s.onload=ok; s.onerror=fail; s.src=tag.src; tag.replaceWith(s);
        });
        if(name==='grid') out.marks=[...d.querySelectorAll('.drop-mark')].map(m=>[m.dataset.icon,m.dataset.position,
          m.style.backgroundColor,m.hasAttribute('data-need')]);
        else {
          const low=d.querySelector('tr[data-advice=low]');
          out.low=[low?.querySelector('strong')?.textContent,low?.querySelector('.recommendation')?.textContent,
            low?.querySelector('.conversion-hint')?.textContent];
          out.advice=[...d.querySelectorAll('summary.recommendation')].map(m=>[m.textContent,m.title,m.style.backgroundColor]);
          out.stock=[...d.querySelectorAll('tr[data-advice=value]')].map(r=>[r.querySelector('strong').textContent,
            r.querySelector('.purchase-quote')?.textContent,r.querySelector('.advice').textContent]);
        }
      } finally { frame.remove(); }
    }
    return out;
  })()`);
  assert.deepEqual(actual.marks,[['down','center','rgb(17, 34, 51)',true],['cross','top-right','',false]]);
  assert.deepEqual(actual.low.slice(0,2),['过氧化氢溶液','低单格价']);
  assert.match(actual.low[2],/制作.*53,628\/格.*\+₽40,854/);
  console.log('PASS 双氧水单格 14,087 显示低单格价与红叉，同时保留制作 53,628/格、+40,854 收益说明');
  assert.ok(actual.advice.some(([text,title,color])=>text.includes('↓ 任务需求') && text.includes('可考虑丢弃')
    && title==='交付示例 ×1' && color==='rgb(17, 34, 51)'));
  assert.ok(actual.advice.some(([text,title])=>text.includes('建议保留') && title.endsWith('需√')));
  assert.ok(actual.stock.some(([id,price,advice])=>id==='stocked' && price.includes('需 Lv30') && advice==='—'));
  assert.ok(actual.stock.some(([id,price,advice])=>id==='blocked' && price==='跳蚤禁售' && advice==='—'));
  console.log('PASS 已集齐的愿望物品和跳蚤禁售品不再自留，等级门槛和禁售只在报价旁展示');
  await ev("el('#set-backpack-warn-low-needs').click(); el('#set-backpack-grid').click()");
  await ready("api.getConfig().then(c=>!c.backpackWarnLowNeeds && c.backpackNeedSize===35 && el('#need-options').hidden)");
  console.log('PASS 低价需求标记默认关闭、独立图案位置大小颜色、预览与局内格子一致，保留可展开需求和带勾保护');
}

async function run() {
  const profile = makeProfile('settings-preview-', {
    gameInputSetupDone:true, autoUpdateCheck:false, autoShowMap:false, miniVisible:false,
    goonAlert:false, minimizeToTray:false, miniSpawnGuide:true, miniRadar:true, gameImeGuard:false,
  });
  let app;
  try {
    const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1]) || 9489;
    const livePort = await nextFreePort(port);
    const result = await launchReady({ port: livePort, userData: profile.userData,
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ws = result.target.webSocketDebuggerUrl;
    const ev = expr => evaluate(ws, expr);
    const ready = async expr => assert.ok(await waitFor(async () => (await ev(expr)) === true, 12000), expr);
    await ready('!!window.__settings');
    assert.equal(await ev('api.getConfig().then(c=>c.logsPath)'), profile.logs);
    // 滑块松手会触发 change，立即提交最后一个值。只发 input 时，先前的配置广播可能在节流期把 320 写回 220。
    await ev("window.el = selector => document.querySelector(selector); window.setSample = (id,v) => {" +
      " const input = el('#set-'+id); input.closest('.settings-card.collapsed')?.querySelector('h3').click();" +
      " if(input.closest('details')) input.closest('details').open=true; if(input.type==='range') input.focus({preventScroll:true});" +
      " input.value = v; input.dispatchEvent(new Event('input',{bubbles:true}));" +
      " if(input.type==='range') input.dispatchEvent(new Event('change',{bubbles:true})); }; " +
      "window.page = name => el('[data-settings-page='+name+']').click(); el('#btn-settings').click()");
    await ready("el('#settings-dialog').open");
    assert.equal(await ev("getComputedStyle(el('#ime-source')).color === 'rgb(128, 223, 204)' && el('#ime-source').href.endsWith('/releases/tag/v1.0.0') && !!el('#set-ime-local')"),true);
    assert.equal(await ev("el('#set-game-ime-raid-only').checked && !el('#set-game-ime-guard').checked"), true);
    await ev("el('#set-game-ime-raid-only').click()");
    await ready("api.getConfig().then(c=>!c.gameImeRaidOnly && !c.gameImeGuard)");
    await ev("el('#set-game-ime-raid-only').click()");
    await ready("api.getConfig().then(c=>c.gameImeRaidOnly && !c.gameImeGuard)");
    assert.equal(await ev("el('#set-guide-toggle').value==='Shift+F5' && el('#set-guide-preset').value==='Shift+F6'"), true);
    assert.equal(await ev("setSample('health-position','bottom');el('.sp-screen').dataset.position"),'bottom');
    await ev("page('value');setSample('backpack-scale',1.5)");
    const [,editing] = await cdp(ws, [['Emulation.setFocusEmulationEnabled',{enabled:true}],
      ['Runtime.evaluate',{expression:`window.limitInput=el('#set-backpack-threshold');window.amount=el('#backpack-threshold-amount');
        limitInput.focus();setSample('backpack-threshold',40000);getComputedStyle(amount).visibility`,returnByValue:true}],
      ['Runtime.evaluate',{expression:"limitInput.dispatchEvent(new Event('change'));limitInput.blur()"}]]);
    assert.equal(editing, 'hidden');
    await ready("api.getConfig().then(c=>c.backpackValueThreshold===40000)");
    assert.ok(await ev("amount.textContent==='40,000' && getComputedStyle(amount).visibility==='visible' && parseFloat(getComputedStyle(amount).fontSize)>18 && amount.offsetWidth>0 && amount.scrollWidth<=amount.clientWidth"));
    await ev(`window.f3Door = () => el('[data-f3-field="key"]');
      el('#f3-settings.collapsed h3')?.click(); f3Door().closest('details').open=true;
      f3Door().closest('#f3-settings').scrollIntoView({block:'nearest'})`);
    assert.ok(await ev("f3Door().checked && el('#set-backpack-key').checked"), '两种查价默认都提示开门钥匙');
    await ev("f3Door().click()");
    await ready("api.getConfig().then(c=>c.f3Display.key===false && c.backpackProtectKeys!==false)");
    await ev("el('#set-backpack-key').click();f3Door().click()");
    await ready("api.getConfig().then(c=>c.f3Display.key===true && c.backpackProtectKeys===false)");
    await ev("el('#set-backpack-key').click()");
    await ev("setSample('backpack-drop-icon','cross');setSample('backpack-drop-position','top-right');setSample('backpack-drop-size',60)");
    await ready(`(()=>{const m=el('.drop-preview .drop-mark'),a=m.getBoundingClientRect(),b=m.parentElement.getBoundingClientRect();
      return getComputedStyle(m,'::before').content.includes('×') && a.width/b.width>.54 && a.width/b.width<.62 && a.top-b.top<5 && b.right-a.right<5})()`);
    assert.equal(await ev("el('.sp-hud table').style.zoom"),'1.5');
    await checkLowNeed(ev, ready);
    if (process.argv.includes('--low-need-only')) return;
    await ready("el('.sp-hud tr[data-advice=review] img')?.naturalWidth > 0");
    assert.equal(await ev("el('#set-backpack-keep-food').checked && !el('.sp-hud table').textContent.includes('瓶装水')"),true);
    await ev("el('#food-options').open=true");
    await ready("!!el('#food-items input[value=\"5448fee04bdc2dbc018b4567\"]')");
    await ev("el('#food-items input[value=\"5448fee04bdc2dbc018b4567\"]').click()");
    await ready("el('.sp-hud table').textContent.includes('瓶装水')");
    await ev("el('#food-clear').click()");
    await ready("!el('.sp-hud table').textContent.includes('瓶装水')");
    await ev("el('#set-backpack-keep-food').click()");
    await ready("el('.sp-hud table').textContent.includes('瓶装水')");
    await ev("for(const key of ['keep','low','value']) el('#set-backpack-filter-'+key).click()");
    await ready("document.querySelectorAll('.sp-hud tr[data-advice]').length===1 && !!el('.sp-hud tr[data-advice=review]')");
    await ev("el('#set-stash-sell-first').click(); el('#set-stash-sell-hints').click()");
    await ready("api.getConfig().then(c=>!c.stashSellFirst && !c.stashSellHints && el('#set-stash-sell-first').disabled)");
    await ev("page('map');setSample('carry-raid-position','top');el('#set-raid-immersive').click()");
    await ready("!!el('.sp-layout.top.immersive:not([hidden])')");
    await ev("setSample('carry-raid-position','corner')");
    await ready("el('.sp-layout b').offsetWidth>0 && el('.sp-info').textContent.includes('收至左下角')");
    await ev("setSample('carry-raid-position','hide')");
    await ready("!el('.sp-layout b').offsetWidth && el('.sp-info').textContent.includes('自动隐藏')");
    await ev("setSample('carry-position','top')");
    await ready("!!el('.sp-layout.top:not(.immersive)') && el('.sp-layout b').offsetWidth>0 && el('.sp-info').textContent.includes('局外预览')");
    await ev("setSample('carry-position','sidebar');el('#set-raid-immersive').click();setSample('marker-max',90);setSample('marker-scale',2)");
    assert.equal(await ev("el('.sp-exit img').style.width"),'52px');
    await ev("setSample('nearby-guide-size',700);setSample('nearby-guide-position','center')");
    await ready("el('.sp-nearby-stage img')?.naturalWidth>0 && Math.abs(el('.sp-nearby-stage .nearby-spawn-card').offsetWidth-700)<2");
    await ev("setSample('nearby-guide-x',30);setSample('nearby-guide-y',-10)");
    await ready("(()=>{const p=el('.sp-nearby-stage'),c=p.querySelector('.nearby-spawn-card');return Math.abs(c.offsetLeft+(c.offsetWidth-p.offsetWidth)/2-30)<2 && Math.abs(c.offsetTop+(c.offsetHeight-p.offsetHeight)/2+10)<2})()");
    await ev("setSample('mini-size',320);setSample('mini-guide-size',225);setSample('mini-guide-x',80);setSample('mini-guide-y',-17)");
    await ready("api.getConfig().then(c=>c.miniSize===320 && el('#set-mini-size').value==='320')");
    await ready("(()=>{const a=el('.sp-radar'),b=el('#mini-guide');return b.offsetWidth===720&&b.offsetLeft===-120&&Math.abs(b.offsetTop+(b.offsetHeight-a.offsetHeight)/2+17)<1})()");
    await ev("setSample('mini-guide-x',0);setSample('mini-guide-y',0)");
    await ev("setSample('mini-size',400);setSample('mini-guide-size',85)");
    await ready("api.getConfig().then(c=>c.miniSize===400 && el('#set-mini-size').value==='400')");
    await ready("el('#mini-guide-image').naturalWidth > 0 && el('.sp-radar').getBoundingClientRect().width > 0");
    await ev("setSample('mini-opacity',.45);setSample('mini-guide-opacity',91)");
    await ready("api.getConfig().then(c=>c.miniGuideOpacity===91 && c.miniOpacity===.45)");
    assert.deepEqual(await ev("['.sp-radar','.sp-disc','#mini-guide'].map(s=>getComputedStyle(el(s)).opacity)"),
      ['1','0.45','0.91'], '主预览中雷达与攻略图的不透明度独立');
    assert.deepEqual(await ev("['mini','mini-guide'].map(s=>el('#set-'+s+'-opacity').nextElementSibling.textContent)"),
      ['45%','91%'], '两侧读数统一为百分比');
    await ev("el('#set-mini-guide-opacity').nextElementSibling.dispatchEvent(new MouseEvent('dblclick'))");
    await ready("api.getConfig().then(c=>c.miniGuideOpacity===80 && c.miniOpacity===.45 && el('#mini-guide').style.opacity==='0.8')");
    await ev("setSample('mini-guide-opacity',91)");
    for (const pos of ['top','bottom','left','right','center']) {
      const sample = await ev("setSample('mini-guide-position','" + pos + "');(() => {" +
        "const a=el('.sp-radar').getBoundingClientRect(), b=el('#mini-guide').getBoundingClientRect();" +
        "return [b.width/a.width,(b.x+b.width/2-a.x)/a.width,(b.y+b.height/2-a.y)/a.height]})()");
      const [ratio,x,y] = sample;
      assert.ok(Math.abs(ratio-.85)<.01 && Math.sign(Math.round((x-.5)*100)) === (pos==='left'?-1:pos==='right'?1:0)
        && Math.sign(Math.round((y-.5)*100)) === (pos==='top'?-1:pos==='bottom'?1:0), pos + ' ' + sample);
    }
    await ev("setSample('mini-indoor-zoom',2.25);el('.sp-fit').click()");
    assert.match(await ev("el('.sp-radar .sp-tile').style.backgroundSize"), /^225%(?: auto)?$/);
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
    await cdp(ws,[['Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false}]]);
    await sleep(250);
    await ev('api.setConfig({nearbyGuidePosition:"center",nearbyGuideSize:540,miniGuideSize:80,miniGuidePosition:"center",miniGuideX:0,miniGuideY:0})');
    assert.equal(await ev("[...document.querySelectorAll('.guide-keys')].filter(n=>n.textContent.includes('当前 A') && n.textContent.includes('Shift+F6')).length"), 2);
    await ev("el('#edit-map-guide').click()");
    await ready("el('#map-editor .nearby-spawn-image')?.naturalWidth > 0");
    await sleep(250);
    const mapLeft = await ev("el('#map-editor .nearby-spawn-card').offsetLeft");
    await drag(ws,'#map-editor .nearby-spawn-image',-50,0);
    assert.ok(Math.abs(await ev("el('#map-editor .nearby-spawn-card').offsetLeft") - mapLeft + 50) < 2, '拖动主图卡');
    await ev("el('#map-editor [data-act=b]').click();el('#map-editor [data-act=small]').click()");
    await ready("el('#map-editor .nearby-spawn-card').offsetWidth===360");
    await ev("el('#map-editor [data-act=fit]').click();el('#map-editor [data-act=save]').click()");
    await ready("api.getConfig().then(c=>!el('#map-editor') && c.nearbyGuideSizeB===el('#map-root').clientWidth)");
    // 静默实例不发送系统快捷键。以 B 为当前方案进入共用编辑器，核对缩回小窗只修改 B。
    await ev(`(async()=>{
      const {editMapGuide}=await import('./common/guide-editor.js');
      window.editB=editMapGuide(await api.getConfig(),el('#settings-dialog'),true);
    })()`);
    await ready("el('#map-editor [data-act=b]')?.getAttribute('aria-pressed')==='true'");
    await ev("el('#map-editor [data-act=small]').click();el('#map-editor [data-act=save]').click()");
    assert.deepEqual(await ev('editB'),{nearbyGuideSizeB:360,nearbyGuidePositionB:'bottom-right',nearbyGuideXB:0,nearbyGuideYB:0});
    await ev("el('#edit-radar-guide').click()");
    const preview = await waitForTarget(livePort, t => t.url === 'app://renderer/guide-preview.html', 12000);
    assert.ok(preview, '隔离雷达现场预览窗口');
    const radar = expr => evaluate(preview.webSocketDebuggerUrl, expr);
    assert.ok(await waitFor(() => radar("!!document.querySelector('.guide-bar') && document.querySelector('#mini-guide-image').naturalWidth>0"), 6000));
    const w = preview.webSocketDebuggerUrl;
    const before = await radar("document.querySelector('#mini-guide').getBoundingClientRect().toJSON()");
    assert.deepEqual(await radar("['#radar-disc','#mini-guide'].map(s=>getComputedStyle(document.querySelector(s)).opacity)"),
      ['0.45','0.91'], '拖动编辑器与雷达攻略图预览一致');
    await drag(w,'#mini-guide',-48,50);
    const after = await radar("document.querySelector('#mini-guide').getBoundingClientRect().toJSON()");
    assert.ok(Math.abs(after.x-before.x+48)<2 && Math.abs(after.y-before.y-50)<2, '实屏移动攻略图');
    await drag(w,'#mini-guide .guide-grip',-40,-18);
    assert.ok(Math.abs(await radar("document.querySelector('#mini-guide').offsetWidth")-before.width+40)<=3,'实屏拖角改变图宽');
    await radar("document.querySelector('[data-act=layer]').click()");
    const oldX = await radar("document.querySelector('#radar-disc').offsetLeft");
    await drag(w,'#radar-disc',-54,30);
    assert.equal(await radar("document.querySelector('#radar-disc').offsetLeft"),oldX-54);
    await radar("document.querySelector('[data-act=layer]').click()");
    const dims = await radar("(()=>{ const get=s=>document.querySelector(s);get('[data-act=b]').click(); get('[data-act=fit]').click();return [get('#mini-guide').offsetWidth,innerWidth,get('#radar-disc').offsetWidth] })()");
    assert.equal(dims[0],dims[1]);
    assert.equal(dims[2],await ev('api.getConfig().then(c=>c.miniSize)'));
    assert.equal(await radar(`(()=>{const get=s=>document.querySelector(s); get('[data-act=small]').click();
      return get('#mini-guide').offsetWidth})()`),dims[2], '全屏攻略图能一键缩至雷达宽度');
    await radar("document.querySelector('[data-act=fit]').click()");
    await radar("setTimeout(()=>document.querySelector('[data-act=save]').click(),30)");
    await ready("api.getConfig().then(c=>c.miniGuideSizeB===Math.ceil(" + dims[1] + "*100/c.miniSize))");
    const saved = await ev("api.getConfig().then(c=>[c.miniPos.x,c.miniGuideSize,c.miniGuideSizeB])");
    await ev("el('#edit-radar-guide').click()");
    const next = await waitForTarget(livePort, t=>t.url==='app://renderer/guide-preview.html' && t.id!==preview.id);
    assert.ok(await waitFor(()=>evaluate(next.webSocketDebuggerUrl, "!!document.querySelector('.guide-bar')")));
    await evaluate(next.webSocketDebuggerUrl,"document.querySelector('[data-act=fit]').click(); setTimeout(()=>document.querySelector('[data-act=cancel]').click(),25)");
    await ready("!el('#edit-radar-guide').disabled");
    assert.deepEqual(await ev("api.getConfig().then(c=>[c.miniPos.x,c.miniGuideSize,c.miniGuideSizeB])"),saved);
    await ev("el('#settings-dialog').close();el('#btn-settings').click();page('value')");
    assert.equal(await ev("el('#set-stash-sell-first').checked"), false);
    assert.equal(await ev('api.getConfig().then(c=>c.miniVisible)'),false);
    await cdp(ws,[['Emulation.clearDeviceMetricsOverride',{}]]);
    await checkRitualPrice(ev, ready);
    const groups = await ev("(async()=>{const {groupScanRows}=await import('./common/scan-changes.js');" +
      "const panel=document.createElement('div');panel.innerHTML='<div id=\"stash-shot-rows\"></div><div id=\"stash-shot-status\"></div><details id=\"stash-shot-unresolved\"><summary></summary><pre></pre></details>';" +
      "const ui=AquaStashShotUI.wire({panel,groupScanRows,getMode:()=> 'pve'});" +
      "ui.openMixed({mode:'pve',saleStatus:'ready',sellFirst:true,rows:[" +
      "{name:'天线',count:2,keepReason:'任务'},{name:'材料',count:1,previousTotal:1,previousFir:0,canSell:true},{name:'弹药',count:1,canSell:true,quantityUncertain:true}]});" +
      "const same=panel.querySelector('[data-scan-group=same]');return [!!same?.querySelector('.stash-sale'),!!panel.querySelector('[data-scan-group][open]'),panel.querySelectorAll('.stash-keep').length,panel.querySelectorAll('.stash-review').length]})()");
    assert.deepEqual(groups,[true,false,1,1]);
    await ev("api.openLibrary({tab:'ritual'})");
    const library = await waitForTarget(livePort, t=>t.url.includes('library.html'), 20000);
    const lib = expr => evaluate(library.webSocketDebuggerUrl, expr);
    const range = '.ritual-head input[type=range]';
    assert.ok(await waitFor(()=>lib("!!document.querySelector('.ritual-head input[type=range]')"), 15000));
    const read = () => lib("['range','number'].map(t=>+document.querySelector('.ritual-head input[type='+t+']').value)");
    assert.deepEqual(await read(), [400000,400000]);
    const width = await lib("document.querySelector('.ritual-head input[type=range]').getBoundingClientRect().width");
    await drag(library.webSocketDebuggerUrl, range, width*.4, 0, .2);
    const [dragged, number] = await read();
    assert.ok(dragged > 1000000 && dragged < 1400000 && dragged === number, [dragged, number].join('/'));
    await lib("document.querySelectorAll('.ritual-limit input')[1].click()");
    assert.deepEqual(await read(), [dragged,dragged]);
    for (const [index, value] of [350001,400000].entries()) {
      await lib("document.querySelectorAll('.ritual-tiers button')[" + index + "].click()");
      assert.deepEqual(await read(), [value,value]);
    }
    await ev("api.openLibrary({tab:'items',q:'飞行记录仪'})");
    assert.ok(await waitFor(() => lib("!![...document.querySelectorAll('#list-host tbody tr')].find(t=>t.textContent.includes('坠毁飞机的飞行记录仪') && t.querySelector('.story-badge'))"), 10000), '飞行记录仪未标剧情');
    const recorder = await lib(`(() => {
      const row = [...document.querySelectorAll('#list-host tbody tr')].find(t=>t.textContent.includes('坠毁飞机的飞行记录仪'));
      row.click();
      const panel = document.querySelector('#detail');
      return [row.innerText.includes('0×0'), !!panel.querySelector('.copy-name'), ...[...panel.querySelectorAll('.story-use')].map(t=>t.textContent)];
    })()`);
    assert.deepEqual(recorder.slice(0,2), [false,false]);
    assert.equal(recorder.length, 4);
    assert.match(recorder[2], /陨落星辰.*森林.*回收飞行记录仪/);
    assert.match(recorder[3], /海岸线.*将飞行记录仪留在指定交货位置/);
    console.log('PASS 资料库可搜剧情专用物品，回收和交货分开列出');
    const items = require('../data/economy-dump.json').items;
    for (const [name, term] of [
      ['Peltor ComTac 2 耳机（橄榄绿）', 'ComTac 2/橄榄绿'],
      ['Peltor ComTac VI 耳机（黑色）', 'ComTac VI/黑色'],
      ['TW EXFIL Peltor ComTac VI 耳机（黑色）', 'TW/ComTac VI/黑色'],
      ['显示卡', '显示卡'], ['电钻', '电钻/'],
    ]) {
      const item = items.find(i => i.name === name);
      await ev("api.openLibrary({tab:'items',id:" + JSON.stringify(item.id) + "})");
      assert.ok(await waitFor(()=>lib("document.querySelector('#detail .copy-name')?.dataset.name===" + JSON.stringify(name)), 10000), name);
      const copied = await lib(`(() => {
        const copies = [], el = document.querySelector('#detail .copy-name');
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>copies.push(text)}});
        try {
          el.click();
          el.dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));
          return copies;
        } finally { delete navigator.clipboard; }
      })()`);
      assert.deepEqual(copied,[term,name]);
    }
    console.log('PASS 仪式圈实拖后重绘、件数与预设切换、型号配色、短名补位和 Shift 全名复制', dragged);
    console.log('PASS 现场拖动与缩放、预设保存和取消、雷达五种位置、健康提示、估值与吃喝例外、仓库分组及设置回读');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
