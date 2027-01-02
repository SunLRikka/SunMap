'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');

// 在内存里挂载真实任务列表，避免触碰游戏截图和当前用户的 localStorage。
class Element {
  children = [];
  dataset = {};
  className = '';
  textContent = '';
  classList = {
    contains: name => this.className.split(' ').includes(name),
    toggle: (name, on) => {
      const names = new Set(this.className.split(' '));
      if (on) names.add(name); else names.delete(name);
      this.className = [...names].join(' ');
    },
  };
  append(...nodes) { this.children.push(...nodes); }
  add(node) { this.append(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(type, fn) { this['on' + type] = fn; }
  get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); }
  click() { if (!this.disabled) this.onclick({ stopPropagation() {} }); }
  edit(value) { this.value = String(value); this.onchange(); }
  querySelectorAll(selector) {
    return this.children.flatMap(node => node instanceof Element
      ? [...(node.classList.contains(selector.slice(1)) ? [node] : []), ...node.querySelectorAll(selector)] : []);
  }
  first(cls) { return this.querySelectorAll('.' + cls)[0]; }
}

async function mount(t) {
  const { mountOperations } = await import('../renderer/common/operation-tasks.js');
  const host = new Element(), ui = {}, saved = new Map(), state = {};
  const store = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const env = { document: { createElement: () => new Element() }, Option: Element,
    window: { addEventListener() {} }, localStorage: store, setInterval() {},
    setTimeout(callback) { state.expire = callback; } };
  for (const [name, value] of Object.entries(env)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else delete globalThis[name]; });
  }
  const dump = { items: { item: '绷带' }, maps: { woods: { name: '森林' } },
    traders: [{ id: 't', name: '俄商' }, { id: 'f', name: '黑商', slug: 'fence' }] };
  const hooks = {
    prestige: () => state.prestige,
    filters: () => ui, dump: () => dump, detail: row => { state.opened = row; },
    logCompletions: mode => ui.logSync === false ? [] : state.logs?.[mode],
    needs: (_, rows) => { state.needs = rows; }, item: id => { state.item = id; }, goto: id => { state.map = id; },
  };
  const open = () => mountOperations(host, () => state.mode || 'pve', () => {}, hooks);
  const desk = open(), now = Date.now();
  const daily = { kind: 'daily', title: '寻物', trader: '俄商', location: '任意地点', takenAt: now,
    expiresAt: now + 3600000, goal: '上交在战局中找到的物品：绷带 1/3\n上交物品：绷带' };
  const weekly = { ...daily, kind: 'weekly', title: '歼灭', location: '森林', trader: '黑商',
    expiresAt: now + 2 * 86400000, goal: '消灭目标：Scav：从高于50米的距离 0/3' };
  desk.apply([weekly, daily, { ...daily, takenAt: now - 5000, expiresAt: now - 100, title: '已过期' }]);
  const rows = () => JSON.parse(saved.get('sunmap.operations.v1.pve'));
  return { host, desk, state, rows, ui, open };
}

test('行动上限按当前档转生和黑商身份区分，跨模式、搜索、完成和超额录入不影响限额', async t => {
  const {operationLimits,operationSlots} = await import('../renderer/common/operation-tasks.js');
  const {desk,host,ui,state,rows}=await mount(t);
  for (const mode of ['regular','pvps']) assert.deepEqual(operationLimits(mode,2),{daily:3,weekly:1,scav:1});
  assert.deepEqual(operationLimits('pve',1),{daily:3,weekly:1,scav:1});
  assert.deepEqual(operationLimits('pve',2),{daily:4,weekly:2,scav:1});
  const row=rows().find(r=>r.kind==='daily');
  const sample = [row,{...row,done:true},{...row,trader:'Fence'},{...row,kind:'weekly'},{...row,expiresAt:100}];
  assert.deepEqual(operationSlots(sample,'pve',4,101).used,{daily:2,scav:1,weekly:1});
  state.prestige=2;
  ui.query='筛选不改变上限';
  desk.apply(Array.from({length:4},(_,i)=>({...row,goal:'消灭目标'+i})));
  assert.equal(host.first('op-limits').children[0].children[0].textContent,'5/4');
  assert.equal(rows().filter(r=>r.kind==='daily').length,5);
});

