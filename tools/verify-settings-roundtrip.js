'use strict';

// 两次启动使用同一隔离档，覆盖 settings.json 和资料库 localStorage 两条路径。
const fs = require('node:fs');
const { createReport, makeProfile } = require('./lib/suite');
const { launchReady } = require('./lib/spawn-electron');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { nextFreePort } = require('./verify-all');
const report = createReport('设置重启回读');
const fields = [
  ['operations', 'showOperations', false, true],
  ['mini-spawn-radius', 'miniSpawnRadius', 50, 87],
  ['key-highlight', 'keyHighlightSec', 12, 23],
  ['raid-shot-window', 'raidShotWindowSec', 5, 8],
  ['mini-spawn-guide', 'miniSpawnGuide', true, false],
  ['backpack-sort', 'backpackSort', '', 'advice-asc'],
  ['backpack-filter-low', 'backpackFilters.low', true, false],
  ['backpack-keep-food', 'backpackKeepFood', true, false],
  ['backpack-filter-review', 'backpackFilters.review', true, false],
  ['backpack-peer-needs', 'backpackShowPeerNeeds', true, false],
  ['backpack-cell', 'backpackHudShowPerSlot', true, false],
  ['stash-sell-hints', 'stashSellHints', true, false],
  ['stash-jump-zoom', 'stashJumpZoom', false, true],
  ['mini-guide-size', 'miniGuideSize', 180, 250],
  ['mini-guide-opacity', 'miniGuideOpacity', 80, 59],
  ['mini-guide-position', 'miniGuidePosition', 'center', 'right'],
  ['mini-guide-x', 'miniGuideX', 0, -122],
  ['mini-guide-y', 'miniGuideY', 0, 80],
  ['nearby-guide-position', 'nearbyGuidePosition', 'bottom-right', 'center'],
  ['nearby-guide-size', 'nearbyGuideSize', 560, 830],
  ['nearby-guide-opacity', 'nearbyGuideOpacity', 100, 65],
  ['nearby-guide-x', 'nearbyGuideX', 0, 63],
  ['nearby-guide-y', 'nearbyGuideY', 0, -26],
  ['mini-guide-prev', 'miniGuidePrev', true, false],
  ['mini-guide-next', 'miniGuideNext', true, false],
  ['mini-guide-point', 'miniGuidePoint', true, false],
  ['mini-guide-inspect', 'miniGuideInspect', true, false],
  ['always-show-import', 'alwaysShowImport', false, true],
  ['prefer-flare', 'extractPreferences.greenFlare', false, true],
  ['prefer-red-rebel', 'extractPreferences.redRebel', false, true],
  ['prefer-no-backpack', 'extractPreferences.noBackpack', false, true],
  ['prefer-factory-key', 'extractPreferences.factoryKey', false, true],
];

