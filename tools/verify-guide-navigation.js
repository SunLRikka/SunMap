'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchReady } = require('./lib/spawn-electron');
const { cdp, evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');

async function run() {
  const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1] || 9476);
  const taskId = '64f3176921045e77405d63b5';
  const profile = makeProfile('guide-navigation-', {
    // 这组验收跨楼层统计所有点位；仅看本层在 legend-text 和分层测试里独立验证。
    offFloorStyle:'all', gameMode: 'pve', miniVisible: true, miniRadar: true, autoDeleteScreenshots: false,
    autoShowMap: false, experimentalScreenshot: false, carryReminder: false, goonAlert: false,
    gameInputSetupDone: true, autoUpdateCheck:false, markerToggles: { extract_scav: true },
    quests: { byMode: { pve: { checked: [taskId] } } },
  });
  let app;
  try {
    // 截图定位只在已进场时生效。只写隔离日志和 1×1 测试文件。
    const session = '2026.09.18_9-00-14_1.1.5.1.47473';
    const logs = path.join(profile.logs, 'log_' + session);
    fs.mkdirSync(logs);
    const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000 - 120000).toISOString().slice(0, 23).replace('T', ' ');
    fs.writeFileSync(path.join(logs, session + ' application_000.log'), [
      'scene preset path:maps/city_preset.bundle rcid:city.scenespreset.asset',
      "TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-123, Side: Usec'",
      'GameSpawned:73(0.5) real:82.94(0.59) diff:9.94',
      'GameStarted:110.54(11.72) real:121.37(12.02) diff:10.83',
    ].map(msg => stamp + '|1.1.5.1.47473|Info|application|' + msg + '\n').join(''));
    const result = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
      args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    const ready = async (expr, label) => assert.ok(await waitFor(() => ev(expr), 18000), label);
    await ready('window.__quest?.dump && window.__quest?.guides && !!window.__view', '任务库未就绪');
    await ev(`window.task = __quest.dump.tasks.find(t => t.id === '${taskId}'); window.spots = task.objectives[0].spots;
      window.el = selector => document.querySelector(selector); window.all = selector => [...document.querySelectorAll(selector)];
      api.selectMap({id: spots[0].map})`);
    await ready('__view.detail?.id === spots[0].map', '街区未就绪');
    // 真实任务卡的跨图链接、库存覆盖与窄栏 CSS 需要一起验，避免快照中有图但点不开。
    await ev('window.openTaskCard = id => __view.onQuestClick({ id }, null)');
    await ev("openTaskCard('6afff81825e7cd0e1237ebb5')");
    await ready('el("#info-card h4")?.textContent.includes("撤退失败") && all("#info-card img[data-shot]").length === 3', '缺少储备站三处攻略');
    assert.equal(await ev('all("#info-card a[data-map]").filter(a => a.hasAttribute("href")).length'), 3);
    await ev("openTaskCard('6b23950e626dbe7e720e00a7')");
    assert.ok(await ev('el("#info-card .qg-src").textContent.includes("活动资料") && all("[data-task-wiki] button").some(b=>b.textContent.includes("中文 Wiki（分类）")) && all("[data-task-wiki] button").some(b=>b.dataset.url?.includes("/Christmas_Dinner_"))'));
    await ev("openTaskCard('5c51aac186f77432ea65c552')");
    await ready('el("#info-card").textContent.includes("女武神海报") && el("#info-card").textContent.includes("Vvedenskaya poster")', '收藏家缺失海报');
    await ev("openTaskCard('6a88255e8636c03a2d09ba37')");
    await ready('all("#info-card .qg-demand[data-key-info]").length === 6', '六把符号钥匙未分行');
    assert.ok(await ev(`(() => {
      const keys = all('#info-card .qg-demand[data-key-info]');
      return new Set(keys.map(k => k.offsetTop)).size === 6 && keys.every(k => k.scrollWidth <= k.clientWidth + 1)
        && keys.filter(k => k.textContent.includes('3 选 1')).length === 3
        && keys.filter(k => k.textContent.includes('2 选 1')).length === 2;
    })()`));
    await ev('el("#info-close").click()');
    console.log('PASS 新任务三处图文、圣诞晚餐活动资料与六把符号钥匙分组');
    await ready('all(".quest-mark-layer .quest-spot").length === 8', '地图应绘制八个点');
    await ev('all(".quest-mark-layer .quest-spot")[1].dispatchEvent(new MouseEvent("click",{bubbles:true}))');
    const aligned = n => `el('#qc-focus .quest-numbers [aria-pressed=true]')?.textContent === '${n}' &&
      el('#qc-focus .quest-locate')?.textContent === '定位到点位 ${n}' && el('#info-card').questZone === spots[${n}-1]`;
    await ready(aligned(2), '地图未打开第二处');
    // 以任务卡上两处实拍的原始顺序作为对照，独立核验雷达页码和每一张图片。
    const shots = () => ev("all('#qc-focus .quest-focused-guide > :not([hidden]) img').map(img=>img.src)");
    const expected = await shots();
    assert.equal(await ev('all(".quest-point-nav, #qc-focus .quest-point-toggle, #qc-focus .quest-focused-guide a[data-map]").length'), 0);
    await ev('window.cameraBefore=JSON.stringify(__view.view);window.originalCardBody=el(".quest-card-body")');
    for (const width of [260,310,360]) for (const zoom of [1,1.25]) {
      const geometry = await ev(`(() => {
        const c=el('#info-card');
        Object.assign(c.style,{width:'${width}px',minWidth:'0',maxWidth:'none',zoom:'${zoom}'});
        const buttons=all('#qc-focus .quest-numbers button');
        const rows=Object.values(Object.groupBy(buttons,b=>b.offsetTop)).map(r=>r.length);
        return {rows, fit:buttons.every(b=>b.scrollWidth<=b.clientWidth+1 && b.offsetHeight>=26) &&
          originalCardBody.scrollWidth<=originalCardBody.clientWidth+1};
      })()`);
      console.log(width,zoom,geometry);
      assert.deepEqual(geometry.rows, width===260 ? [4,4] : [8]);
      assert.ok(geometry.fit);
      if (process.env.SUNMAP_VERIFY_SHOTS && zoom===1) {
        await sleep(280);
        const clip=await ev(`(() => {const {x,y,width,height}=el('#info-card').getBoundingClientRect();return {x,y,width,height,scale:1}})()`);
        const [shot]=await require('./lib/cdp').cdp(result.target.webSocketDebuggerUrl,[['Page.captureScreenshot',{format:'png',clip}]],9000);
        fs.writeFileSync(path.join(process.env.SUNMAP_VERIFY_SHOTS,'quest-'+width+'.png'),Buffer.from(shot,'base64'));
      }
    }
    await ev('el("#info-card").style.cssText="";originalCardBody.scrollTop=24');
    for (const n of [1,8,4,5,6,7]) {
      await ev(`all("#qc-focus .quest-numbers button")[${n-1}].click()`);
      await ready(aligned(n),'原地切换点位失败');
      if (n === 1) expected.unshift(...await shots());
      assert.ok(await ev(`originalCardBody === el('.quest-card-body') && originalCardBody.scrollTop===24 &&
        all('.quest-focused-guide > :not([hidden]) img').length===2 && !__view.questFocus && cameraBefore===JSON.stringify(__view.view)`));
    }
    await ev('el("#qc-focus .quest-locate").click()');
    await ready('__view.questFocus?.x === spots[6].x', '显式定位没有跳转');
    await ev('all(".quest-mark-layer .quest-spot")[3].dispatchEvent(new MouseEvent("click",{bubbles:true}))');
    await ready(aligned(4), '地图未切到第四处');
    assert.ok(await ev('__view.questFocus?.x===spots[6].x && el(".quest-card-body")===originalCardBody'), '切换详情不应改定位和重建卡片');
    await ev(`el('#info-close').click();
      if (!el('#btn-quests').classList.contains('active')) el('#btn-quests').click();
      window.row = () => el('#quest-list .quest-row[data-task-id="${taskId}"]')`);
    await ready('!!row()', '侧栏未找到任务');
    await ev('row().querySelector(".quest-row-main").click()');
    await ready('row().querySelectorAll(".quest-obj-list .quest-numbers button").length===8', '任务侧栏没有完整显示八个编号');
    await ev(`row().querySelectorAll('.quest-obj-list .quest-obj-point')[7].click()`);
    await sleep(450);
    assert.ok(await ev(aligned(8)), '从侧栏打开第八处失败');
    await ev(`el("#info-close").click(); el("#btn-settings").click();
      window.unfold = node => { const d = node.closest('details'); if (d && !d.open) d.querySelector('summary').click(); };
      unfold(el('#settings-profile-link')); el('#settings-profile-link').click(); unfold(el('#nearQuestLimit'))`);
    assert.ok(await ev('el("#set-log-prestige").checkVisibility() && el("#nearQuestLimit").checkVisibility()'));
    await ev(`el('#nearQuestLimit').value = '8'; el('#nearQuestLimit').dispatchEvent(new Event('change'));
      el('[data-settings-page=room]').click(); el('[data-settings-panel=room] [data-carry-pref=privateQuests]').click();
      el('[data-settings-page=map]').click(); el('#set-mini-nearest-extract').click(); el('#settings-close').click()`);
    await ready('api.getConfig().then(c => c.privateQuests && c.nearQuestLimit === 8 && c.miniNearestExtract === false)', '设置写入失败');
    const mini = await waitForTarget(port, t => t.url === 'app://renderer/minimap.html');
    assert.ok(mini, '雷达未启动');
    const radar = expr => evaluate(mini.webSocketDebuggerUrl, expr);
    await ready("api.getState().then(s => s.raidRole === 'pmc')", '未识别 PMC 战局');
    assert.equal(await radar("document.querySelectorAll('[data-group=extract_scav]').length"), 0);
    writeShot(profile.shots, { x: 86, z: -11, y: 3 });
    assert.ok(await waitFor(() => radar('!!window.__view?.player && !document.querySelector("#mini-nav-caption").hidden'), 15000), '定位未到达雷达');
    assert.equal(await radar('document.querySelector("#mini-nav").hidden'), true);
    await ev('api.setConfig({miniNearestExtract:true})');
    assert.ok(await waitFor(() => radar('!document.querySelector("#mini-nav").hidden')), '缺少撤离引导');
    await ev('el("#btn-route").click(); el("#route-exit-only").click()');
    await ready('api.getState().then(s => s.localRoute?.points.length === 2)', '仅撤离应直达终点');
    const spot = await ev('(({x,y,z}) => ({x,y,z}))(spots[0])');
    writeShot(profile.shots, spot);
    await ready('api.getState().then(s => !!s.miniGuide?.src)', '近点没有对应攻略图');
    const guidePage = await waitForTarget(port, t => t.url === 'app://renderer/radar-guide.html');
    assert.ok(guidePage, '攻略图子窗未创建');
    const photo = expr => evaluate(guidePage.webSocketDebuggerUrl, expr);
    const showing = '!document.hidden && !document.querySelector("#mini-guide").hidden && document.querySelector("#mini-guide-image").naturalWidth > 0';
    if (!await waitFor(() => photo(showing))) {
      console.error('实图窗口状态', await photo(`({ hidden:document.hidden, ready:document.readyState,
        bounds:[innerWidth,innerHeight], panel:document.querySelector('#mini-guide')?.hidden,
        src:document.querySelector('img')?.src, label:document.querySelector('#mini-guide-label')?.textContent,
        loaded:document.querySelector('img')?.naturalWidth, preload:typeof window.api?.onMiniGuideCard })`));
      console.error(profile.read('electron.log').split('\n').filter(l => /error|guide/i.test(l)).slice(-5).join('\n'));
      assert.fail('攻略图片加载失败');
    }
    assert.ok(await radar('!document.querySelector("#mini-guide-marker").hidden'), '未绘制刷点位置');
    // 静默实例不可聚焦，不向操作系统派发热键。用同一个子窗实际隐藏、恢复，热键本身在 route-hotkeys 验证。
    await ev('api.getState().then(s => { window.previousGuide = s.miniGuide; api.setMiniGuide(null); })');
    await ready('api.getState().then(s => !s.miniGuide)', '未收起攻略图');
    await ready('api.miniStatus().then(s => s.enabled && s.alive && s.visible && !s.crashed)', '隐藏攻略图后雷达消失');
    await ev('api.setMiniGuide(previousGuide)');
    assert.ok(await waitFor(() => photo(showing)), '二次切换未恢复图片');
    await ready('api.miniStatus().then(s => s.enabled && s.alive && s.visible && !s.crashed)', '恢复攻略图后雷达消失');
    for (const [miniSize, miniGuideSize, miniGuidePosition] of [[180,40,'left'], [180,88,'bottom'], [320,54,'top'], [320,78,'top'], [320,180,'center'], [320,250,'right']]) {
      await ev('api.setConfig(' + JSON.stringify({miniSize,miniGuideSize,miniGuidePosition}) + ')');
      assert.ok(await waitFor(() => radar('Math.abs(innerWidth-' + miniSize + ')<=1')), '攻略图不能改变雷达本体宽度');
      assert.ok(await waitFor(() => photo(`(() => {
        const panel = document.querySelector('#mini-guide');
        const rect = panel.getBoundingClientRect();
        return Math.abs(rect.width - ${miniSize} * ${miniGuideSize}/100) <= 2 &&
          panel.dataset.position === '${miniGuidePosition}' && rect.top >= 0 && rect.bottom <= innerHeight &&
          rect.left >= 0 && rect.right <= innerWidth && panel.scrollWidth <= panel.clientWidth &&
          panel.scrollHeight <= panel.clientHeight + 1 &&
          [...panel.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight);
      })()`)), '雷达边界尺寸裁剪了刷点提示 ' + [miniSize,miniGuideSize,miniGuidePosition].join('/'));
    }
    await ev("api.setConfig({miniGuidePosition:'right',miniGuideSize:65,miniGuidePrev:false,miniSpawnRadius:150})");
    assert.ok(await waitFor(() => photo(`(() => {
      const card = document.querySelector('#mini-guide'), rect = card.getBoundingClientRect();
      return card.dataset.position === 'right' && Math.abs(rect.width / 320 - .65) < .01 &&
        card.querySelector('[data-command=guide-prev]').hidden &&
        !card.querySelector('[data-command=guide-point]').disabled && card.scrollWidth <= card.clientWidth;
    })()`)), '攻略图位置、宽度、按钮未联动');
    await ev("api.setConfig({miniGuidePrev:true})");
    assert.ok(await waitFor(() => photo("!!document.querySelector('[data-command=guide-prev]:enabled:not([hidden])')")),
      '上一图按钮没有恢复');
    const current = () => ev('api.getState().then(s => s.miniGuide?.spawnKey)');
    const first = await current();
    assert.equal(expected.length,4);
    assert.equal(new Set(expected).size,4);
    const checkPage = async (index, action) => {
      const src = expected[index - 1], page = index + '/' + expected.length;
      await ready(`api.getState().then(({miniGuide:g})=>g?.index===${index} && g.count===${expected.length} &&
        g.src===${JSON.stringify(src)} && el('.nearby-spawn-image')?.src===g.src)`, action+'后主图未同步 '+page);
      assert.ok(await waitFor(() => photo(`${showing} &&
        document.querySelector('#mini-guide-info').textContent.endsWith(' ${page}') &&
        document.querySelector('#mini-guide-image').currentSrc===${JSON.stringify(src)}`)),
      action+'后雷达图片或页码错误 '+page);
    };
    // 只向隔离实例派键。必须核对图片本身，而非只查状态栏上的序号。
    const keypress = code => cdp(result.target.webSocketDebuggerUrl, [
      ['Emulation.setFocusEmulationEnabled',{enabled:true}],
      ['Runtime.evaluate',{expression:"document.activeElement?.blur()"}],
      ['Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='Equal'?'=':'-'}],
      ['Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='Equal'?'=':'-'}],
    ]);
    await checkPage(1,'定位');
    const otherSpot = await ev('(({x,y,z}) => ({x,y,z}))(spots[1])');
    writeShot(profile.shots, otherSpot);
    await ready(`Math.abs(__view.player.x-${otherSpot.x})<.01 && Math.abs(__view.player.z-${otherSpot.z})<.01`, '第二处定位未更新');
    await checkPage(1,'走到相邻点');
    assert.equal(await current(),first,'靠近另一点时不能抢走当前页');
    for (const [code, pages] of [['Equal',[2,3,4,1]], ['Minus',[4,3,2,1]]]) {
      for (const index of pages) {
        await keypress(code);
        await checkPage(index, code);
        assert.equal(await current() === first, index <= 2, '翻图后刷点不匹配');
      }
    }
    console.log('PASS 等号和减号正反各翻四页，任务卡、主图和雷达图片地址及页码一致');
    await photo("document.querySelector('[data-command=guide-next]').click()");
    await checkPage(2,'下一图');
    await photo("document.querySelector('[data-command=guide-prev]').click()");
    await checkPage(1,'上一图');
    await photo("document.querySelector('[data-command=guide-point]').click()");
    await checkPage(3,'换点');
    assert.ok(await waitFor(async () => { const key = await current(); return key && key !== first; }), '换点失败');
    const second = await current();
    await photo("document.querySelector('[data-command=guide-inspect]').click()");
    assert.ok(await waitFor(async () => (await current()) !== second), '本局已搜未更新');
    assert.ok(await ev("task.objectives.every(o => !__quest.completedObjectives.has(o.id))"), '已搜不应完成任务');
    await ready('api.getState().then(s => !!s.miniGuide)', '排查一处后应保留另一处攻略图');
    const restores = () => profile.read('mini.log').split('\n').filter(l => l.includes('guide end: visible=true top=true')).length;
    await ev('api.setMiniGuide(null)');
    assert.ok(await waitFor(() => photo('document.hidden')), '结束攻略图后子窗未隐藏');
    await ready('api.miniStatus().then(s => s.enabled && s.alive && s.visible && !s.crashed)', '收起攻略图后雷达窗口丢失');
    assert.ok(await waitFor(() => radar('!document.hidden && !!window.__view?.player && document.querySelector("#mini-guide-marker").hidden')), '收起后同一雷达未显示本人定位');
    assert.ok(await waitFor(() => restores() >= 2), '收图未主动恢复置顶');
    console.log('PASS 攻略图收起时原雷达保持定位并恢复置顶');
    await ev("el('#raid-role').value = 'scav'; el('#raid-role').dispatchEvent(new Event('change'))");
    await ready("api.getState().then(s => s.raidRole === 'scav' && !s.miniGuide)", '手动 Scav 未生效');
    assert.ok(await waitFor(() => photo('document.hidden')), 'Scav 仍显示 PMC 攻略图');
    await ev("el('#raid-role').value = ''; el('#raid-role').dispatchEvent(new Event('change'))");
    await ready("api.getState().then(s => s.raidRole === 'pmc' && !s.raidRoleOverride)", '恢复自动身份失败');
    console.log('PASS 雷达刷点位置与图片、调整位置和宽度、隐藏按钮、换点、已搜和本局身份');
    console.log('PASS 街区八点、攻略导航和滚动、设置分区和写入、雷达引导开关及仅撤离路线');
    await ev(`window.fuel = __quest.dump.tasks.find(t => t.name === '燃油危机');
      window.fuelMap = fuel.objectives[0].zones[0].map;
      __questLine.done.add(fuel.id);
      __view.setMarkerToggles({'quest:mine':false, 'quest:zone':false});
      openTaskCard(fuel.id)`);
    await ready('all("#qc-focus .quest-area-tabs button").length===2 && all("#qc-focus .quest-numbers button").length===2', '燃油危机未按两区显示候选点');
    const selected = (area, index) => `el('#info-card').questZone === fuel.objectives[${area}].zones[${index}] &&
      all('#qc-focus .quest-focused-guide > div:not([hidden]) img').length === 1`;
    assert.ok(await ev(selected(0,0)), '发电站第一辆缺少对应攻略图');
    await ev('all("#qc-focus .quest-area-tabs button")[1].click(); all("#qc-focus .quest-numbers button")[1].click()');
    assert.ok(await ev(selected(1,1)), '北部区域第二辆未对齐攻略图');
    await ev('el("#qc-focus .quest-locate").click()');
    await ready('__view.detail.id===fuelMap && __view.questPreview?.zones.length===2 && __view.groupVisible("quest:zone")', '跨图定位已完成目标未临时显示同区点位');
    await ev('el("#quest-focus-clear").click()');
    assert.ok(await ev('!__view.questPreview && !__view.groupVisible("quest:zone")'), '清除后未恢复原任务图例');
    await ev('openTaskCard(task.id)');
    await ready('all("#qc-focus .quest-numbers button").length===8 && !el(".quest-point-nav") && __view.detail.id===fuelMap', '离开街区后没有原地预览八个候选点');
    console.log('PASS 燃油危机分区与照片、跨图定位已完成目标、还原图例和异图八点预览');
  } catch (error) {
    if (app) console.error(profile.read('mini.log').split('\n').filter(l => /guide end|reassert failed|hide|closed/.test(l)).slice(-8).join('\n'));
    if (app) console.error(profile.read('app.log').split('\n').filter(l => /raid|场景|map switch|shots|watcher|LogEvent|地图|进图/.test(l)).slice(-9).join('\n'));
    throw error;
  } finally {
    app?.kill();
    if (app) await sleep(1000);
    profile.cleanup();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
