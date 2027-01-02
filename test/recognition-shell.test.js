const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { RECOGNITION_TABS, recognitionState, footerActions, leaveGuard, mountRecognitionShell } =
  require('../renderer/common/recognition-shell.js');
const html = fs.readFileSync('renderer/map.html', 'utf8');

test('核对提示刷新保留可用按钮键盘焦点，不抢占其他输入', () => {
  const doc = { activeElement: null, createElement: () => ({
    dataset: {}, children: [], setAttribute() {}, addEventListener() {},
    focus() { doc.activeElement = this; },
    append(node) { this.children.push(node); }, prepend(node) { this.children.unshift(node); },
    replaceChildren(...nodes) {
      if (this.children.includes(doc.activeElement)) doc.activeElement = null;
      for (const node of nodes) node.parentElement = this;
      this.children = nodes;
    },
  }) };
  const nodes = new Map();
  const dialog = { open: true, ownerDocument: doc, querySelectorAll: () => [], querySelector(key) {
    if (!nodes.has(key)) nodes.set(key, doc.createElement());
    return nodes.get(key);
  } };
  const render = mountRecognitionShell(dialog, {}, () => ({ classList: { toggle() {} } }));
  const update = reviewHint => render('task', 'task', 'review', { reviewHint });
  update('第一条');
  const footer = nodes.get('.qs-actions');
  footer.children[1].focus();
  update('第二条');
  assert.equal(doc.activeElement, footer.children[1]);
  assert.equal(doc.activeElement.dataset.action, 'close');
  const external = doc.createElement();
  external.focus();
  update('第三条');
  assert.equal(doc.activeElement, external);
});

