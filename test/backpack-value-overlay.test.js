'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = readFileSync(path.join(__dirname, '../renderer/backpack-value-overlay.js'), 'utf8');
const css = readFileSync(path.join(__dirname, '../renderer/backpack-value-overlay.css'), 'utf8');
const gridScript = readFileSync(path.join(__dirname, '../renderer/backpack-value-grid.js'), 'utf8');
const gridCss = readFileSync(path.join(__dirname, '../renderer/backpack-value-grid.css'), 'utf8');

function element(tagName) {
  return {
    tagName, children: [], dataset: {}, style: {}, hidden: true, textContent: '', events: {},
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this[name] = value; },
    get lastElementChild() { return this.children.at(-1); },
    replaceChildren(fragment) { this.children = [...fragment.children]; },
    addEventListener(name, listener) { this.events[name] = listener; },
  };
}

function setup(code = script, storage = new Map()) {
  const ids = Object.fromEntries(['panel', 'rows', 'scroll', 'empty', 'summary', 'dismiss', 'load-advice',
    'slots-heading', 'advice-heading', 'sort-advice', 'unit-heading', 'total-heading', 'cell-heading', 'sort-unit', 'sort-total', 'sort-cell', 'marks'].map(id => [id, element(id)]));
  for (const id of ['sort-unit', 'sort-total', 'sort-cell', 'sort-advice']) ids[id].append(element('span'));
  ids['cell-heading'].hidden = false;
  const document = { ...element('document'), getElementById: id => ids[id], createElement: element, createDocumentFragment: () => element('fragment') };
  const calls = { dismissals: 0, unsubscribed: false, render: null };
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const window = { ...element('window'), localStorage, AquaDropMark:require('../renderer/common/drop-mark'), api: {
    onBackpackValue(callback) { calls.render = callback; return () => { calls.unsubscribed = true; }; },
    dismissBackpackValue() { calls.dismissals++; },
  } };
  vm.runInNewContext(code, { window, document });
  return { window, document, ids, calls, render: calls.render };
}

test('背包 HUD 安全渲染，未知项沉底并可关闭', () => {
  const { window, document, ids, calls, render } = setup();
  render({ status: 'stash' });
  assert.equal(ids.panel.hidden, true);
  render({ status: 'inventory', threshold: 10000, totals: { knownValue: 1234, unresolvedRows: 1, keepRows: 1, lowRows: 1 }, rows: [{
    name: '<b>样本</b>', source: 'right', container: 'pockets', width: 1, height: 1, count: 1,
    fir: 'confirmed', iconUrl: 'app://data/item-icons/blocked.png', advice: 'review', reasons: ['报价未确认'],
  }, {
    itemId: 'keep', name: '保留项', source: 'backpack', width: 2, height: 1, advice: 'keep', firPending: true,
    reasons: ['任务缺口', '藏身处缺口'], requirements: [{ kind: 'task', text: '交付任务', count: 3, fir: true }],
  }, {
    itemId: 'low', name: '低价项', source: 'rig', width: 1, height: 1, advice: 'low', totalPrice: 1200, perSlot: 1200,
  }] });
  assert.equal(ids.panel.hidden, false);
  assert.match(ids.summary.textContent, /1,234.*10,000.*1 项低单格价.*1 项建议保留.*1 项待确认/);
  const [keep, low, review] = ids.rows.children;
  const [item, size, , , , decision] = review.children;
  assert.deepEqual(item.children.map(child => child.tagName), ['div']);
  assert.equal(item.children[0].children[0].textContent, '<b>样本</b>');
  assert.equal(item.children[0].children[1].textContent, '右侧物资 · 口袋 · √');
  assert.equal(size.textContent, '1×1');
  assert.equal(decision.children[0].textContent, '待确认');
  assert.equal(decision.children[1].textContent, '报价未确认');
  const detail = keep.children[5].children[0];
  assert.equal(detail.tagName, 'details');
  assert.equal(detail.children[0].textContent, '任务/藏身处需求（确认√中…）');
  assert.equal(detail.children[0].title, '交付任务 ×3 · 需√');
  assert.equal(detail.children[1].children[0].textContent, '交付任务 ×3 · 需√');
  assert.equal(low.dataset.advice, 'low');
  assert.equal(low.children[5].children[0].textContent, '低单格价');
  assert.ok(css.includes('#b8423b'));
  ids.dismiss.events.click();
  assert.equal(ids.panel.hidden, true);
  render({ status: 'inventory', rows: [] });
  assert.equal(ids.empty.hidden, false);
  document.events.keydown({ key: 'Escape' });
  assert.equal(calls.dismissals, 2);
  window.events.unload();
  assert.equal(calls.unsubscribed, true);
});

