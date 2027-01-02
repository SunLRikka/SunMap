'use strict';

// 仅在 verify-all 的独立配置中操作筛选，避免改变玩家当前的任务视图。
const { evaluate, waitFor, waitForTarget } = require('./lib/cdp');
const { createReport } = require('./lib/suite');
const report = createReport('小队共享筛选');

async function verify() {
  const port = Number(process.argv.find(a => a.startsWith('--port='))?.split('=')[1]);
  if (!port || !process.env.TAKOV_USER_DATA) throw new Error('请使用 node tools/verify-all.js --only=quest-squad');
  const target = await waitForTarget(port, t => t.url.endsWith('/map.html'));
  if (!target) throw new Error('未找到测试窗口');
  const run = expr => evaluate(target.webSocketDebuggerUrl, expr);
  // 启动时可能先画出默认模式，等当前模式的任务到齐后再比较 ID，避免漏项时两次都少算。
  const expected = await run(`(async () => {
    const { tasksForMode } = await import('./common/quest-filter.js');
    const { tasks } = await (await fetch('app://data/quests-dump.json')).json();
    const { gameMode } = await window.api.getState();
    const selected = tasksForMode(tasks, gameMode, await window.api.getConfig());
    return { mode: gameMode, shared: selected.filter(t => t.squadShared).map(t => t.id).sort() };
  })()`);
  if (!await waitFor(() => run(`document.querySelectorAll('#quest-list .quest-row-heading > .quest-squad-badge').length === ${expected.shared.length}`), 20000)) {
    throw new Error(expected.mode + ' 任务列表未就绪或标记数不一致');
  }
  const result = await run(`(() => {
    const get = id => document.getElementById(id);
    const active = id => get(id).classList.contains('active');
    const on = id => { if (!active(id)) get(id).click(); };
    const rows = () => [...get('quest-list').querySelectorAll('.quest-row[data-task-id]')];
    const unique = list => new Set(list.map(r => r.dataset.taskId)).size;
    const hasBadge = r => {
      const badge = r.querySelector('.quest-row-heading > .quest-squad-badge');
      return !badge?.textContent && badge?.title.includes('小队共享') && !!badge.querySelector('svg');
    };
    const sanitary = unique(rows().filter(r => r.querySelector('.quest-row-name')?.textContent.includes('卫生标准')));
    on('qc-peer');
    on('qc-checked');
    const both = active('qc-peer') && active('qc-checked');
    on('qc-squad');
    const shared = rows();
    const alone = active('qc-squad') && !active('qc-peer') && !active('qc-checked');
    const watchman = shared.find(r => r.querySelector('.quest-row-name')?.textContent.includes('愤怒守望者'));
    watchman?.querySelector('.quest-row-name').click();
    const marked = watchman?.querySelectorAll('.quest-detail .quest-squad-badge').length;
    on('qc-checked');
    const mine = !active('qc-squad') && active('qc-checked') && !rows().length;
    on('qc-squad');
    on('qc-peer');
    const peer = !active('qc-squad') && active('qc-peer') && !rows().length;
    return { sanitary, both, alone, actual: shared.map(r => r.dataset.taskId).sort(), onlyShared: shared.every(hasBadge), marked, mine, peer };
  })()`);
  const { check } = report;
  check('「卫生标准」仅有一个任务 ID', result.sanitary === 1, result.sanitary);
  check('可从共同接取切换到独立的共享类型筛选', result.both && result.alone);
  check('未组队也能看到完整的共享清单', result.onlyShared && JSON.stringify(expected.shared) === JSON.stringify(result.actual),
    expected.mode + ' ' + result.actual.length + '/' + expected.shared.length);
  check('愤怒守望者的无坐标击杀目标显示共享标记', result.marked === 1);
  check('可单独切回本人和队友的接取列表', result.mine && result.peer);
}

verify().catch(e => report.check('运行验收', false, e.stack)).finally(() => report.finish());
