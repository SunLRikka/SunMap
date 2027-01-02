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
}

verify().catch(e => report.check('运行验收', false, e.stack)).finally(() => report.finish());