test('估值窗收到 Tab 时遵守关闭开关和修饰键，已排队的终帧不再弹回', () => {
  const { window,document,ids,calls,render } = setup();
  const payload = {status:'inventory', phase:'provisional', rows:[]};
  let prevented = 0, finish;
  const tab = (extra={}) => document.events.keydown({key:'Tab', preventDefault:()=>prevented++, ...extra});
  render({...payload,display:{backpackCloseOnTab:false}});
  tab();
  render(payload);
  for (const key of ['altKey','ctrlKey','shiftKey','metaKey']) tab({[key]:true});
  assert.deepEqual([calls.dismissals,prevented,ids.panel.hidden],[0,0,false]);
  window.requestAnimationFrame = () => {};
  window.setTimeout = fn => { finish=fn; };
  render({...payload,phase:'final'});
  tab();
  finish();
  tab();
  assert.deepEqual([calls.dismissals,prevented,ids.panel.hidden],[1,1,true]);
});

test('独立隐藏价格列、来源和需求详情，应用显示缩放', () => {
  const { ids, render } = setup();
  render({ status: 'inventory', display: { backpackHudShowUnitPrice: false, backpackHudShowTotalPrice: false,
    backpackHudShowSource: false, backpackHudShowNeeds: false, backpackHudScale: 1.25 }, rows: [{
    itemId: 'valid', name: '物品', source: 'rig', advice: 'keep', reasons: ['任务缺口'],
    requirements: [{ text: '任务', count: 1, fir: true }],
  }] });
  assert.equal(ids['unit-heading'].hidden, true);
  assert.equal(ids['total-heading'].hidden, true);
  assert.equal(ids.panel.style.zoom, 1.25);
  const [item, , , decision] = ids.rows.children[0].children;
  assert.deepEqual(item.children[0].children.map(node => node.textContent), ['物品', '忽略']);
  assert.equal(decision.children[0].textContent, '建议保留');
});

test('队友需求在估值表使用 SunMap 悬停提示，圆标与丢弃标记独立开关且不会占同一角', () => {
  const list = setup(), grid = setup(gridScript);
  const entry = {itemId:'med',name:'药品',advice:'low',bounds:{x:20,y:40,w:100,h:50},width:2,height:1,peerNeeds:['<队友> · 升级共需 ×3']};
  const display = {backpackShowPeerNeeds:true,backpackGridEnabled:false,backpackDropPosition:'top-left'};
  const bag = {status:'inventory',display,rows:[entry],imageSize:{width:800,height:600}};
  list.render(bag);
  const badge = list.ids.rows.children[0].children[0].children[0];
  assert.equal(badge.className,'peer-need');
  assert.equal(badge.dataset.sunTip,'队友需要\n<队友> · 升级共需 ×3');
  assert.equal(badge.title,undefined);
  const overlay = {...bag,rows:[{...entry,peerNeeds:true}]};
  grid.render(overlay);
  const icon = grid.ids.marks.children[0].children[0];
  assert.equal(icon.className,'peer-need');
  assert.equal(icon.style.width,'17px');
  display.backpackGridEnabled = true;
  grid.render(overlay);
  assert.equal(grid.ids.marks.children[0].children.length,2);
  assert.equal(grid.ids.marks.children[0].children[0].dataset.position,'bottom-right');
  display.backpackShowPeerNeeds = false;
  list.render(bag);
  grid.render(overlay);
  assert.equal(list.ids.rows.children[0].children[0].children[0].tagName,'div');
  assert.equal(grid.ids.marks.children[0].children.length,1);
  assert.equal(grid.ids.marks.children[0].children[0].dataset.position,'top-left');
});