test('行动统计只读当前模式的进行中任务，不受搜索影响，按任务而非目标计数', async t => {
  const { desk, host, ui, rows, state } = await mount(t);
  const daily = rows().find(row => row.kind === 'daily');
  const active = () => desk.activeForCounts();
  assert.deepEqual(active(), [{map:'woods',anyMap:false,role:'scav'}, {map:undefined,anyMap:true,role:'pmc'}]);
  ui.query = '没有匹配行';
  desk.refresh();
  assert.equal(active().length, 2);
  ui.query = '';
  desk.skipAll();
  assert.deepEqual(active(), []);
  desk.restore();
  host.first('quest-pause').click();
  assert.deepEqual(active().map(r => r.role), ['scav']);
  host.first('quest-pause').click();
  state.mode = 'regular';
  assert.deepEqual(active(), []);
  state.mode = 'pve';
  t.mock.method(Date, 'now', () => daily.expiresAt);
  assert.deepEqual(active().map(r => r.map), ['woods']);
});

test('日常和周常按周期折叠，搜索、商人、地图及我已接筛选不混淆个人与队友进度', async t => {
  const { host, desk, ui, state } = await mount(t);
  assert.deepEqual(host.querySelectorAll('.op-group').map(g => g.dataset.kind), ['daily', 'weekly']);
  assert.equal(host.querySelectorAll('.op-card').length, 2);
  const group = host.first('op-group');
  group.first('quest-trader-head').click();
  assert.ok(group.classList.contains('collapsed'));
  group.first('quest-trader-head').click();
  Object.assign(ui, { peerCheckedOnly: true, checkedOnly: true, trader: 't', mapOnly: true, mapId: 'other' });
  desk.refresh();
  assert.equal(host.querySelectorAll('.op-card').length, 0);
  Object.assign(ui, { peerCheckedOnly:false, checkedOnly:false, eitherCheckedOnly:true });
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '寻物');
  Object.assign(ui, { trader: '', locationOnly: true, mapId: 'woods' });
  desk.refresh();
  assert.equal(host.querySelectorAll('.op-card').length, 1);
  assert.match(host.first('quest-row-sub').textContent, /击杀 Scav.*50 米外/);
  host.first('quest-obj-go').click();
  assert.equal(state.map, 'woods');
  Object.assign(ui, { query: '绷带', searchAll: true });
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '寻物');
  assert.equal(host.querySelectorAll('.op-card').length, 1);
});

test('行动任务按周期、地图、商人或不分组，单组并入标题，切换后保留分组', async t => {
  const {host, ui, desk, open} = await mount(t);
  const groups = () => host.querySelectorAll('.op-group').map(g=>g.dataset.kind);
  host.first('op-group-by').edit('trader');
  assert.deepEqual(groups(),['俄商','黑商']);
  host.first('op-group-by').edit('map');
  assert.deepEqual(groups(),['任意地点','森林']);
  host.first('op-group-by').edit('none');
  assert.equal(host.first('quest-trader-head'),undefined);
  assert.equal(host.querySelectorAll('.op-card').length,2);
  open();
  assert.equal(host.first('op-group-by').value,'none');
  ui.query = '寻物';
  desk.refresh();
  host.first('op-group-by').edit('kind');
  assert.match(host.first('op-collapse').textContent,/行动任务 · 日常任务/);
  assert.equal(host.first('quest-trader-head'),undefined);
  assert.ok(host.first('op-quota').first('op-limits'));
});

test('标题行内展开，详情交给右侧，增减、直接输入和补数量分别保存并刷新物资需求', async t => {
  const { host, state, rows, open } = await mount(t);
  const detail = () => host.first('op-detail');
  host.first('op-details').click();
  assert.equal(state.opened.title, '寻物');
  assert.equal(detail().hidden, true);
  host.first('op-inline').click();
  assert.equal(detail().hidden, false);
  for (const view of [detail(),host.first('quest-row-sub')]) {
    assert.equal(view.first('quest-item-link').dataset.itemCopy, '绷带');
    assert.equal(view.first('op-item-icon').dataset.itemDetail, 'item');
    assert.equal(view.querySelectorAll('.op-item-fir').length, 1);
  }
  assert.equal(state.needs[0].remaining, 2);
  detail().querySelectorAll('.qi-adjust')[1].click();
  assert.equal(state.needs[0].remaining, 1);
  assert.equal(detail().hidden, false);
  detail().first('qi-adjust').click();
  assert.equal(state.needs[0].remaining, 2);
  for (const bad of ['', -1, 4, 1.5]) {
    detail().first('op-current').edit(bad);
    assert.equal(detail().first('op-current').value, '1');
  }
  detail().first('op-current').edit(3);
  assert.deepEqual(state.needs.map(n=>n.remaining), [1]);
  assert.ok(detail().querySelectorAll('.qi-adjust')[1].disabled);
  assert.ok(!detail().querySelectorAll('.op-current')[1].disabled);
  assert.equal(detail().querySelectorAll('.op-target')[1].value,'1');
  detail().querySelectorAll('.op-target')[1].edit(4);
  detail().querySelectorAll('.op-current')[1].edit(2);
  assert.equal(state.needs[0].remaining, 2);
  assert.equal(state.needs[0].fir, false);
  const daily = rows().find(row => row.kind === 'daily');
  assert.match(daily.goal, /绷带 3\/3\n上交物品：绷带 2\/4$/);
  open();
  assert.equal(detail().first('op-goal').textContent, daily.originalGoal);
  assert.deepEqual(detail().querySelectorAll('.op-current').map(input => input.value), ['3', '2']);
});