// 用合成识别结果复现长列表末尾的确认动作，实际保存和重启回读均在临时档内。
async function exerciseMixedReview() {
  const { mixedReview } = await import('./common/mixed-review.js');
  const { mountRecognitionShell } = await import('./common/recognition-shell.js');
  const { mountMixedTraderReview } = await import('./common/player-status-editor.js');
  const dialog = document.querySelector('#quest-shot-dialog').cloneNode(true);
  const panel = dialog.querySelector('#trader-shot-panel');
  const container = dialog.querySelector('#qs-status');
  const traderId = Object.values(window.AquaPlayerState.TRADER_IDS)[0];
  let saves = 0, applying, openedSkill;
  const render = mountRecognitionShell(dialog, null, () => document.createElement('div'), null, action => {
    if (action === 'locate' || action === 'apply' && !review.canApply()) review.revealIssue();
    else if (action === 'apply') applying = review.apply(() => {});
  });
  const update = () => render('auto', 'auto', 'review', review.options());
  const thumb = document.createElement('canvas').toDataURL();
  const sources = Array.from({ length: 27 }, (_, i) => ({ thumb,
    name: '2026-12-28[18-05]_2.9123,5.23,18.9_' + '长坐标'.repeat(20) + '(' + i + ').png' }));
  const review = mixedReview(container, update, sources);
  const confirm = () => dialog.querySelector('[data-action=apply]');
  // 真实点击只有在已连接的表单上才会触发 change。隔离 ID，避免触发主窗口业务监听。
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules].map(r => r.cssText)).join('\n');
  shadow.append(style, dialog);
  document.body.append(host);
  try {
    update();
    dialog.style.maxHeight = '420px';
    dialog.showModal();
    const group = review.add('角色与商人', sources.slice(0,2).map(s => s.name), panel);
    const shots = [
      { pmcLevel:19, traders:[{traderId,level:2}], skills:{ Strength:{level:3,xp:14.25} } },
      { pmcLevel:19, traders:[{traderId,standing:0.37}], skills:{ Strength:{level:3,xp:14.25}, Endurance:{level:0,xp:3} } },
    ];
    mountMixedTraderReview(group, panel, shots, {
      mode: 'pve', traderName: id => id, api: { openLibrary(opts) { openedSkill = opts; }, async applyTraderStatusScan(mode, rows) {
        if (++saves === 1) throw new Error('模拟保存失败');
        await window.api.applyTraderStatusScan(mode, rows);
      } },
    }, update);
    const names = sources.map(s => s.name);
    const stash = review.add('仓库物品', names.slice(2, 13));
    const task = review.add('角色任务', names.slice(13));
    stash.body.style.minHeight = task.body.style.minHeight = '650px';
    stash.apply = task.apply = () => { throw new Error('未选分类不能保存'); };
    update();
    const initial = !confirm().disabled && !!dialog.querySelector('.qs-actions [role=status]') &&
      !dialog.querySelector('.mixed-group[open],.profile-review-group[open]');
    for (const section of container.querySelectorAll('.mixed-group,.mixed-sources')) section.open = true;
    const strength = panel.querySelector('[data-skill=Strength]');
    const link = strength.querySelector('.skill-link');
    const selected = strength.querySelector('[name=apply]').checked;
    link.querySelector('img').click();
    const skillLink = link.title.includes('资料库') && openedSkill?.tab === 'skills' && openedSkill.skillId === 'Strength' &&
      openedSkill.mode === 'pve' && strength.querySelector('[name=apply]').checked === selected && !saves;
    const level = strength.querySelector('[name=skillLevel]');
    const meter = strength.querySelector('.skill-progress');
    const setLevel = value => {
      level.value = value;
      level.dispatchEvent(new Event('input', { bubbles:true }));
    };
    setLevel('');
    const incomplete = meter.hidden;
    setLevel(51);
    const elite = !meter.hidden && meter.textContent.includes('精英') && meter.querySelector('progress').position === 1;
    setLevel(3);
    const skillMeter = incomplete && elite && !meter.hidden && meter.textContent.includes('14.25 / 40') &&
      strength.querySelector('.progress-delta').textContent.includes('还差 25.75');
    const merged = panel.querySelectorAll('.player-review-source').length===1 &&
      panel.querySelectorAll('.trader-tile').length===1 && panel.querySelectorAll('[name=apply]').length===4 &&
      strength?.querySelector('progress')?.max===40 && strength.querySelector('progress').value===14.25 &&
      !panel.querySelector('.profile-originals').open && panel.querySelectorAll('.profile-originals pre').length===2;
    const tiles = [...container.querySelectorAll('.mixed-shot')];
    const more = container.querySelector('.mixed-more');
    const collapsed = !tiles[7].offsetWidth && tiles[6].offsetWidth > 0;
    more.click();
    tiles[7].click();
    const preview = container.querySelector('.mixed-preview:not([hidden])');
    const previews = collapsed && tiles.length === 27 && tiles[7].offsetWidth > 0 &&
      tiles[7].textContent.includes('#8 · 12-28 18:05') && preview?.textContent.includes(names[7]) &&
      preview.querySelector('img')?.src === thumb && dialog.scrollWidth <= dialog.clientWidth + 1;
    preview?.click();
    more.click();
    group.check.click();
    const selectAll = panel.querySelectorAll('[name=apply]:checked').length === 4 &&
      [...panel.querySelectorAll('[data-profile-all]')].every(el => el.checked);
    const skillGroup = strength.closest('.profile-review-group').querySelector('[data-profile-all]');
    skillGroup.click();
    const selectSkills = group.check.checked && panel.querySelectorAll('[name=apply]:checked').length === 2;
    skillGroup.click();
    // 直接制造不一致的旧批次状态，验证定位和展开，不依赖分类勾选与子项脱节。
    for (const input of panel.querySelectorAll('[name=apply]')) input.checked = false;
    stash.check.click();
    task.check.click();
    dialog.scrollTop = dialog.scrollHeight;
    const bottom = dialog.scrollTop;
    const first = panel.querySelector('[name=apply]');
    confirm().click();
    const visible = el => el.getBoundingClientRect().top >= dialog.getBoundingClientRect().top &&
      el.getBoundingClientRect().bottom <= dialog.querySelector('.qs-actions').getBoundingClientRect().top;
    const located = bottom > 600 && dialog.scrollTop < bottom && visible(first) &&
      shadow.activeElement === first && first.classList.contains('mixed-invalid') &&
      !group.alert.hidden && group.alert.textContent.includes('请勾选要保存的结果') && !saves && !applying;
    dialog.scrollTop = dialog.scrollHeight;
    dialog.querySelector('.qs-locate')?.click();
    const viaHint = dialog.scrollTop < bottom && visible(first) && shadow.activeElement === first;
    group.check.click();
    const fold = document.createElement('details');
    const inner = document.createElement('div');
    inner.style.cssText = 'height:120px; overflow:auto';
    const target = document.createElement('input');
    target.style.marginTop = '400px';
    inner.append(target);
    fold.append(inner);
    stash.body.append(fold);
    stash.issue = () => ({ target, message: '请核对带√数量' });
    update();
    confirm().click();
    const nested = fold.open && inner.scrollTop > 0 && shadow.activeElement === target &&
      visible(target) && !stash.alert.hidden && !saves && !applying;
    stash.check.click();
    task.check.click();
    panel.querySelector('[name=apply]').click();
    const linked = group.check.checked && !confirm().disabled && group.alert.hidden && !first.classList.contains('mixed-invalid');
    const pmc = panel.querySelector('[name=pmc]');
    pmc.value = 101;
    pmc.dispatchEvent(new Event('input', { bubbles: true }));
    confirm().click();
    const invalid = shadow.activeElement === pmc && !saves && !applying && !group.alert.hidden;
    pmc.value = 19;
    pmc.dispatchEvent(new Event('input', { bubbles: true }));
    panel.querySelector('[data-select=none]').click();
    const none = !group.check.checked && !review.canApply() && !confirm().disabled;
    panel.querySelector('[data-select=all]').click();
    confirm().click();
    const failed = await applying.catch(e => e.message);
    const retry = failed === '模拟保存失败' && !confirm().disabled && !container.inert &&
      group.alert.textContent.includes(failed) && shadow.activeElement === group.check;
    confirm().click();
    await applying;
    const applied = group.done && group.check.disabled && !review.canApply() && saves === 2;
    review.release();
    const released = panel.hidden && !container.contains(panel);
    const checks = { initial, merged, selectAll, selectSkills, skillLink, skillMeter, previews, located, viaHint, nested, linked, invalid, none, retry, applied, released };
    return { ok: Object.values(checks).every(Boolean), ...checks };
  } finally { review.release(); host.remove(); }
}