test('格子层只显示有安全坐标的标记，清理过期标记', () => {
  const { ids, render } = setup(gridScript);
  const goodBox = { x: 100, y: 100, w: 102, h: 80 };
  render({ status: 'inventory', imageSize: { width: 800, height: 600 }, rows: [
    { itemId: 'x', bounds: goodBox, advice: 'keep', firPending: true },
    { itemId: 'y', bounds: goodBox, advice: 'low' },
    { itemId: 'z', bounds: { ...goodBox, x: 700 }, advice: 'low' },
    { itemId: 'a', bounds: goodBox, advice: 'review' },
    { itemId: null, bounds: goodBox, advice: 'low' },
  ] });
  assert.equal(ids.marks.children.length, 1);
  assert.equal(ids.marks.children[0].children[0].dataset.icon, 'drop');
  render({ status: 'none' });
  assert.equal(ids.marks.children.length, 0);
});


test('三个价格列对有报价的物品统一排序，无价项始终沉底', () => {
  const { ids, render } = setup();
  const entry = (name, unitPrice, totalPrice, perSlot, advice = 'value') => ({ itemId: name, name, unitPrice, totalPrice, perSlot, advice });
  const rows = [entry('A', 10, 90, 25), entry('保留甲', 100, 100, 100, 'keep'),
    entry('待确认', null, null, null, 'review'), entry('B', 40, 45, 30),
    entry('保留乙', 1, 1, 1, 'keep'), entry('C', 20, 50, 10)];
  const titles = () => ids.rows.children.map(row => row.children[0].children.at(-1).children[0].textContent);
  render({ status: 'inventory', rows });
  for (const [kind, names] of [['unit', ['A', 'C', 'B']], ['total', ['B', 'C', 'A']], ['cell', ['C', 'A', 'B']]]) {
    const button = ids[`sort-${kind}`], heading = ids[`${kind}-heading`];
    button.events.click();
    assert.equal(heading['aria-sort'], 'ascending');
    assert.equal(button.lastElementChild.textContent, '↑');
    assert.deepEqual(titles(), ['保留乙', ...names, '保留甲', '待确认']);
    button.events.click();
    assert.equal(heading['aria-sort'], 'descending');
    assert.deepEqual(titles(), ['保留甲', ...names.toReversed(), '保留乙', '待确认']);
  }
});

test('重开窗口恢复排序列和方向，临时隐藏价格列后也可恢复', () => {
  const storage = new Map();
  const payload = { status: 'inventory', rows: [
    { itemId: 'low', name: '低', unitPrice: 1 },
    { itemId: 'high', name: '高', unitPrice: 10 },
  ] };
  const first = setup(script, storage);
  first.render(payload);
  first.ids['sort-unit'].events.click();
  first.ids['sort-unit'].events.click();

  const { ids, render } = setup(script, storage);
  const titles = () => ids.rows.children.map(row => row.children[0].children.at(-1).children[0].textContent);
  render(payload);
  assert.equal(ids['unit-heading']['aria-sort'], 'descending');
  assert.deepEqual(titles(), ['高', '低']);
  render({ ...payload, display: { backpackHudShowUnitPrice: false } });
  assert.equal(ids['unit-heading']['aria-sort'], 'none');
  assert.deepEqual(titles(), ['低', '高']);
  render(payload);
  assert.equal(ids['unit-heading']['aria-sort'], 'descending');
  assert.deepEqual(titles(), ['高', '低']);
});