test('行动子目标可单独完成、撤回和重拍，旧图不覆盖手改，其他目标和任务状态保持独立', async t => {
  const { host, state, desk, rows } = await mount(t);
  const row = () => rows().find(r => r.kind === 'daily');
  const initial = row();
  const subgoal = () => host.first('op-detail').first('quest-obj-complete');
  host.first('op-inline').click();
  assert.equal(subgoal().checked, false);
  assert.equal(host.first('op-detail').querySelectorAll('.quest-obj-complete')[1].disabled, false);
  subgoal().checked = true;
  subgoal().onchange();
  assert.ok(subgoal().checked);
  assert.equal(row().done, false);
  assert.equal(row().goal, initial.goal.replace('1/3', '3/3'));
  assert.deepEqual(state.needs.map(n=>n.remaining), [1]);
  desk.apply([{ ...initial, takenAt:row().progressAt[0] - 1 }]);
  assert.ok(subgoal().checked);
  assert.equal(row().goal, initial.goal.replace('1/3', '3/3'));
  subgoal().checked = false;
  subgoal().onchange();
  assert.equal(state.needs[0].remaining, 3);
  desk.apply([{ ...initial, takenAt:row().progressAt[0] + 1 }]);
  assert.equal(row().goal, initial.goal);
  assert.equal(state.needs[0].remaining, 2);
  assert.equal(row().done, false);
});

test('取消勾选不等于完成，已完成可恢复，切换筛选不会误改另一条任务', async t => {
  const { host, desk, rows, ui, state } = await mount(t);
  const daily = () => rows().find(row => row.kind === 'daily');
  const box = host.first('quest-check-hit').children[0];
  box.checked = false;
  box.onchange();
  assert.equal(daily().checked, false);
  assert.equal(daily().done, false);
  ui.checkedOnly = true;
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '歼灭');
  ui.checkedOnly = false;
  desk.refresh();
  host.first('quest-row-done').click();
  assert.equal(daily().done, true);
  assert.equal(host.first('op-inline').textContent, '歼灭');
  assert.deepEqual(state.needs, []);
  ui.showDone = true;
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '寻物');
  host.first('quest-row-done').click();
  assert.equal(daily().done, false);
  assert.equal(host.querySelectorAll('.op-card').length, 0);
});

test('本局参与和暂停多局保留在各自范围，详情卡可编辑，旧卡不能覆盖更新后的记录', async t => {
  const { host, desk, rows, ui, state, open } = await mount(t);
  host.first('op-details').click();
  const side = desk.detailFor(state.opened);
  side.first('op-current').edit(2);
  assert.equal(host.first('op-current').value, '2');
  side.first('op-current').edit(3);
  assert.equal(state.needs[0].remaining, 1);
  assert.equal(desk.detailFor(state.opened), null);
  const check = host.first('quest-task-skip');
  check.checked = false;
  check.onchange();
  ui.inactiveOnly = true;
  desk.refresh();
  assert.equal(host.querySelectorAll('.op-card').length, 1);
  assert.equal(host.first('op-inline').textContent, '寻物');
  desk.restore();
  assert.equal(host.querySelectorAll('.op-card').length, 0);
  ui.inactiveOnly = false;
  desk.refresh();
  host.first('quest-pause').click();
  assert.ok(rows().find(row => row.kind === 'daily').paused);
  open();
  assert.equal(host.first('quest-task-skip').checked, false);
  host.first('quest-pause').click();
  assert.equal(host.first('quest-task-skip').checked, true);
});