async function run(profile, restart) {
  const port = await nextFreePort(Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]) || 9468);
  const { app, target } = await launchReady({ port, userData: profile.userData, logFile: profile.path('electron.log'),
    match: t => t.url.endsWith('/map.html') });
  const exec = expr => evaluate(target.webSocketDebuggerUrl, expr);
  try {
    if (!await waitFor(() => exec('!!(window.__settings && window.__quest?.dump && window.api)'), 30000)) throw Error('主图未就绪');
    if (await exec('window.api.getConfig().then(c => c.logsPath)') !== profile.logs) throw Error('配置目录不符');
    await exec("window.addEventListener('error', e => window.settingsIssue = e.message + ' at ' + e.lineno); document.querySelector('#btn-settings').click()");
    if (!await waitFor(() => exec("document.querySelector('#settings-dialog').open"))) throw Error('设置未打开 ' + await exec('window.settingsIssue'));
    await exec("document.querySelector('[data-settings-page=hotkeys]').click(); document.querySelector('#set-ocr-capture').closest('details').open=true");
    const hotkey = async (code, key) => exec(`(() => {
      document.querySelector('#set-ocr-capture').click();
      document.querySelector('#set-ocr-hotkey').dispatchEvent(new KeyboardEvent('keydown', {
        code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true, cancelable: true
      }));
    })()`);
    if (!restart) {
      report.check('刷点快捷键显示在键盘上', await waitFor(() => exec(`
        document.querySelector('#hotkey-board [data-key="="]')?.title.includes('切换刷点')`)));
      await hotkey('F6', 'F6');
      report.check('冲突提示具体用途并保留 F3', await waitFor(() => exec(`document.querySelector('#hotkey-conflict').textContent.includes('小地图') &&
        document.querySelector('#set-ocr-hotkey').value === 'F3'`)));
      await hotkey('NumpadMultiply', '*');
    }
    report.check('小键盘乘号与用途' + (restart ? '重启回读' : '改绑'), await waitFor(() => exec(`
      document.querySelector('#hotkey-board [data-key="nummult"]')?.title.includes('查价') &&
      document.querySelector('#set-ocr-hotkey').value === 'nummult'`)));
    const result = await exec(`(() => {
      const $ = sel => document.querySelector(sel);
      const values = {};
      for (const [id, key, , changed] of ${JSON.stringify(fields)}) {
        const el = $('#set-' + id);
        const page = el.closest('[data-settings-panel]').dataset.settingsPanel;
        $('[data-settings-page="' + page + '"]').click();
        el.closest('.settings-card.collapsed')?.querySelector('h3').click();
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p.matches('details:not([open])')) p.querySelector('summary').click();
        }
        if (el.disabled || !el.getClientRects().length) throw Error(id + ' 不可用');
        values[key] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : el.valueAsNumber;
        if (${restart}) continue;
        if (el.type === 'checkbox') el.click();
        else {
          el.value = changed;
          if (el.type === 'range') el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'input' : 'change', { bubbles: true }));
        }
      }
      const fir = [...$('#f3-fields').children].find(el => el.textContent.includes('低难度任意带√')).querySelector('input');
      const peers = [...$('#f3-fields').children].find(el => el.textContent.includes('队友已接')).querySelector('input');
      const hideout = [...$('#f3-fields').children].find(el => el.textContent.includes('队友藏身处')).querySelector('input');
      values.hideout = hideout.checked;
      values.shareHideout = $('#set-room-hideout').checked;
      if (!${restart}) { hideout.click(); $('#set-room-hideout').click(); }
      const order = $('#f3-order');
      values.order = order.value;
      if (!${restart}) { order.value = 'fir'; order.dispatchEvent(new Event('change')); }
      values.peers = peers.checked;
      if (!${restart}) peers.click();
      values.easyFir = fir.checked;
      if (!${restart}) fir.click();
      $('#settings-close').click();
      values.searchAll = $('#quest-search-all').checked;
      if (!${restart}) $('#quest-search-all').click();
      return values;
    })()`);
    const label = restart ? '重启' : '初始';
    for (const [, key, initial, changed] of fields) {
      report.check(label + ' ' + key, result[key] === (restart ? changed : initial), result[key]);
    }
    report.check(label + ' F3 需求排序', result.order === (restart ? 'fir' : 'default'));
    report.check(label + ' F3 队友需求', result.peers === restart);
    report.check(label + ' F3 队友藏身处显示与共享', result.hideout === restart && result.shareHideout === !restart);
    report.check(label + ' F3 与任务搜索', result.easyFir === !restart && result.searchAll === restart);
    if (!restart) {
      const checked = await exec('(' + exerciseMixedReview.toString() + ')()');
      report.check('自动分类勾选、全不选、重试及确认写盘', checked?.ok, JSON.stringify(checked));
    } else {
      const saved = await exec('api.getConfig().then(c => c.playerStatusByMode.pve)');
      report.check('重启回读自动分类的角色与商人', saved?.pmcLevel === 19 &&
        saved.skills?.Strength?.xp===14.25 && saved.skills?.Endurance?.level===0 &&
        Object.values(saved.traders).some(t => t.level === 2 && t.standing === 0.37));
    }
    await exec("window.api.openLibrary({tab: 'craft'})");
    const lib = await waitForTarget(port, t => t.url.endsWith('/library.html'));
    const selector = 'document.querySelector(\'[data-act="recipe-access"][data-value="reachable"]\')';
    if (!lib || !await waitFor(() => evaluate(lib.webSocketDebuggerUrl, '!!' + selector), 15000)) throw Error('材料筛选未就绪');
    report.check(label + ' 资料库可补齐材料筛选', await evaluate(lib.webSocketDebuggerUrl,
      selector + '.getAttribute("aria-pressed")') === String(restart));
    if (!restart) await evaluate(lib.webSocketDebuggerUrl, selector + '.click()');
    report.check('配置写盘', await waitFor(() => {
      const c = JSON.parse(profile.read('settings.json'));
      return fields.every(([, key, , changed]) => key.split('.').reduce((v, k) => v?.[k], c) === changed) && c.f3Display.easyFir === false && c.quests.searchAll;
    }));
    // 静默窗口在后台可能冻结定时器。直接关闭，仍走正常退出和配置落盘。
    await evaluate(lib.webSocketDebuggerUrl, 'window.close()');
    await exec('window.close()');
    if (!await waitFor(() => !app.alive, 10000)) throw Error('隔离实例未正常退出');
  } finally {
    if (app.alive) app.kill();
    await sleep(500);
  }
}

async function main() {
  const profile = makeProfile('sunmap-settings-roundtrip-', { gameInputSetupDone: true, autoUpdateCheck: false });
  try {
    await run(profile, false);
    await run(profile, true);
  } finally {
    profile.cleanup();
    report.check('隔离目录已清理', !fs.existsSync(profile.userData));
  }
}
main().catch(error => report.check('验收执行', false, error.stack)).finally(() => report.finish());