test('HUD 缩放随窗口尺寸更新，新增装备槽来源显示中文名', () => {
  const { window, ids, render } = setup();
  window.innerWidth = 544;
  window.innerHeight = 335;
  const equipment = Object.entries({ earpiece: '耳机', headwear: '头部装备', faceCover: '面罩', armband: '袖标',
    armor: '护甲', eyewear: '眼镜', dogtag: '狗牌' });
  render({ status: 'inventory', rows: equipment.map(([container]) => ({ itemId: container, source: 'equipment', container })),
    display: { backpackHudScale: 1.25 } });
  assert.equal(ids.panel.style.zoom, 1.25);
  assert.deepEqual(ids.rows.children.map(row => row.children[0].children[0].children[1].textContent), equipment.map(([, label]) => label));
  window.innerWidth = 680;
  window.innerHeight = 335;
  window.events.resize();
  assert.equal(ids.panel.style.zoom, 1.25 * Math.sqrt(1.25));
  window.innerHeight = 500;
  window.events.resize();
  assert.ok(ids.panel.style.zoom > 1.25 * Math.sqrt(1.25));
});

test('背包显示整包总价、当前筛选行数和吃喝例外物品的低价建议，空筛选提示切换类别', () => {
  const { ids, render } = setup();
  const payload = { status:'inventory', threshold:40000, inventoryValue:81300, inventoryRows:3, totals:{ knownValue:1300 } };
  render({ ...payload, rows:[{ itemId:'food', name:'水', width:1, height:2, advice:'low', totalPrice:1300, perSlot:650 }] });
  assert.match(ids.summary.textContent, /总估值 .*81,300.*显示 1\/3/);
  assert.equal(ids.rows.children[0].children.at(-1).children[0].textContent, '低单格价');
  render({ ...payload, rows:[] });
  assert.match(ids.empty.textContent, /当前筛选/);
  assert.match(ids.summary.textContent, /81,300.*显示 0\/3/);
});

test('格内只标推荐丢弃项，跳过自留、待确认和投保，多格物品只标一次', () => {
  const { ids, render, window } = setup(gridScript);
  window.devicePixelRatio = 1.25;
  const bounds = { x: 200, y: 150, w: 100, h: 50 };
  render({ status: 'inventory', imageSize: { width: 800, height: 500 },
    gridLayout: { offset: { x: 105, y: 20 } }, display: { backpackIgnoreInsured: true }, rows: [
    { itemId: 'insured', bounds, advice: 'low', insured: true },
    { itemId: 'low', bounds, advice: 'low', width: 2, height: 1 },
    { itemId: 'keep', bounds, advice: 'keep', conversionHint: { extraPerSlot: 20 } },
    { itemId: 'food', bounds, advice: 'low', food: true },
    { itemId: 'high', bounds, advice: 'value' },
    { itemId: 'review', bounds, advice: 'review' },
    { itemId: 'offscreen', bounds: { ...bounds, x: 750 }, advice: 'low' },
  ] });
  assert.equal(ids.marks.children.length, 2);
  for (const mark of ids.marks.children) {
    assert.deepEqual(mark.style, { left: '244px', top: '136px', width: '80px', height: '40px' });
    assert.equal(mark.children.length, 1);
    assert.deepEqual(mark.children[0].dataset, { icon:'drop', position:'bottom-left' });
    assert.equal(mark.children[0].style.width, '16px');
  }
  render({ status:'inventory', imageSize:{width:800,height:500},
    display:{ backpackDropIcon:'cross', backpackDropPosition:'center', backpackDropSize:60 },
    rows:[{itemId:'headphones',bounds:{...bounds,h:100},width:2,height:2,advice:'low'}] });
  const badge = ids.marks.children[0].children[0];
  assert.deepEqual(badge.dataset, {icon:'cross',position:'center'});
  assert.equal(badge.style.width, '24px');
  assert.match(gridCss, /pointer-events: none/);
});