test('已完成日常到期后从列表和存档中移除，不影响尚未到期的周常', async t => {
  const { host, desk, rows, ui, state } = await mount(t);
  const deadline = rows().find(row => row.kind === 'daily').expiresAt;
  host.first('quest-row-done').click();
  ui.showDone = true;
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '寻物');
  t.mock.method(Date, 'now', () => deadline);
  state.expire();
  assert.equal(host.querySelectorAll('.op-card').length, 0);
  assert.deepEqual(rows().map(row => row.kind), ['weekly']);
  ui.showDone = false;
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '歼灭');
});

test('被筛选隐藏的日常也在到期边界释放物资需求，重新加载不再出现', async t => {
  const { desk, host, ui, rows, state, open } = await mount(t);
  const daily = rows().find(row => row.kind === 'daily');
  ui.trader = 'f';
  desk.refresh();
  assert.equal(host.first('op-inline').textContent, '歼灭');
  assert.equal(state.needs[0].remaining, 2);
  t.mock.method(Date, 'now', () => daily.expiresAt);
  state.expire();
  assert.deepEqual(state.needs, []);
  ui.trader = '';
  open();
  assert.deepEqual(host.querySelectorAll('.op-inline').map(node => node.textContent), ['歼灭']);
});

test('行动日志只提示同模式、同商人且在截图之后的完成时间，开关和重拍立即生效', async t => {
  const { host,desk,state,rows,ui } = await mount(t);
  const row=rows().find(r=>r.kind==='daily');
  const now=row.takenAt+60000, event={id:'one',traderId:'t',at:now-2000};
  t.mock.method(Date,'now',()=>now);
  state.logs={regular:[event],pve:[{...event,at:row.takenAt},{...event,id:'no',traderId:'unknown'}]};
  const prompt=()=>host.first('op-log-confirm');
  desk.syncLog();
  assert.equal(prompt(),undefined);
  state.logs.pve=[event];
  desk.syncLog();
  assert.match(host.first('op-log-time').textContent,/完成时间 .*\d\d:\d\d:\d\d/);
  assert.equal(prompt().textContent,'标记本任务完成');
  assert.match(host.first('op-log-review').children[1].textContent,/没有注明任务名称.*无法确定可忽略/);
  assert.deepEqual(rows().map(r=>r.done),[false,false]);
  const stale=prompt();
  ui.logSync=false;
  desk.syncLog();
  stale.click();
  assert.equal(prompt(),undefined);
  assert.equal(state.needs[0].remaining,2);
  ui.logSync=true;
  desk.syncLog();
  assert.ok(prompt());
  desk.apply([{...row,takenAt:now}]);
  assert.equal(prompt(),undefined);
  state.mode='regular';
  desk.sync();
  assert.equal(prompt(),undefined);
  desk.apply([row]);
  assert.ok(prompt());
});

test('接取与完成通知仅自动同步时间窗内唯一一行，恢复和回扫不会重复勾选', async t => {
  const {host,desk,state,rows,ui,open} = await mount(t);
  const daily = rows().find(r=>r.kind==='daily'), now=daily.takenAt+10000;
  t.mock.method(Date,'now',()=>now);
  const event = {id:'template.instance1', traderId:'t', startedAt:daily.takenAt-3000, at:now-1000};
  state.logs={regular:[event],pve:[]};
  desk.syncLog();
  assert.equal(rows().some(r=>r.done),false);
  ui.logSync=false;
  state.logs.pve=[event];
  desk.syncLog();
  assert.equal(rows().some(r=>r.done),false);
  ui.logSync=true;
  desk.syncLog();
  assert.deepEqual(rows().filter(r=>r.done).map(r=>r.title),[daily.title]);
  assert.equal(state.needs.length,0);
  assert.equal(host.first('op-log-confirm'),undefined);
  ui.showDone=true;
  desk.refresh();
  host.first('quest-row-done').click();
  open();
  assert.equal(rows().some(r=>r.done),false);
  assert.equal(state.needs[0].remaining,2);
  assert.deepEqual(JSON.parse(localStorage.getItem('sunmap.operations.v1.pve.claimed')),[[event.id,event.at]]);
});

