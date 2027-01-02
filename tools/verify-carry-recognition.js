'use strict';

const assert = require('node:assert/strict');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, sleep } = require('./lib/cdp');
const { makeProfile, writeShot } = require('./lib/suite');
const { nextFreePort } = require('./verify-all');

async function run() {
  const profile = makeProfile('carry-recognition-', {
    gameInputSetupDone: true, autoUpdateCheck: false, autoShowMap: false, gameMode:'pve',
    // 本套件量的是侧栏内「仅看要带」的高度，默认顶栏已经移出任务面板。
    carryPosition: 'sidebar', goonAlert: false, minimizeToTray: false, quests: { carryOpen: true, carryOnly: false },
  });
  let app;
  try {
    const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1]) || 9482;
    const result = await launchReady({ port: await nextFreePort(port), userData: profile.userData,
      logFile: profile.path('electron.log'), match: t => t.url === 'app://renderer/map.html' });
    app = result.app;
    const ev = expr => evaluate(result.target.webSocketDebuggerUrl, expr);
    const ready = async expr => assert.ok(await waitFor(() => ev(expr), 15000), expr);
    await ready('!!(window.__quest?.dump && window.__settings && window.api)');
    await ev('window.el = selector => document.querySelector(selector)');
    const click = selector => ev(`el(${JSON.stringify(selector)}).click()`);
    const open = async tab => {
      await click('#quest-shot-add');
      await ready(`el('#quest-shot-dialog').open && el('#qs-tab-${tab}').matches('.active:enabled')`);
    };
    const close = async () => {
      await click('.qs-actions [data-action=close]');
      await ready("!el('#quest-shot-dialog').open");
    };
    const settings = async enabled => {
      await click('#btn-settings');
      await ready("el('#settings-dialog').open");
      await click('[data-settings-page="general"]');
      assert.equal(await ev("el('#set-game-ime-guard').checked"), false);
      assert.equal(await ev("el('#set-remember-recognition-tab').checked"), !enabled);
      await click('#set-remember-recognition-tab');
      await ready(`api.getConfig().then(c => c.rememberRecognitionTab === ${enabled})`);
      await ready("el('#set-game-ime-guard').disabled && !el('#set-ime-install').disabled");
      await click('[data-settings-page="hotkeys"]');
      assert.equal(await ev("el('#set-game-only-hotkeys').checked"), enabled);
      assert.equal(await ev("el('#set-route-exit-only').value"), 'F9');
      await click('#set-game-only-hotkeys');
      await ready(`api.getConfig().then(c => c.gameOnlyHotkeys === ${!enabled})`);
      await click('#settings-close');
      await ready("!el('#settings-dialog').open");
    };
    await open('auto');
    await close();
    await settings(true);
    await open('auto');
    await click('#qs-tab-task');
    await ready("el('#qs-tab-task').matches('.active:enabled')");
    await close();
    await open('task');
    await close();
    await settings(false);
    await open('auto');
    await click('#qs-tab-stash');
    await ready("el('#qs-tab-stash').matches('.active:enabled') && el('.qs-actions [data-action=import]')");
    const shot = writeShot(profile.shots, null, '2026-12-27[22-55] (0).png');
    await ready("el('.stash-shot-file') && !el('.qs-actions [data-action=scan]').disabled");
    await click('.stash-shot-file button');
    await ready("!el('.stash-shot-file')");
    await close();
    assert.ok(require('node:fs').existsSync(shot), '仓库移除缩略图不应删除原件');
    console.log('PASS 仓库页收取无坐标游戏截图，移除后保留原件');

    // 按玩家的操作在其他地图搜索「鹰眼」，连续勾选和撤销，不能依赖旧 DOM 的 checked。
    await ev(`(() => {
      if (el('#quest-panel').classList.contains('collapsed')) el('#quest-edge').click();
      el('#quest-panel').style.height = '590px';
      if (!el('#quest-search-all').checked) el('#quest-search-all').click();
      const input = el('#quest-q');
      input.value = '鹰眼';
      input.dispatchEvent(new Event('input'));
      const id = __quest.dump.tasks.find(t => t.name === input.value).id;
      window.eagle = () => el('#quest-list .quest-row[data-task-id="' + id + '"]');
      window.eagleGroup = () => eagle()?.querySelector('.quest-objective-map-group');
    })()`);
    await ready('!!eagle()?.querySelector(".quest-row-main")');
    await ev("eagle().querySelector('.quest-row-main').click()");
    await ready("eagleGroup()?.querySelectorAll('.quest-obj-complete').length === 6");
    await ev(`(() => {
      eagleGroup().open = true;
      const list = el('#quest-list');
      list.scrollTop = 85;
      window.eagleScroll = list.scrollTop;
    })()`);
    for (const [index, done] of [[0, true], [1, true], [1, false], [0, false]]) {
      await ev(`eagleGroup().querySelectorAll('.quest-obj-complete')[${index}].click()`);
      await ready(`eagleGroup()?.querySelectorAll('.quest-obj-complete')[${index}]?.matches(':enabled:${done ? 'checked' : 'not(:checked)'}')`);
      const position = await ev(`({ open: eagleGroup().open, before: eagleScroll, top: el('#quest-list').scrollTop,
        max: el('#quest-list').scrollHeight - el('#quest-list').clientHeight })`);
      assert.ok(position.open && position.before > 0 && Math.abs(position.top - Math.min(position.before, position.max)) < 2,
        '目标勾选或撤销后分组折叠或列表跳动 ' + JSON.stringify({index, done, position}));
    }
    console.log('PASS 鹰眼跨图目标连续勾选、撤销保留分组展开和滚动位置');

    const dinner = require('../data/holiday-2026.json').dinner;
    await ev(`window.meal = () => el('#quest-list .quest-row[data-task-id="${dinner.id}"]');
      window.need = selector => meal()?.querySelector('.quest-inventory '+selector);
      el('#quest-q').value='圣诞晚餐';el('#quest-q').dispatchEvent(new Event('input'))`);
    await ready("!!meal()?.querySelector('.quest-row-main')");
    await ev("meal().querySelector('.quest-row-main').click()");
    await ready("!!need('.qi-item')");
    assert.equal(await ev("need('.qi-filter').value"),'collecting');
    assert.ok(await ev(`(() => {
      const panel = meal().querySelector('details.quest-inventory');
      if (!panel?.open) return false;
      need('summary.qi-title').click();
      return !panel.open && !need('.qi-submission').checkVisibility();
    })()`), '支线物品应可收起');
    await ev("need('summary.qi-title').click()");
    const controls = await ev(`(()=>{const field=need('.qi-partial-value');
      return [getComputedStyle(field).appearance, !!need(':is(.qi-editor,.qi-controls)'),
        need('.qi-stock-progress').checkVisibility(), need('.qi-submission').checkVisibility(),
        need('.qi-progress').textContent]})()`);
    console.log('物品卡',controls);
    assert.deepEqual(controls.slice(0,4),['textfield',false,true,true]);
    assert.match(controls[4], /还缺/);
    await ev(`need('.qi-filter').value='all';need('.qi-filter').dispatchEvent(new Event('change'));
      meal().querySelector('.quest-row-main').click()`);
    await ready("!need('.qi-filter')");
    await ev("meal().querySelector('.quest-row-main').click()");
    await ready("need('.qi-filter')?.value==='all' && !!need('.qi-item')");
    await ev("meal().querySelector('.quest-inventory').open=true");
    assert.ok(await ev(`[...meal().querySelectorAll('.qi-item')].every(e=>e.scrollWidth<=e.clientWidth+1)`));
    console.log('PASS 任务物品可收起、记忆待收集筛选、库存只读、上交可编辑');
    await ready("el('#quest-carry').parentElement===el('#quest-panel .quest-content')");
    // 同一次测量中固定任务数与物品数，避免真实数据刷新导致高度断言漂移。
    const sizes = await ev(`(async () => {
      const {carryPreview} = await import('./common/quest-carry-view.js');
      const panel = el('#quest-panel');
      panel.classList.remove('collapsed');
      panel.style.cssText = 'height:850px;width:530px;bottom:auto';
      const list = el('#quest-list'), body = el('#qcarry-body');
      el('#quest-carry').classList.remove('hidden');
      body.classList.remove('hidden', 'expanded');
      list.innerHTML = '<div style="height:110px">任务</div>';
      const items = '<div class="qcarry-row carry-choice" style="height:50px">钥匙</div>'.repeat(16);
      body.innerHTML = items;
      const measure = () => ({
        list: list.clientHeight, carry: body.clientHeight, space: panel.querySelector('.mascot-space').clientHeight,
        scroll: body.scrollHeight > body.clientHeight,
        fits: el('.quest-foot').getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom + 1,
      });
      const expand = el('#qcarry-expand');
      carryPreview(body, expand);
      const collapsed = measure();
      if (!expand.hidden) expand.click();
      const short = measure();
      list.firstChild.style.height = '1200px';
      const long = measure();
      panel.style.width = '310px';
      panel.style.height = '660px';
      const narrow = measure();
      panel.classList.add('quest-carry-only');
      const only = measure();
      return {collapsed, short, long, narrow, only};
    })()`);
    console.log(JSON.stringify(sizes));
    assert.ok(sizes.collapsed.carry > 0 && sizes.collapsed.carry <= 142 && sizes.collapsed.scroll);
    assert.ok(sizes.short.carry > 320 && !sizes.short.space && sizes.short.scroll);
    assert.ok(sizes.long.list > 100 && sizes.long.carry > 100);
    assert.ok(sizes.narrow.list > 0 && sizes.narrow.carry > 0);
    assert.ok(sizes.only.carry > 480 && !sizes.only.list);
    assert.ok(Object.values(sizes).every(s => s.fits));
    console.log('PASS 清单高度、仅看要带、自动分类、页签记忆开关与设置回读');
  } finally {
    if (app?.alive) { app.kill(); await sleep(1000); }
    profile.cleanup();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