test('双氧水低于单格阈值，制作或交换收益提示不遮掉叉号，也不改变真实缺口和待确认保护', () => {
  const { ids, render } = setup(gridScript);
  const bounds = { x: 90, y: 40, w: 60, h: 60 };
  for (const kind of ['craft', 'barter']) for (const profitableConversionHints of [true, false]) {
    const row = { itemId: 'peroxide', name: '过氧化氢溶液', bounds, perSlot: 14087, advice: 'low',
      conversionHint: { kind, perSlot: 53628, extraPerSlot: 40854 } };
    render({ status: 'inventory', imageSize: { width: 800, height: 500 }, threshold: 40000,
      display: { backpackDropIcon: 'cross', profitableConversionHints }, rows: [
        row,
        { ...row, bounds: { ...bounds, x: 180 }, advice: 'keep' },
        { ...row, bounds: { ...bounds, x: 270 }, advice: 'review', perSlot: null },
      ] });
    assert.equal(ids.marks.children.length, 1);
    const [mark] = ids.marks.children;
    assert.equal(mark.style.left, '90px');
    assert.equal(mark.children[0].dataset.icon, 'cross');
  }
});

test('低价需求单独设图案、颜色、大小和位置，普通丢弃样式与需求明细互不影响', () => {
  const { normalizeBackpackSettings } = require('../src/backpack-value-contract');
  const defaults = normalizeBackpackSettings();
  assert.equal(defaults.backpackWarnLowNeeds, false);
  assert.equal(defaults.backpackNeedIcon, 'cross');
  assert.equal(defaults.backpackNeedColor, '#ffd25d');
  const display = normalizeBackpackSettings({backpackGridEnabled:true,backpackWarnLowNeeds:true,
    backpackNeedIcon:'down',backpackNeedPosition:'top-right',backpackNeedSize:65,backpackNeedColor:'#102030',
    backpackDropIcon:'cross',backpackDropPosition:'center',backpackDropSize:30});
  const invalid = normalizeBackpackSettings({backpackNeedIcon:'invalid',backpackNeedPosition:'left',backpackNeedSize:90,
    backpackNeedColor:'url(bad)'},display);
  assert.equal(invalid.backpackNeedSize,75);
  assert.equal(invalid.backpackNeedIcon,'down');
  assert.equal(invalid.backpackNeedPosition,'top-right');
  assert.equal(invalid.backpackNeedColor,'#102030');
  const needed = {itemId:'x',name:'材料',advice:'keep',lowNeed:true,width:2,height:1,perSlot:5000,
    reasons:['任务缺口'],requirements:[{kind:'task',text:'工具',count:2,fir:false}],bounds:{x:1,y:1,w:200,h:100}};
  const trash = {itemId:'y',name:'普通',advice:'low',width:1,height:1,bounds:{x:220,y:1,w:100,h:100}};
  const payload = {status:'inventory',imageSize:{width:800,height:450},display,threshold:10000,
    rows:[needed,trash],totals:{keepRows:1,lowRows:1}};
  const grid = setup(gridScript);
  grid.render(payload);
  const [custom,normal] = grid.ids.marks.children.map(mark=>mark.children[0]);
  assert.deepEqual(custom.dataset,{icon:'down',position:'top-right',need:'true'});
  assert.equal(custom.style.width,'65px');
  assert.equal(custom.style.backgroundColor,'#102030');
  assert.equal(custom.style.color,'#fff');
  assert.deepEqual(normal.dataset,{icon:'cross',position:'center'});
  assert.deepEqual(normal.style,{width:'30px'});
  const hud=setup();
  hud.render(payload);
  assert.match(hud.ids.summary.textContent,/1 项低价需求/);
  assert.doesNotMatch(hud.ids.summary.textContent,/建议保留/);
  const details=hud.ids.rows.children.find(r=>r.dataset.advice==='keep').children[5].children[0];
  assert.match(details.children[0].textContent,/↓ 任务需求.*无需√.*可考虑丢弃/);
  assert.equal(details.children[0].title,'工具 ×2');
  assert.equal(details.children[0].style.backgroundColor,'#102030');
});

