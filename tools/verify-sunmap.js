'use strict';

const { cdp, evaluate, waitFor, waitForTarget } = require('./lib/cdp');
const { createReport } = require('./lib/suite');
const report = createReport('林瞳阳地图外观与来源');

async function verify() {
  const port = Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]);
  if (!port || !process.env.TAKOV_USER_DATA) throw new Error('请使用 node tools/verify-all.js --only=sunmap');
  const target = await waitForTarget(port, t => t.url === 'app://renderer/map.html');
  if (!target) throw new Error('未找到隔离地图');
  const ws = target.webSocketDebuggerUrl;
  const run = expr => evaluate(ws, expr);
  const ready = async expr => {
    if (!await waitFor(() => run(expr), 20000)) throw new Error('未就绪 ' + expr);
  };
  await ready('!!window.__quest?.dump && !document.querySelector("#tutorial-entry").hidden');
  await run(`document.querySelector('#game-input-setup[open] #setup-later')?.click()`);
  const click = async sel => {
    const el = 'document.querySelector(' + JSON.stringify(sel) + ')';
    await ready(el + '?.getClientRects().length > 0');
    await run(el + '.click()');
  };
  const measure = async (width, height, selectors) => {
    // 同一条调试连接内改视口和量尺寸，断开时自动恢复，避免污染下一项。
    const [, result] = await cdp(ws, [
      ['Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }],
      ['Runtime.evaluate', { returnByValue: true, expression: `(() => {
        const bad = ${JSON.stringify(selectors)}.filter(sel => {
          const el = document.querySelector(sel);
          if (!el?.offsetWidth) return true;
          const box = el.getBoundingClientRect();
          return box.left < -1 || box.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1;
        });
        return {width:innerWidth, bad};
      })()` }],
    ]);
    report.check(width + 'px ' + selectors.join(' '), result?.width === width && !result.bad.length, JSON.stringify(result));
  };
  report.check('标识和等高线可离线加载', await run(`(async () => {
    for (const name of ['mark','contours']) {
      const image = new Image();
      image.src = './common/sunmap-' + name + '.svg';
      await image.decode();
    }
    return getComputedStyle(document.querySelector('.quest-head')).backgroundImage.includes('sunmap-contours');
  })()`));
  for (const id of ['quest', 'legend']) {
    if (await run(`document.querySelector('#${id}-panel').classList.contains('collapsed')`)) await click('#' + id + '-edge');
  }
  await ready(`document.querySelector('#legend-panel').getBoundingClientRect().right <= innerWidth + 1 &&
    document.querySelector('#quest-panel').getBoundingClientRect().left >= -1`);
  for (const width of [1920, 1366, 1080, 820]) {
    await measure(width, 768, ['.topbar', '#set-ui-scale', '.quest-head', '.quest-chips', '.legend-head', '.statusbar']);
  }
  await click('#toolbar-more');
  await click('#tutorial-entry');
  await measure(820, 650, ['#tutorial-dialog', '.learn-head', '#tutorial-list']);
  await click('#tutorial-close');
  await click('#btn-settings');
  await click('[data-settings-page="room"]');
  // 用同一组件渲染含长昵称的本地样本，不连房间、不向其他玩家广播。
  await run(`(async () => {
    const { renderRoster } = await import('./common/map-controls.js');
    const root = document.querySelector('#room-roster');
    document.querySelector('#room-current').hidden=false;
    renderRoster(root, { status:'online', caps:['room-leader','leader-request'], self:{id:'me',nick:'队长'},
      leaderId:'me', peers:[{id:'peer',nick:'LongMemberName'.repeat(4),routeCap:true}], leaderRequests:['peer'] });
  })()`);
  await measure(820, 650, ['.room-card', '.room-entry', '#room-roster', '#room-roster button']);
  await click('#settings-close');
  // 使用临时副本，保留实际房间的按钮、授权和事件绑定。
  await run(`(async () => {
    const { teamSection } = await import('./common/team-layers.js');
    const { bindLeaderQuests } = await import('./common/leader-quests.js');
    const team = teamSection(2, true);
    team.dataset.verify = 'team';
    document.querySelector('#legend-panel').prepend(team);
    const dialog = document.querySelector('#leader-quests').cloneNode(true);
    dialog.dataset.verify = 'leader';
    document.body.append(dialog);
    const room = {status:'online', caps:['quest-edit'], self:{id:'me'}, leaderId:'me', canEditCompletion:true,
      peers:[{id:'peer',nick:'测试队员'}], questGrants:{peer:{rows:[{id:'task'}]}}};
    const task = {name:'护送队友到达撤离点', objectives:[{id:'goal', text:'前往指定区域并幸存撤离'}]};
    bindLeaderQuests({dialog, buttons:[], getRoom:()=>room, getTask:()=>task}).open('task');
  })()`);
  try {
    await measure(820, 650, ['[data-verify="team"] summary', '[data-verify="leader"]', '[data-verify="leader"] .leader-objective']);
  } finally {
    await run(`document.querySelectorAll('[data-verify="team"], [data-verify="leader"]').forEach(node=>node.remove())`);
  }
  await click('#toolbar-more');
  await click('#btn-about');
  await ready('document.querySelector("#about-dialog").open');
  report.check('直接展示上游与开发记录，两条链接均在折叠区之外', await run(`(() => {
    const origin = document.querySelector('#about-origin');
    return !origin.closest('details') && origin.getBoundingClientRect().bottom <= innerHeight &&
      origin.querySelectorAll('a').length === 2 && origin.innerText.includes('淼图');
  })()`));
  await measure(820, 520, ['#about-dialog', '.about-title', '#about-origin']);
  await click('#about-close');
  await run(`(() => {
    const el = s => document.querySelector(s);
    if (el('#quest-panel').classList.contains('collapsed')) el('#quest-edge').click();
    if (!el('#quest-search-all').checked) el('#quest-search-all').click();
    el('#quest-q').value = '同事';
    el('#quest-q').dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  const row = `document.querySelector('.quest-row[data-task-id="' + __quest.dump.tasks.find(t => t.name === '同事').id + '"]')`;
  await ready(`!!${row}`);
  report.check('同事在展开前提示同局要求', await run(`${row}.querySelector('.qbadge.same-raid')?.textContent === '同局完成'`));
  await run(`if (!${row}.querySelector('.quest-detail')) ${row}.querySelector('.quest-row-name').click()`);
  await ready(`!!${row}.querySelector('.quest-obj-prerequisite.same-raid')`);
  report.check('同事须在同一局到齐三处，提前勾选撤离时可见原因', await run(`(() => {
    const detail = ${row}.querySelector('.quest-detail');
    const note = detail.querySelector('.quest-obj-prerequisite.same-raid').textContent;
    return ['同一局', '疗养院', '码头', '别墅', '幸存撤离'].every(text => note.includes(text)) &&
      detail.querySelector('.quest-obj-complete:disabled')?.closest('label')?.textContent.includes('先完成本局必选目标');
  })()`));
  await run(`(() => {
    const input = document.querySelector('#quest-q');
    input.value = '背景调查';
    input.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
  const watch = row.replace('同事', '背景调查');
  await ready(`!!${watch}?.querySelector('.quest-detail-btn')`);
  await run(`${watch}.querySelector('.quest-detail-btn').click()`);
  const photos = `document.querySelectorAll('#info-card img[data-shot].lightbox-trigger')`;
  await ready(`${photos}.length >= 3`);
  await run(`${photos}[1].click()`);
  await ready(`document.querySelector('#shot-viewer').open && document.querySelector('#shot-viewer-img').naturalWidth > 0`);
  await click('.shot-viewer-next');
  report.check('任务攻略从选中的图开始翻页', await run(`document.querySelector('#shot-viewer-img').src === ${photos}[2].src &&
    document.querySelector('.shot-viewer-counter').textContent.startsWith('3 / ')`));
  await run(`window.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft'}))`);
  report.check('方向键退回上一张，任务详情保持打开', await run(`document.querySelector('#shot-viewer-img').src === ${photos}[1].src`));
  await click('#shot-viewer-close');
  // 点位详情走另一条渲染路径。用同一组本地素材验证不会串进旁边的任务图集。
  try {
    await run(`(async () => {
      const {appendWikiDetails, createReferenceLightbox} = await import('./common/phase6-map-ui.js');
      const card = document.createElement('div');
      card.id = 'verify-location-gallery';
      document.body.append(card);
      const dialog = document.createElement('dialog');
      const img = document.createElement('img'), text = document.createElement('span'), close = document.createElement('button');
      dialog.append(img,text,close);
      card.append(dialog);
      const viewer = createReferenceLightbox(dialog,img,text,close,window);
      appendWikiDetails(card, {images: Array.from(${photos}).slice(0,2).map(img=>img.src)}, null, viewer.open);
      card.querySelector('.wiki-details-image').click();
    })()`);
    await click('#verify-location-gallery .shot-viewer-prev');
    report.check('点位配图只在当前组内循环', await run(`document.querySelector('#verify-location-gallery dialog img').src === ${photos}[1].src &&
      document.querySelector('#verify-location-gallery .shot-viewer-counter').textContent === '2 / 2'`));
  } finally {
    await run(`document.querySelector('#verify-location-gallery dialog')?.close();document.querySelector('#verify-location-gallery')?.remove()`);
  }
}

verify().catch(e => report.check('运行验收', false, e.stack)).finally(() => report.finish());
