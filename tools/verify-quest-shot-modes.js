#!/usr/bin/env node
'use strict';

/**
 * 「截图添任务」两种模式 + 取消张数上限 —— 对着真 UI 点一遍。
 *
 * 用例（用户 2026-11-13）：
 *   1) 弹窗有「角色 → 任务 / 商人 → 任务」两个模式按钮，默认角色模式；
 *   2) 每种模式只显示自己那段说明，商人页写明四种底色 + 右上角文字怎么判；
 *   3) 点模式按钮会重开一轮收集，主进程 quest-shot:state 里的 mode 跟着变；
 *   4) 张数上限真的没了（limit=0，文案里没有"最多 12 张"）；
 *   5) 取消/关闭后收集会话关掉，不留在后台继续吃截图。
 *
 * 用法:
 *   npx electron . --remote-debugging-port=9222
 *   node tools/verify-quest-shot-modes.js [--port=9222]
 */
const { createReport } = require('./lib/suite');

const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}`));
  return a && a.includes('=') ? a.split('=')[1] : d;
};
const PORT = Number(arg('port', 9222));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  if (!r.ok) throw new Error(`CDP /json/list 返回 ${r.status}`);
  return r.json();
}

function cdp(wsUrl, calls) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const results = [];
    ws.onopen = async () => {
      for (const [method, params] of calls) {
        const myId = ++id;
        const p = new Promise((res) => pending.set(myId, res));
        ws.send(JSON.stringify({ id: myId, method, params }));
        results.push(await p);
      }
      ws.close();
      resolve(results.map((m) => {
        const r = m && m.result;
        if (r && r.exceptionDetails) {
          const d = r.exceptionDetails;
          return { __error: (d.exception && (d.exception.description || d.exception.value)) || d.text };
        }
        return r && r.result && 'value' in r.result ? r.result.value : (r && 'result' in r ? r.result.value : m);
      }));
    };
    ws.onerror = (e) => reject(new Error(`ws error ${e.message || ''}`));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
    };
  });
}

const report = createReport('截图添任务两种模式');
const check = report.check;

(async () => {
  const list = await targets();
  const mapTarget = list.find((t) => t.url.endsWith('/map.html'));
  if (!mapTarget) throw new Error('未找到主窗口（用 --remote-debugging-port 启动了吗？）');
  const ws = mapTarget.webSocketDebuggerUrl;
  const ev = (expr) => cdp(ws, [['Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }]]).then((r) => r[0]);

  await ev('location.reload()');
  await sleep(2500);
  const ready = await ev(`(async () => { for (let i = 0; i < 60; i++) {
    if (window.api && document.querySelector('#quest-shot-add') && document.querySelector('#quest-shot-dialog')) return true;
    await new Promise((r) => setTimeout(r, 150));
  } return false; })()`);
  check('主窗口与截图弹窗都加载出来了', ready === true);

  // 通用入口默认自动分类，任务子模式仍然独立记忆。
  await ev(`document.querySelector('#quest-shot-add').click()`);
  await sleep(500);
  check('通用入口默认自动分类', await ev(`document.querySelector(".qs-tab.active")?.dataset.qsTab === "auto"`));
  await ev(`document.querySelector("#qs-tab-task").click()`);
  await sleep(500);
  const init = await ev(`(() => {
    const dlg = document.querySelector('#quest-shot-dialog');
    const modes = [...document.querySelectorAll('.qs-mode')].map((b) => ({ mode: b.dataset.qsMode, active: b.classList.contains('active') }));
    return {
      open: dlg.open,
      modes,
      charLead: document.querySelector('.qs-lead').textContent.includes('角色 → 任务'),
      traderLead: document.querySelector('.qs-lead').textContent.includes('商人 → 任务'),
      grid: (document.querySelector('#qs-grid') || {}).textContent || '',
      allText: document.querySelector('.qs-wrap').textContent,
    };
  })()`);
  check('点「截图添任务」能开弹窗', init.open === true);
  check('两种模式按钮都在，默认是角色模式',
    init.modes.length === 2 && init.modes.some((m) => m.mode === 'character' && m.active) && init.modes.some((m) => m.mode === 'trader'),
    JSON.stringify(init.modes));
  check('默认只显示角色页说明', init.charLead === true && init.traderLead === false);
  check('界面上没有「最多 12 张」', !/最多 12 张/.test(init.allText));
  check('空状态提示提供游戏截图键和手动导入', /游戏截图键.*导入/.test(init.grid), init.grid.trim().slice(0, 40));

  const st0 = await ev(`window.api.questShotState()`);
  check('主进程会话已开，模式=角色，且不限张数',
    st0 && st0.active === true && st0.mode === 'character' && st0.limit === 0,
    JSON.stringify(st0));

  // 切到商人模式
  await ev(`document.querySelector('[data-qs-mode="trader"]').click()`);
  await sleep(500);
  const trader = await ev(`(() => ({
    active: document.querySelector('.qs-mode.active').dataset.qsMode,
    charLead: document.querySelector('.qs-lead').textContent.includes('角色 → 任务'),
    traderLead: document.querySelector('.qs-lead').textContent.includes('商人 → 任务'),
    grid: (document.querySelector('#qs-grid') || {}).textContent || '',
  }))()`);
  const lead = await ev(`(() => { const t = document.querySelector('.qs-lead').textContent;
    return /棕/.test(t) && /蓝/.test(t) && /黑/.test(t) && /白/.test(t) && /右上角/.test(t); })()`);
  check('商人页说明写全了四种底色 + 右上角判断', lead === true);
  const lockLeadText = await ev(`document.querySelector('.qs-lead').textContent`);
  check('只有纯黑算失败，暗红带锁写明跳过',
    /纯黑/.test(lockLeadText) && /暗红带锁跳过/.test(lockLeadText),
    String(lockLeadText).slice(0, 120));
  const st1 = await ev(`window.api.questShotState()`);
  check('切到商人模式：按钮高亮 / 说明换掉 / 已收截图清空',
    trader.active === 'trader' && trader.charLead === false && trader.traderLead === true && st1.files.length === 0,
    `active=${trader.active} files=${st1.files.length}`);
  check('主进程会话模式跟着切成 trader', st1 && st1.active === true && st1.mode === 'trader', JSON.stringify(st1));
  check('空状态提示提供游戏截图键和手动导入', /游戏截图键.*导入/.test(trader.grid), trader.grid.trim().slice(0, 40));

  // 切回角色模式
  await ev(`document.querySelector('[data-qs-mode="character"]').click()`);
  await sleep(400);
  const st2 = await ev(`window.api.questShotState()`);
  check('切回角色模式：主进程会话重新开过一轮',
    st2 && st2.mode === 'character' && st2.active === true, JSON.stringify(st2));

  const liveModes = await ev(`(async () => {
    const { RECOGNITION_TABS } = await import('./common/recognition-shell.js');
    const live = document.querySelector('#qs-live');
    const option = document.querySelector('#qs-live-option');
    const result = [];
    for (const tab of Object.keys(RECOGNITION_TABS)) {
      document.querySelector('#qs-tab-' + tab).click();
      const mode = tab === 'task' ? 'character' : tab;
      for (let i = 0; i < 100; i++) {
        const snapshot = await (tab === 'stash' ? window.api.stashShotState() : window.api.questShotState());
        const scan = document.querySelector('.qs-actions [data-action=scan]');
        const background = document.querySelector('.qs-actions [data-action=background]');
        if (snapshot.mode === mode && snapshot.active && snapshot.live?.total === 0 &&
            live.checked && !live.disabled && option.getClientRects().length > 0 && scan?.disabled && background?.disabled &&
            scan.textContent === '结束收集并核对') {
          result.push(snapshot.id);
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    }
    return new Set(result).size === Object.keys(RECOGNITION_TABS).length;
  })()`);
  check('全部截图页都有实时收集开关，空批次不能核对或后台识别', !!st1.live && liveModes === true);

  // 取消：会话要真的关掉，不然会一直收玩家之后的每一张截图
  await ev(`document.querySelector('.qs-actions [data-action=close]').click()`);
  await sleep(400);
  const closed = await ev(`({ open: document.querySelector('#quest-shot-dialog').open })`);
  const st3 = await ev(`window.api.questShotState()`);
  check('取消能关掉弹窗并停止收集', closed.open === false && st3.active === false, JSON.stringify(st3));

  const board = await ev(`(async () => {
    const original = (await window.api.getConfig()).showOperations;
    try {
      await window.api.setConfig({showOperations:true});
      const selector = '#quest-list #quest-operations:not([hidden])';
      for (let i = 0; i < 40 && !document.querySelector(selector + ' .op-add'); i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const root = document.querySelector(selector);
      if (!root) throw Error('行动任务未挂载到统一任务列表');
      root.querySelector('.op-add').click();
      await new Promise(resolve => setTimeout(resolve, 600));
      const ready = document.querySelector('#quest-shot-dialog').open &&
        document.querySelector('.qs-mode.active')?.dataset.qsMode === 'trader';
      const guide = document.querySelector('.qs-lead').textContent;
      document.querySelector('.qs-actions [data-action=close]').click();
      return { ready, guide: /行动任务/.test(guide), title: root.querySelector('.op-head').textContent };
    } finally {
      await window.api.setConfig({showOperations:original});
      if ((await window.api.getConfig()).showOperations !== original) throw Error('行动任务设置未恢复');
    }
  })()`);
  check('行动任务随任务列表滚动，截图入口直达商人模式',
    board.ready && board.guide && /行动任务/.test(board.title), JSON.stringify(board));

  const demo = await ev(`(async () => {
    const { mountOperations, operationReview } = await import('./common/operation-tasks.js');
    const container = document.createElement('div'), review = document.createElement('div');
    review.hidden = true;
    document.body.append(review);
    const nonce = 'verify-' + crypto.randomUUID();
    let mode = nonce;
    try {
      const desk = mountOperations(container, () => mode, () => {});
      const now = Date.now();
      const sample = { title: '寻物上交', trader: '滑雪者', goal: '上交物资 0/2',
        kind: 'daily', takenAt: now, expiresAt: now + 3600000 };
      const result = { operations: [sample, { ...sample, kind: 'weekly', goal: '上交饮料 0/3', expiresAt: now + 2 * 86400000 }] };
      operationReview(review, result, null, () => {});
      const checked = review.querySelectorAll('.op-review .scan-task-heading > input[type=checkbox]');
      const goal = () => review.querySelector('.scan-op-goal .quest-obj-complete');
      goal().click();
      const progress = review.querySelector('.scan-op-goal progress');
      const marked = goal().checked && progress.value === 2 && progress.max === 2 && checked[0].checked;
      goal().click();
      if (!marked || goal().checked || review.querySelector('.scan-op-goal progress').value !== 0)
        throw Error('子目标勾选、撤销或上交进度与任务选择混淆');
      const editor = review.querySelector('textarea[aria-label="目标和进度"]');
      const longGoal = '上交物资 0/2\\n'.repeat(22) + '50 米外用近战武器击杀 Scav 0/1';
      editor.value = longGoal;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      const empty = container.querySelectorAll('.op-card').length === 0;
      checked[1].click();
      const changes = desk.apply(result.operations);
      const added = container.querySelectorAll('.op-card').length;
      mode += '-other';
      desk.sync();
      const other = container.querySelectorAll('.op-card').length;
      mode = nonce;
      desk.sync();
      const restored = container.querySelectorAll('.op-card').length;
      const complete = editor.maxLength < 0 && container.querySelector('.op-goal')?.textContent === longGoal;
      desk.undo(changes);
      return [empty, checked.length, added, other, restored, complete, container.querySelectorAll('.op-card').length];
    } finally {
      review.remove();
      for (const suffix of ['', '-other']) localStorage.removeItem('sunmap.operations.v1.' + nonce + suffix);
    }
  })()`);
  check('多行目标完整保存、勾选写入、模式隔离、切回与撤销', JSON.stringify(demo) === '[true,2,1,0,1,true,0]', JSON.stringify(demo));

  const operation = await ev(`(async () => {
    const { mountOperations, operationReview } = await import('./common/operation-tasks.js');
    const nonce = 'verify-goals-' + crypto.randomUUID(), key = 'sunmap.operations.v1.' + nonce;
    const now = Date.now(), sample = { kind:'daily', location:'任意地点', takenAt:now, expiresAt:now + 3600000 };
    const host = document.createElement('div'), review = document.createElement('div');
    const dump = {maps:{customs:{name:'海关'}},operationExits:()=>[{id:'dorms',name:'宿舍'}]};
    const list = [
      {...sample, trader:'维和者', title:'歼灭', goal:'💯 田 消灭Scav从高于80米的距离 0/7'},
      {...sample, trader:'俄商', title:'撤离地点', location:'海关', goal:'以幸存状态从地点撤离'},
      {...sample, trader:'黑商', title:'寻物并撤离', goal:'在单场战局中找到指定类别的物品:急救包 0/7\\n携带指定类别的战局内发现物品撤离:急救包'},
    ];
    try {
      const ui = {};
      localStorage.setItem(key, JSON.stringify([list[0]]));
      const desk = mountOperations(host, () => nonce, () => {}, {dump:()=>dump, filters:()=>ui});
      operationReview(review, {operations:list}, null, () => {}, {dump});
      desk.apply(list.slice(1));
      const cards = [...host.querySelectorAll('.op-card')];
      const titles = cards.map(card=>card.querySelector('.quest-row-sub')?.textContent);
      const counts = cards.map(card=>card.querySelector('.op-target')?.value);
      const ok = review.querySelectorAll('.scan-op-goal').length===3 && !!review.querySelector('.quest-squad-badge') &&
        !review.querySelector('[aria-label="指定撤离点"]') && !host.querySelector('[aria-label="指定撤离点"]') &&
        !host.textContent.includes('请补目标数量') && !host.textContent.includes('💯') && host.querySelectorAll('.op-target').length===3;
      ui.squadOnly = true;
      desk.refresh();
      return {ok, titles, counts, shared:host.querySelectorAll('.op-card').length===1 && !!host.querySelector('.quest-squad-badge')};
    } finally {
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) throw Error('行动任务验证档未清理');
    }
  })()`);
  check('行动任务显示共享击杀、默认一次撤离及黑商同局找齐并撤离', operation.ok && operation.shared &&
    operation.titles.some(s=>s.includes('80 米外')) && operation.titles.some(s=>s.includes('单局') && s.includes('幸存撤离')) &&
    operation.counts.sort().join() === '1,7,7', JSON.stringify(operation));

  report.finish();
})().catch((e) => {
  console.error('验收脚本出错:', e.message);
  process.exit(1);
});