test('既有验收脚本通过共享底栏和卡片定位，保持可执行语法', () => {
  const scripts = ['prestige-resources', 'quest-shot-modes', 'settings-live'].map(name => {
    const source = fs.readFileSync('tools/verify-' + name + '.js', 'utf8');
    new (require('node:vm').Script)(source);
    return source;
  }).join('\n');
  const ids = new Set(['collecting', 'review'].flatMap(stage => footerActions('story', stage, { count: 1 }).map(a => a.id)));
  for (const id of ids) assert.ok(scripts.includes('.qs-actions [data-action=' + id + ']'));
  assert.match(scripts, /\.facility-tile/);
  assert.match(scripts, /\.trader-tile/);
  assert.doesNotMatch(scripts, /#qs-(ok|cancel|lead-|import)|\.compact-trader|\.hl-stepper|#set-hideout-levels select/);
});

test('注册表生成全部面板入口，仅挂载一次浮条，底栏无遗留按钮', () => {
  assert.deepEqual(Object.keys(RECOGNITION_TABS), ['auto', 'task', 'story', 'hideout', 'stash', 'handover', 'traders']);
  assert.equal(RECOGNITION_TABS.story.queue, RECOGNITION_TABS.task.queue);
  assert.doesNotMatch(html, /id="(?:qs-ok|qs-cancel|trader-shot-run|stash-shot-confirm)"/);
  assert.equal(html.match(/class="qs-actions"/g).length, 1);
  const el = () => ({ dataset: {}, children: [], setAttribute() {}, addEventListener() {},
    append(node) { this.children.push(node); }, replaceChildren(...nodes) { this.children = nodes; } });
  const nodes = new Map();
  const dialog = { ownerDocument: { createElement: el }, querySelectorAll: () => [], querySelector(key) {
    if (!nodes.has(key)) nodes.set(key, el());
    return nodes.get(key);
  } };
  let bars = 0, deferred;
  const render = mountRecognitionShell(dialog, {}, () => {
    bars++;
    return { classList: { toggle(name, value) { assert.equal(name, 'scan-deferred'); deferred = value; } } };
  });
  assert.equal(bars, 1);
  dialog.open = true;
  for (const mode of ['character', 'trader']) {
    render('task', mode, 'collecting', { showOperations:true });
    const lines = nodes.get('.qs-lead').textContent.split('\n');
    assert.equal(lines.length, 2);
    assert.match(lines[1], /行动任务.*逐个展开.*商人.*倒计时/);
    render('task', mode, 'collecting', { showOperations:false });
    assert.doesNotMatch(nodes.get('.qs-lead').textContent, /日常、周常/);
  }
  render('auto', 'auto', 'collecting', { files: 2, live: true });
  assert.equal(nodes.get('#qs-live-option').hidden, false);
  assert.equal(nodes.get('.qs-actions').children.at(-1).textContent, '结束收集并核对');
  assert.equal(footerActions('auto', 'collecting', { files: 0, live: true }).at(-1).disabled, true);
  assert.equal(footerActions('auto', 'collecting', { files: 2, live: false }).at(-1).label, '开始识别');
  render('auto', 'auto', 'recognizing', { files: 2, live: true, busy: true });
  assert.equal(nodes.get('#qs-live-option').hidden, true);
  assert.equal(nodes.get('#qs-live').disabled, true);
  render('stash', 'stash', 'collecting', { files: 0, collected: 2 });
  assert.equal(nodes.get('#qs-live-option').hidden, false);
  assert.equal(deferred, true);
  render('stash', 'stash', 'collecting', { files: 0, collected: 0 });
  assert.equal(deferred, false);
  assert.deepEqual(nodes.get('.qs-tabs').children.map(n => n.dataset.qsTab), Object.keys(RECOGNITION_TABS));
  for (const tab of Object.keys(RECOGNITION_TABS)) {
    render(tab, tab, 'collecting', { files: 1, live: true });
    assert.equal(nodes.get('#qs-live-option').hidden, false);
    assert.equal(nodes.get('.qs-actions').children.at(-1).textContent, '结束收集并核对');
    assert.equal(footerActions(tab, 'collecting', { files: 0, live: true }).at(-1).disabled, true);
    assert.equal(footerActions(tab, 'collecting', { files: 1, live: false }).at(-1).label, '开始识别');
    assert.equal(deferred, true);
    assert.equal(nodes.get('.qs-lead').textContent.split('\n').length, 2);
    assert.deepEqual(nodes.get('.qs-actions').children.map(n => n.dataset.action), ['import', 'close', 'background', 'scan']);
    render(tab, tab, 'review', { count: 1 });
    assert.equal(deferred, true);
    assert.deepEqual(nodes.get('.qs-actions').children.map(n => n.dataset.action), ['close', 'apply']);
    render(tab, tab, 'applied', {});
    assert.equal(deferred, true);
    assert.deepEqual(nodes.get('.qs-actions').children.map(n => n.textContent),
      RECOGNITION_TABS[tab].undo ? ['撤销', '清空结果', '完成'] : ['清空结果', '完成']);
    dialog.open = false;
    render(tab, tab, 'idle', {});
    assert.equal(deferred, false);
    dialog.open = true;
  }
});

for (const [tab, meta] of Object.entries(RECOGNITION_TABS)) {
  test(tab + ' 元数据、状态底栏和避让守卫', () => {
    assert.ok(meta.label && meta.apply && html.includes('id="' + meta.panel + '"'));
    assert.ok(meta.queue === null || ['task', 'hideout', 'stash'].includes(meta.queue));
    assert.equal(meta.guide.length, 2);
    assert.match(meta.guide[0], /游戏截图键.*导入截图/);
    const states = {
      idle: ['close', 'start'], collecting: ['import', 'close', 'background', 'scan'], recognizing: ['close'],
      review: ['close', 'apply'], applied: meta.undo ? ['undo', 'clear', 'close'] : ['clear', 'close'],
    };
    for (const [stage, ids] of Object.entries(states)) {
      const actions = footerActions(tab, stage, { count: 2 });
      assert.deepEqual(actions.map(a => a.id), ids);
      assert.equal(new Set(actions.map(a => a.label)).size, actions.length);
      assert.ok(footerActions(tab, stage, { busy: true }).every(a => a.disabled));
      for (const intent of ['switch', 'close', 'background', 'clear']) {
        assert.equal(leaveGuard(stage, intent, { busy: true }), 'block');
        assert.equal(leaveGuard(stage, intent, { switching: true }), 'block');
        const blocked = intent === 'clear' ? stage !== 'applied' :
          (stage === 'review' && intent !== 'close') || (stage === 'applied' && intent === 'background');
        assert.equal(leaveGuard(stage, intent), blocked ? 'block' : 'allow');
      }
    }
    assert.ok(footerActions(tab, 'collecting', { files: 0 }).at(-1).disabled);
    const background = options => footerActions(tab, 'collecting', options).find(a => a.id === 'background');
    assert.ok(background({ files: 0 }).disabled);
    assert.equal(background({ files: 1 }).disabled, false);
    const running = { busy: true, canMinimize: true };
    assert.deepEqual(footerActions(tab, 'recognizing', running), [{id:'background',label:'转到后台',disabled:false}]);
    for (const state of Object.keys(states)) {
      assert.equal(leaveGuard(state, 'minimize', running), state === 'recognizing' ? 'allow' : 'block');
      assert.equal(leaveGuard(state, 'minimize', { ...running, switching: true }), 'block');
      assert.equal(leaveGuard(state, 'minimize', { busy: true }), 'block');
    }
    assert.ok(footerActions(tab, 'review', { count: 1, canApply: false }).at(-1).disabled);
    const locate = { count: 1, canApply: false, canLocate: true };
    assert.equal(footerActions(tab, 'review', locate).at(-1).disabled, tab !== 'auto');
    assert.ok(footerActions(tab, 'review', { ...locate, busy: true }).at(-1).disabled);
  });
}

test('后台作业不会覆盖当前核对，剧情无勾选只显示关闭', () => {
  assert.deepEqual(footerActions('stash', 'recognizing', {ready:true}).map(a=>a.id),['restart','close','review']);
  assert.ok(footerActions('stash', 'recognizing', {ready:true,busy:true}).every(a=>a.disabled));
  const sequence = [{}, { capturing: true }, { pending: true }, { stage: 'review', pending: true }, { stage: 'applied' }];
  assert.deepEqual(sequence.map(recognitionState), ['idle', 'collecting', 'recognizing', 'review', 'applied']);
  assert.equal(recognitionState({ stage: 'recognizing', pending: false }), 'idle');
  for (const intent of ['switch', 'close']) assert.equal(leaveGuard('collecting', intent, { files: 1 }), 'confirm');
  assert.equal(leaveGuard('collecting', 'background', { files: 1 }), 'block');
  assert.deepEqual(footerActions('story', 'review', { count: 0 }).map(a => a.label), ['关闭']);
});