test('旧模板凭据只拦截原通知，先收到另一轮日志再导入对应截图也可自动确认', async t => {
  const {desk,state,rows} = await mount(t);
  const daily = rows().find(r=>r.kind==='daily'), now=daily.takenAt+60000;
  t.mock.method(Date,'now',()=>now);
  const first = {id:'template.first', traderId:'t', startedAt:daily.takenAt-3000, at:daily.takenAt+1000};
  const next = {id:'template.next', traderId:'t', startedAt:now-10000, at:now-1000};
  localStorage.setItem('sunmap.operations.v1.pve.claimed',JSON.stringify([['template',first.at]]));
  state.logs={pve:[first,next]};
  desk.syncLog();
  assert.equal(rows().some(r=>r.done),false);
  desk.apply([{...daily,takenAt:now-5000,title:'第二轮',expiresAt:now+7200000}]);
  assert.deepEqual(rows().filter(r=>r.done).map(r=>r.title),['第二轮']);
});

test('接取超出本周期、多通知、同商人多行或隐藏的周常均不自动勾选', async t => {
  const {host,desk,state,rows,ui} = await mount(t);
  const daily = rows().find(r=>r.kind==='daily'), now=daily.takenAt+10000;
  t.mock.method(Date,'now',()=>now);
  const event={id:'one',traderId:'t',startedAt:daily.takenAt-1000,at:now-5000};
  state.logs={pve:[{...event,startedAt:daily.expiresAt-86400001}]};
  desk.syncLog();
  assert.ok(host.first('op-log-confirm'));
  state.logs.pve=[event,{...event,id:'two',at:now-1000}];
  desk.syncLog();
  assert.ok(host.first('op-log-pick'));
  desk.apply([{...daily,title:'同商人周常',kind:'weekly',goal:'上交物品：绷带 0/1'}]);
  ui.query='寻物';
  state.logs.pve=[event];
  desk.syncLog();
  assert.match(host.first('op-log-time').textContent,/可能对应 2 项任务/);
  assert.equal(rows().some(r=>r.done),false);
});

test('同一条通知有多个候选时提示核对，任何筛选、恢复、重开或旧按钮都不能重复使用', async t => {
  const { host,desk,state,rows,ui,open } = await mount(t);
  const daily=rows().find(r=>r.kind==='daily'), now=daily.takenAt+10000;
  t.mock.method(Date,'now',()=>now);
  desk.apply([{...daily,title:'上交物品',kind:'weekly',goal:'上交物品：绷带 0/1'}]);
  state.logs={pve:[{id:'one',traderId:'t',at:now-5000}]};
  desk.syncLog();
  const prompts=()=>host.querySelectorAll('.op-log-confirm');
  assert.equal(prompts().length,2);
  const stale=prompts()[1];
  ui.query='寻物';
  desk.refresh();
  assert.equal(prompts().length,1);
  assert.match(host.first('op-log-time').textContent,/可能对应 2 项任务/);
  prompts()[0].click();
  stale.click();
  assert.deepEqual(rows().filter(r=>r.done).map(r=>r.title),['寻物']);
  ui.query='';
  ui.showDone=true;
  desk.refresh();
  host.first('quest-row-done').click();
  assert.equal(rows().some(r=>r.done),false);
  ui.showDone=false;
  open();
  assert.equal(prompts().length,0);
});

test('多条可选通知须选定时间后才允许确认，到期和跨窗口确认使旧按钮失效', async t => {
  const { host,desk,state,rows,open } = await mount(t);
  const daily=rows().find(r=>r.kind==='daily'), now=daily.takenAt+10000;
  t.mock.method(Date,'now',()=>now);
  state.logs={pve:[{id:'one',traderId:'t',at:now-5000},{id:'two',traderId:'t',at:now-1000}]};
  desk.syncLog();
  const old=host.first('op-log-confirm');
  assert.ok(old.disabled);
  host.first('op-log-pick').edit('two');
  assert.equal(old.disabled,false);
  open();
  host.first('op-log-pick').edit('one');
  host.first('op-log-confirm').click();
  old.click();
  assert.deepEqual(rows().filter(r=>r.done).map(r=>r.title),['寻物']);
  assert.deepEqual(JSON.parse(localStorage.getItem('sunmap.operations.v1.pve.claimed')),[['one',now-5000]]);
  t.mock.method(Date,'now',()=>daily.expiresAt);
  desk.sync(true);
  assert.equal(host.first('op-log-confirm'),undefined);
});