test('数值 HUD 标题栏可拖动，关闭按钮可点击', () => {
  assert.match(css, /header\s*\{[^}]*-webkit-app-region:\s*drag;/);
  assert.match(css, /#dismiss\s*\{[^}]*-webkit-app-region:\s*no-drag;/);
  const { calls, ids } = setup();
  ids.dismiss.events.click();
  assert.equal(calls.dismissals, 1);
});

test('动画帧暂停时两个背包浮层仍应用最终 FIR，迟到帧不覆盖新结果', () => {
  for (const code of [script, gridScript]) {
    const { window, ids, render } = setup(code);
    const frames = [], timeouts = [];
    window.requestAnimationFrame = callback => frames.push(callback);
    window.setTimeout = callback => timeouts.push(callback);
    window.clearTimeout = () => {};
    const before = { status: 'inventory', phase: 'provisional', imageSize: { width: 800, height: 600 },
      rows: [{ itemId: 'low', bounds: { x: 100, y: 100, w: 102, h: 80 }, advice: 'low' }] };
    render(before);
    render({ ...before, phase: 'final', rows: [] });
    const layer = code === script ? ids.rows : ids.marks;
    assert.equal(layer.children.length, 1);
    timeouts.shift()();
    assert.equal(layer.children.length, 0);
    render(before);
    while (frames.length) frames.shift()();
    assert.equal(layer.children.length, 1);
  }
});

test('购买价格紧邻估值显示，独立标示跳蚤解锁与商人任务购买条件', () => {
  const { ids, calls } = setup();
  calls.render({ status: 'inventory', rows: [{ itemId: 'id', totalPrice: 42000, perSlot: 42000, priceSource: 'trader',
    purchaseQuotes: [
      { source: 'flea', name: '跳蚤购入', price: 62000, state: 'locked', reason: '需 Lv25' },
      { source: 'flea', name: '跳蚤购入', price: 62000, state: 'unknown', reason: 'Lv25 可购' },
      { source: 'flea', name: '跳蚤购入', price: 62000, state: 'available', reason: '' },
      { source: 'flea', name: '跳蚤禁售', price: null, state: 'blocked', reason: '' },
      { source: 'flea', name: '跳蚤购入', price: null, state: 'locked', reason: '需 Lv30' },
      { name: '俄商购入', price: 48000, state: 'unknown', reason: '购买条件待确认' },
    ] }] });
  const price = ids.rows.children[0].children[3];
  assert.equal(price.textContent, '₽42,000');
  assert.deepEqual(price.children.map(node => [node.textContent, node.dataset.state, node.title]), [
    ['商人', undefined, undefined],
    ['跳蚤购入 ₽62,000 · 需 Lv25', 'locked', '需 Lv25'],
    ['跳蚤购入 ₽62,000 · Lv25 可购', 'unknown', 'Lv25 可购'],
    ['跳蚤购入 ₽62,000', 'available', undefined],
    ['跳蚤禁售', 'blocked', undefined],
    ['跳蚤购入 · 需 Lv30', 'locked', '需 Lv30'],
    ['俄商购入 ₽48,000 · 待确认', 'unknown', '购买条件待确认'],
  ]);
});

test('通行证文件和只有回收价的弹药能显示原因，筛选待确认时仅剩未识别的格子', () => {
  const { valueBackpackRows } = require('../src/backpack-value');
  const { visibleInventory } = require('../src/backpack-hud');
  const file = { id:Object.keys(require('../data/season-2.json').types)[0], name:'赛季文件' };
  const ammo = { id:'ammo', name:'M855', p:{pve:{sell:[{t:'dealer',p:79}]}} };
  const occurrences = [file,ammo,null].map((item,i)=>({item,count:item===ammo?59:1,source:'backpack',
    box:{cols:1,rows:1,x:40+i*60,y:20,w:60,h:60}}));
  const result = valueBackpackRows({occurrences,mode:'pve',threshold:40000,getNeeds:()=>({rows:[]})});
  const payload = {status:'inventory',imageSize:{width:800,height:500},...result};
  const grid = setup(gridScript);
  grid.render(payload);
  assert.equal(grid.ids.marks.children.length,0);
  const {ids,render} = setup();
  render(payload);
  const detail = kind => ids.rows.children.find(r=>r.dataset.advice===kind).children.at(-1).children.map(c=>c.textContent);
  assert.deepEqual(detail('keep'),['建议保留','赛季文件 · 解锁通行证']);
  assert.deepEqual(detail('value'),['—','跳蚤暂无报价，按商人回收价估算']);
  render(visibleInventory(payload,{backpackFilters:{keep:false,value:false,low:false}}));
  assert.equal(ids.rows.children.length,1);
  assert.deepEqual(detail('review'),['待确认','物品未识别']);
});

test('已保存的建议排序优先列低价或自留，隐藏列、未确认和未定价项目不冒充可舍弃', () => {
  const { window, ids, render } = setup();
  const saved = [];
  window.api.sortBackpack = order => saved.push(order);
  const payload = {status:'inventory', rows:['review','keep','low','value'].map((advice,i) =>
    ({ itemId:'x'+i, name:advice, advice, perSlot:5+i })), display:{backpackSort:'advice-asc',
      backpackHudShowSlots:false, backpackHudShowPerSlot:false} };
  const order = () => ids.rows.children.map(r=>r.dataset.advice);
  render(payload);
  assert.deepEqual(order(),['low','value','keep','review']);
  assert.equal(ids.rows.children[0].children.length,4);
  ids['sort-advice'].events.click();
  assert.deepEqual(saved,['advice-desc']);
  assert.deepEqual(order(),['keep','value','low','review']);
  render({...payload, display:{...payload.display,backpackHudShowAdvice:false}});
  assert.equal(ids['advice-heading'].hidden,true);
  assert.equal(ids.rows.children[0].children.length,3);
});

test('背包中已有开锁钥匙保留低价结论和简短的任务用途',()=>{
  const {ids,render} = setup();
  render({status:'inventory',threshold:10000,totals:{},rows:[{
    itemId:'key', name:'钥匙', source:'rig', width:1, height:1, advice:'low',totalPrice:1200,perSlot:1200,
    requirements:[{kind:'task',text:'开门 · 开锁',ownedKey:'仓库已有'}],
  }]});
  const row = ids.rows.children[0];
  assert.equal(row.dataset.advice,'low');
  assert.equal(row.children.at(-1).children.at(-1).textContent,'任务开锁 · 仓库已有');
});

test('估值列表只为当前背包展示减重建议，换页清除', () => {
  const { ids, render } = setup();
  const loadAdvice = { kg:49.4, maxKg:83, excess:.9, best:{ name:'饮料', count:2, perCell:1.2, kg:2.4, source:'backpack' } };
  render({ status:'inventory', loadAdvice, rows:[], totals:{} });
  assert.match(ids['load-advice'].textContent, /49\.4.*0\.9.*背包.*饮料.*2.*1\.2 kg\/格/);
  assert.match(ids['load-advice'].title, /83.*2\.4/);
  render({ status:'stash', loadAdvice });
  assert.equal(ids['load-advice'].hidden, true);
  assert.equal(ids['load-advice'].textContent, '');
});
