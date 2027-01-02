'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../renderer/map.js'), 'utf8');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function captureHarness() {
  const calls = [], nodes = new Map(), storage = new Map();
  const $ = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, { open: true, close() { this.open = false; },
      replaceChildren(...children) { this.children = children; } });
    return nodes.get(selector);
  };
  const questShot = {
    mode: 'character', taskMode: 'character', tab: 'task', capturing: true,
    switching: false, busy: false, captureGeneration: 0, stage: 'collecting', files: [], stashState: {},
    stash: {
      async activate() { calls.push('stash:start'); },
      async deactivate() { calls.push('stash:stop'); return true; },
    },
  };
  const context = vm.createContext({
    ...require('../renderer/common/recognition-shell.js'), state: { cfg: {} }, questShot, $, prestigeEpochs: {},
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    api: {
      async questShotStart(mode) { calls.push('quest:start:' + mode); return { active: true, mode, files: [] }; },
      async questShotStop() { calls.push('quest:stop'); },
    },
    hideoutMode: () => 'regular', qsRenderMode() {},
    qsSetStatus(text) { $('#qs-status').textContent = text; }, canApplyTasks: () => false,
    normMode: mode => mode || 'regular', mountTraderStatusScan: (_panel, options) => options,
    qsRenderGrid() {}, qsCollectHint() {}, renderShotKeyHints() {},
  });
  const start = source.indexOf('function qsRememberTaskMode(');
  const end = source.indexOf('function qsWriteTasks(', start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(source.slice(start, end) +
    source.slice(source.indexOf('async function qsDispatch('), source.indexOf('function wireQuestShot(')), context);
  return { context, questShot, calls, storage, $ };
}

test('截图识别默认自动分类，记忆全部有效页签，失效记录和明确入口各自按预期处理', async () => {
  const { context, questShot, storage, $ } = captureHarness();
  const dlg = $('#quest-shot-dialog');
  dlg.open = false;
  dlg.show = () => { dlg.open = true; };
  await context.qsOpen();
  assert.equal(questShot.tab, 'auto');
  await context.qsSwitchTab('task');
  assert.equal(context.qsOpeningTab(), 'auto');
  context.state.cfg.rememberRecognitionTab = true;
  for (const tab of Object.keys(context.RECOGNITION_TABS)) {
    context.qsRememberTab(tab);
    assert.equal(context.qsOpeningTab(), tab);
    assert.equal(context.qsOpeningTab('story'), 'story');
  }
  storage.set('sunmap.questShot.tab', '__proto__');
  assert.equal(context.qsOpeningTab(), 'auto');
  await context.qsSwitchTab('stash');
  questShot.stash.deactivate = async () => false;
  await context.qsSwitchTab('hideout');
  assert.equal(context.qsOpeningTab(), 'stash');
  context.state.cfg.rememberRecognitionTab = false;
  assert.equal(context.qsOpeningTab(), 'auto');
});

test('截图一级 Tab：等待旧捕获停止，记忆任务模式，关闭仓库也释放会话', async () => {
  const { context, questShot, calls, storage, $ } = captureHarness();
  await context.qsSwitchMode('trader');
  assert.equal(storage.get('aquamap.questShot.taskMode'), 'trader');
  await context.qsSwitchTab('hideout');
  await context.qsSwitchTab('stash');
  assert.equal(questShot.capturing, false);
  const stop = deferred();
  questShot.stash.deactivate = async () => { calls.push('stash:stop'); return stop.promise; };
  const switching = context.qsSwitchTab('task');
  await Promise.resolve();
  assert.equal(questShot.tab, 'stash');
  assert.equal(questShot.switching, true);
  await context.qsSwitchTab('hideout'); // 重入必须被挡住
  assert.equal(calls.at(-1), 'stash:stop');
  stop.resolve(true);
  await switching;
  assert.equal(questShot.mode, 'trader');
  assert.deepEqual(calls, ['quest:stop', 'quest:start:trader', 'quest:stop', 'quest:start:hideout', 'quest:stop', 'stash:start', 'stash:stop', 'quest:start:trader']);
  await context.qsSwitchTab('stash');
  questShot.stash.deactivate = async () => false;
  await context.qsClose();
  assert.equal($('#quest-shot-dialog').open, true);
  assert.equal(questShot.tab, 'stash');
  questShot.stash.deactivate = async () => true;
  await context.qsClose();
  assert.equal($('#quest-shot-dialog').open, false);
});

test('仓库忙态拒绝 deactivate 时保持当前 Tab，任务 OCR 忙态或待核对时阻止切换', async () => {
  const { context, questShot, calls } = captureHarness();
  await context.qsSwitchTab('stash');
  questShot.stash.deactivate = async () => false;
  await context.qsSwitchTab('task');
  assert.equal(questShot.tab, 'stash');
  assert.deepEqual(calls, ['quest:stop', 'stash:start']);
  questShot.stash.deactivate = async () => true;
  await context.qsSwitchTab('task');
  const before = calls.slice();
  questShot.busy = true;
  await context.qsSwitchTab('hideout');
  await context.qsSwitchMode('trader');
  questShot.busy = false;
  questShot.stage = 'review';
  await context.qsSwitchTab('stash');
  await context.qsSwitchMode('trader');
  await context.qsDispatch('clear');
  assert.deepEqual(calls, before);
  assert.equal(questShot.tab, 'task');
});

test('已同步的六个入口可原页清空并重新收集，不回滚或清后台作业', async () => {
  for (const tab of Object.keys(require('../renderer/common/recognition-shell').RECOGNITION_TABS)) {
    const { context, questShot, calls, $ } = captureHarness();
    const saved = { added:['a'] };
    const tokens = ['first:1'];
    Object.assign(questShot, { tab, stage:'applied', capturing:false, files:tokens, changes:saved,
      taskMode:'trader', traderMode:'pve', review:{}, storyPreview:{ selected:new Set() }, hideoutPreview:new Map(),
      jobs:{ get:() => null, clear:() => assert.fail('丢弃后台作业') } });
    if (tab === 'stash') questShot.stash.activate = async () => {
      calls.push('stash:start');
      questShot.stashState = { capturing:true, files:0 };
    };
    if (tab === 'auto') questShot.mixed = { release:() => calls.push('restore') };
    $('#qs-status').textContent = '旧批次';
    $('#trader-shot-panel .player-status-review').replaceChildren('旧结果');
    await context.qsDispatch('clear');
    assert.equal(questShot.tab, tab);
    assert.equal(questShot.stage, 'collecting', tab);
    assert.equal(questShot.review, null);
    assert.equal(questShot.storyPreview, null);
    assert.equal(questShot.hideoutPreview, null);
    assert.equal(questShot.files.length, 0);
    assert.equal($('#quest-shot-dialog').open, true);
    assert.equal($('#qs-status').textContent, '');
    assert.equal($('#trader-shot-panel .player-status-review').children.length, 0);
    assert.deepEqual(saved, { added:['a'] });
    assert.deepEqual(tokens, ['first:1']);
    assert.deepEqual(calls, tab === 'stash' ? ['stash:stop','stash:start'] :
      tab === 'auto' ? ['stash:stop','restore','quest:start:auto'] : ['quest:start:' + (tab === 'task' ? 'trader' : tab)]);
    if (tab === 'traders') assert.equal(questShot.scanTraderFile.mode, 'pve');
  }
});

test('已应用结果可切任务来源或页签，切换期间旧撤销清单失效，关闭不触发撤销', async () => {
  const { context, questShot, calls, $ } = captureHarness();
  Object.assign(questShot, { stage:'applied', capturing:false, review:{}, changes:{ added:['a'] } });
  await context.qsSwitchMode('trader');
  assert.equal(questShot.taskMode, 'trader');
  assert.equal(questShot.review, null);
  assert.equal(questShot.stage, 'collecting');
  Object.assign(questShot, { stage:'applied', capturing:false, review:{}, changes:{ added:['b'] } });
  await context.qsSwitchTab('story');
  assert.equal(questShot.tab, 'story');
  assert.equal(questShot.stage, 'collecting');
  Object.assign(questShot, { stage:'applied', capturing:false });
  await context.qsDispatch('close');
  assert.equal($('#quest-shot-dialog').open, false);
  assert.deepEqual(calls, ['quest:start:trader','quest:start:story']);
});

test('混合结果先等仓库释放再归还面板，拒绝释放保留本批，连点不会并发开新批次', async () => {
  const { context, questShot, calls } = captureHarness();
  const mixed = { release() { calls.push('restore'); } };
  Object.assign(questShot, { stage:'applied', capturing:false, tab:'auto', mixed });
  questShot.stash.deactivate = async () => false;
  await context.qsSwitchTab('task');
  assert.equal(questShot.mixed, mixed);
  assert.equal(questShot.stage, 'applied');
  const gate = deferred();
  questShot.stash.deactivate = () => gate.promise;
  const switching = context.qsSwitchTab('task');
  await Promise.resolve();
  await context.qsDispatch('clear');
  await context.qsDispatch('close');
  assert.deepEqual(calls, []);
  gate.resolve(true);
  await switching;
  assert.deepEqual(calls, ['restore', 'quest:start:character']);
  assert.equal(questShot.mixed, null);
});

test('Wiki 卡片 URL 准入和安全 DOM，旧数据仍可打开', async () => {
  const { safeWikiLink, safeWikiImage, appendWikiDetails } = await import('../renderer/common/phase6-map-ui.js');
  assert.equal(safeWikiLink('https://example.test/item?q=1'), 'https://example.test/item?q=1');
  for (const value of ['javascript:alert(1)', 'http://example.test', 'data:text/html,x', 'https://u:p@example.test/', 'app://data/photo.png', null]) {
    assert.equal(safeWikiLink(value), null);
  }
  assert.equal(safeWikiImage('app://data/wiki/photo.webp'), 'app://data/wiki/photo.webp');
  for (const value of ['app://data/private.json', 'app://other/photo.png', 'file:///c:/photo.png', 'javascript:alert(1)']) {
    assert.equal(safeWikiImage(value), null);
  }
  const doc = { createElement(tagName) { return { tagName, dataset: {}, childNodes: [], append(...children) { this.childNodes.push(...children); }, addEventListener(type, handler) { this[type] = handler; } }; } };
  const card = doc.createElement('div'); card.ownerDocument = doc;
  const opened = [];
  appendWikiDetails(card, undefined, url => opened.push(url));
  assert.equal(card.childNodes.length, 0);
  appendWikiDetails(card, { description: '<img onerror=alert(1)>', imageUrl: 'javascript:alert(1)', wikiZh: 'https://www.eftarkov.com/item/abcdef', wikiEn: 'http://example.test' }, url => opened.push(url));
  const [section] = card.childNodes;
  assert.equal(section.childNodes.length, 2);
  assert.equal(section.childNodes[0].textContent, '<img onerror=alert(1)>');
  assert.equal(section.childNodes[0].innerHTML, undefined);
  assert.equal(section.childNodes[1].childNodes.length, 1);
  section.childNodes[1].childNodes[0].click();
  assert.deepEqual(opened, ['https://www.eftarkov.com/item/abcdef']);
  appendWikiDetails(card, { kind: 'extract', wikiZh: 'https://www.eftarkov.com/map/abcdef' }, url => opened.push(url));
  const buttons = card.childNodes.at(-1).childNodes[0].childNodes;
  assert.deepEqual(buttons.map(button => button.textContent), ['中文 Wiki', '英文 Wiki（分类）']);
});

test('房间标注仅对应当前楼层，旧数据及异常坐标兼容', async () => {
  const { roomLabelMarkers, roomLabelOnFloor, pickFloorLayer } = await import('../renderer/common/map-view.js');
  assert.deepEqual(roomLabelMarkers(undefined), []);
  const pos = { x: 1, y: 2, z: 3 };
  const rooms = roomLabelMarkers([
    { id: 'a', name: '大厅', position: pos, wikiFloorLayer: '__base__' },
    { id: 'b', name: '二层房间', position: pos, wikiFloorLayer: 'upper' },
    { name: '坏坐标', position: { ...pos, y: NaN }, wikiFloorLayer: 'upper' },
    { name: '无层', position: pos }, null,
  ]);
  assert.equal(rooms.length, 2);
  const floor = pickFloorLayer({ floor: 'auto', baseLayer: 'base', layers: [], player: null });
  assert.equal(floor, 'base');
  assert.deepEqual(rooms.filter(room => roomLabelOnFloor(room, floor, 'base')).map(room => room.label), ['大厅']);
  assert.deepEqual(rooms.filter(room => roomLabelOnFloor(room, 'upper', 'base')).map(room => room.label), ['二层房间']);
});

test('地图任务分组当前组优先，多图任务只出现一次，未指定地图保留', async () => {
  const { groupTasksByMap } = await import('../renderer/common/phase6-map-ui.js');
  const tasks = [
    { id: 'current', maps: ['mapA'] },
    { id: 'multi', maps: ['mapB', 'mapA'] },
    { id: 'other', maps: ['mapB', 'mapC'] },
    { id: 'inferred', objectives: [{ type: 'visit', spots: [{ map: 'mapC' }] }] },
    { id: 'general' },
  ];
  let grouped = groupTasksByMap(tasks, 'mapA');
  assert.deepEqual(grouped.current.map(task => task.id), ['current', 'multi']);
  assert.deepEqual(grouped.others.get('mapB').map(task => task.id), ['other']);
  assert.deepEqual(grouped.others.get('mapC').map(task => task.id), ['inferred']);
  assert.deepEqual(grouped.general.map(task => task.id), ['general']);
  grouped = groupTasksByMap(tasks, 'mapC');
  assert.deepEqual(grouped.current.map(task => task.id), ['other', 'inferred']);
  assert.equal(grouped.current.length + grouped.general.length + [...grouped.others.values()].flat().length, tasks.length);
});

test('统一入口装载仓库模块、样式和面板；房间名在全楼层模式也严格筛选', () => {
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');
  assert.match(html, /href="common\/stash-shot-ui.css"/);
  assert.match(html, /src="common\/stash-shot-ui.js"/);
  assert.match(source, /window\.AquaStashShotUI\?\.wire\(\{/);
  assert.match(source, /api\.selectMap\(\{ id \}\)/);
  const view = fs.readFileSync(path.join(__dirname, '../renderer/common/map-view.js'), 'utf8');
  assert.match(view, /if \(m\.roomLabel && !roomLabelOnFloor\(m, currentFloor, this\.baseLayer\)\) continue;/);
  assert.match(view, /wikiDetails: lc\.wikiDetails/);
});

// Execute the production renderer entry points against a small in-memory DOM.
// This exercises button handlers and map selection instead of checking only source patterns.
function objectiveDom() {
  class Element {
    constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.attributes = {}; this.className = ''; this.text = ''; this.handlers = {}; this.style = { setProperty(k,v) { this[k]=v; } }; }
    get ownerDocument() { return doc; }
    get parentElement() { return this.parent; }
    getBoundingClientRect() { return this.rect || { top: 0, bottom: 0 }; }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.text = String(value); this.children = []; }
    get classList() {
      return {
        contains: name => this.className.split(' ').includes(name),
        add: name => { if (!this.classList.contains(name)) this.className += ' ' + name; },
        remove: name => { this.className = this.className.split(' ').filter(part => part !== name).join(' '); },
        toggle: (name, on) => on ? this.classList.add(name) : this.classList.remove(name),
      };
    }
    append(...items) {
      for (const item of items) this.appendChild(typeof item === 'string' ? Object.assign(new Element('#text'), { text: item }) : item);
    }
    appendChild(item) { if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1); this.children.push(item); item.parent = this; return item; }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    before(item) { const at = this.parent.children.indexOf(this); this.parent.children.splice(at, 0, item); item.parent = this.parent; }
    after(item) { const at = this.parent.children.indexOf(this); this.parent.children.splice(at + 1, 0, item); item.parent = this.parent; }
    setAttribute(key, val) { this.attributes[key] = String(val); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    hasAttribute(key) { return key in this.attributes; }
    removeAttribute(key) { delete this.attributes[key]; }
    addEventListener(type, fn) { this.handlers[type] = fn; }
    click() { if (!this.disabled) this.handlers.click?.({ stopPropagation() {}, preventDefault() {} }); }
    scrollIntoView() { assert.fail("任务弹窗不得调用 scrollIntoView"); }
    matches(selector) {
      if (selector === '[data-objective-index]') return this.dataset.objectiveIndex != null;
      if (selector.includes(' ')) {
        const [ancestor, child] = selector.split(' ');
        return this.matches(child) && Boolean(this.parent?.closest(ancestor));
      }
      if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      const attr = selector.match(/^(\w*)\[([\w-]+)(?:\^="([^"]+)")?\]$/);
      if (attr) return (!attr[1] || this.tagName === attr[1]) && this.hasAttribute(attr[2]) && (!attr[3] || this.getAttribute(attr[2]).startsWith(attr[3]));
      return this.tagName === selector;
    }
    querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { return selector.split(',').some(sel => this.matches(sel.trim())) ? this : this.parent?.closest(selector); }
    set innerHTML(value) {
      this.html = value;
      this.children = [];
      // Card HTML anchors the objective panel and old buttons. Other markup is irrelevant to the shared DOM renderer.
      for (const id of ['info-close', 'qc-wiki', 'qc-check', 'qc-src']) {
        const child = new Element('button'); child.id = id; this.appendChild(child);
      }
      if (value.includes('id="qc-focus"')) {
        const focus = new Element('section'); focus.id = 'qc-focus'; focus.className = 'quest-point-focus'; this.appendChild(focus);
      }
      if (value.includes('class="quest-card-meta"')) {
        const meta = new Element('div'); meta.className = 'quest-card-meta'; this.appendChild(meta);
      }
      this.renderGuide?.(this);
      const actions = new Element('div'); actions.className = 'info-actions'; this.appendChild(actions);
    }
  }
  const root = new Element('root'), card = new Element('div'); card.id = 'info-card'; root.appendChild(card);
  const doc = { root, card, createElement: tag => new Element(tag), querySelectorAll: sel => root.querySelectorAll(sel) };
  return doc;
}

async function objectiveHarness(guide = null) {
  const { compactObjectiveModel } = await import('../renderer/common/quest-filter.js');
  const { objectiveCount, saveObjectiveCount } = await import('../renderer/common/quest-progress.js');
  const { questRewardsHtml } = await import('../renderer/common/quest-rewards.js');
  const { demandRowsHtml } = await import('../renderer/common/quest-briefs.js');
  const { createQuestRequirementPanel } = await import('../renderer/common/quest-requirements.js');
  const { questObjectiveModel, objectiveMapGroups, resolveQuestPoint, groupGuideImages, createQuestMapResolver, guideNavigationTarget, wireLightboxImage } = await import('../renderer/common/phase6-map-ui.js');
  const doc = objectiveDom();
  const point = (map, x, z) => ({ map, x, z, y: 0 });
  const task = { id: 'quest', name: '任务', maps: ['mapA', 'mapB', 'mapC', 'mapD', 'mapE'], objectives: [
    { id: 'a', type: 'visit', text: '本图与两张外图的混合目标', maps: ['mapA', 'mapB', 'mapC'], zones: [point('mapB', 4, 5), point('mapA', 1, 2)], spots: [point('mapA', 2, 3), point('mapC', 7, 8)] },
    { id: 'b', type: 'giveItem', text: '外图目标', spots: [point('mapD', 40, 50)] },
    { id: 'c', type: 'extract', text: '本图文字目标', maps: ['mapA'] },
    { id: 'd', type: 'giveItem', text: '通用目标' },
    { id: 'e', type: 'visit', text: '第五张地图目标', maps: ['mapE'] },
  ] };
  const state = { map: 'mapA', maps: task.maps.map(id => ({ id, name: id })) }, calls = [];
  const view = { clearKeyLink() {}, clearSwitchLink() {}, player: null, setQuestFocus(pin) { this.questFocus = pin; }, clearQuestFocus() { this.questFocus = null; } };
  const ctx = vm.createContext({
    ...await import('../renderer/common/wiki-links.js'), appendWikiButtons() {},
    ...await import('../renderer/common/quest-locations.js'),
    document: doc, $: () => doc.card, traderDisplayName: trader => trader?.name || '',
    createQuestRequirementPanel, normMode: mode => mode || 'regular',
    quest: { ui: {}, dump: { tasks: [task] }, tradersById: new Map(), checked: new Set(), hiddenObjectives: new Set(), completedObjectives: new Set(), guides: {}, priceIndex: {} },
    questLine: { ignored: new Set(), failed: new Set(), done: new Set() },
    ...await import('../renderer/common/quest-filter.js'),
    compactObjectiveModel, objectiveCount, saveObjectiveCount, blockPrestigeTask: () => false,
    ...await import('../renderer/common/quest-item-dependencies.mjs'),
    api: { gotoMap: sel => calls.push(['goto', sel.id, sel.x, sel.z]), selectMap: sel => calls.push(['select', sel.id]), openLibrary: sel => calls.push(['library', sel.tab, sel.id]) },
    view,
    ...await import('../renderer/common/wiki-guides.js'), ...await import('../renderer/common/quest-guide-points.js'), state, questObjectiveModel, objectiveMapGroups, resolveQuestPoint, groupGuideImages, createQuestMapResolver, guideNavigationTarget, wireLightboxImage,
    openReferenceImage() {}, currentMapId: () => state.map, focusWorld: (x, z) => calls.push(['focus', x, z]),
    typeLabel: t => t, mapNameOf: id => id, questItemName: id => id, questOwnersOf: () => new Set(), peerPerspective: () => false,
    questCarryForTask: () => ({ empty: true }), questInventory: { create: () => { const panel = doc.createElement('div'); panel.className = 'test-inventory-panel'; return panel; } },
    ...await import('../renderer/common/quest-card.js'), questCards: { mount() {} },
    guideOf: () => guide, questRewardsHtml, demandRowsHtml, zhWikiUrl: () => 'https://example.test/', escapeHtml: String,
    wireBringRows() {}, questBringHtml: () => '', questValueHtml: () => '', wireGuideContent(card, task, mapId, guide, focus) { card.guideFocus = focus; },
    syncQuestLayer() {}, renderTaskRoute() {}, renderQuestCarry() {}, saveQuestCfg() { calls.push(['save']); return Promise.resolve(); }, refreshQuests() { calls.push(['refresh']); },
  });
  const progress = { completedObjectives: ctx.quest.completedObjectives, pausedObjectives: new Set(), objectiveSubmittedCounts: new Map() };
  Object.assign(ctx.quest, progress, { progressMode: 'regular', byMode: { regular: progress }, tasksById: new Map([[task.id, task]]) });
  vm.runInContext(source.slice(source.indexOf('function listPeersFor('),source.indexOf('function peerHiddenFor(')), ctx);
  vm.runInContext(source.slice(source.indexOf('let questItemSubmission ='), source.indexOf('function questSuppressedObjectives(')), ctx);
  const start = source.indexOf('let pendingQuestTarget = null;');
  const end = source.indexOf('/** 状态栏临时说一句话', start);
  vm.runInContext(source.slice(start, end), ctx);
  const guideStart = source.indexOf('const GUIDE_SECTIONS =');
  const guideEnd = source.indexOf('function wireGuideContent(', guideStart);
  vm.runInContext(source.slice(guideStart, guideEnd), ctx);
  ctx.selectAtlasMarker = require('../renderer/common/atlas-offset.js').selectAtlasMarker;
  const cardStart = source.indexOf('function showQuestCard(');
  const nextStart = source.indexOf('\nfunction ', cardStart + 1);
  vm.runInContext(source.slice(source.indexOf('function openQuestCatalogItem('), nextStart), ctx);
  const actualWireEnd = source.indexOf('\nfunction saveQuestCfg', guideEnd);
  const useRealGuideWire = () => vm.runInContext(source.slice(guideEnd, actualWireEnd), ctx);
  vm.runInContext(source.match(/view\.onQuestClick = [^;]+;/)[0], ctx);
  return { doc, ctx, task, state, calls, view, useRealGuideWire };
}

function objectiveLabels(container) {
  return container.querySelector('.quest-obj-list').querySelectorAll('.quest-obj-text')
    .filter(node => { const group = node.closest('.quest-objective-map-group'); return !group || group.open; })
    .map(node => node.textContent);
}

test('技能资料库传入带数字阶段的普通任务时仍能打开任务卡', async () => {
  const { doc, ctx, task } = await objectiveHarness();
  ctx.showQuestCard({ ...task, stage:4 }, null);
  assert.equal(doc.card.dataset.taskId, task.id);
  assert.ok(doc.card.querySelector('.quest-objectives'));
});

test('列表详情和地图任务卡的实际入口均默认仅展示本图目标和本图点位，按钮可展开全部', async () => {
  const { doc, ctx, task, state, calls } = await objectiveHarness();
  const detail = ctx.questDetail(task, 'mapA'); doc.root.appendChild(detail);
  ctx.showQuestCard({ id: task.id }, null);
  for (const view of [detail, doc.card]) {
    ctx.clearQuestLocation();
    const panel = view.querySelector('.quest-objectives');
    assert.ok(panel);
    assert.deepEqual(objectiveLabels(panel), ['本图与两张外图的混合目标', '本图文字目标']);
    const toggle = panel.querySelector('.quest-objectives-toggle');
    assert.equal(toggle.textContent, '展开全部目标');
    assert.equal(toggle.attributes['aria-expanded'], 'false');
    const points = panel.querySelector('.quest-obj-points').querySelectorAll('.quest-obj-point');
    assert.deepEqual(points.map(point => point.textContent), ['点位1', '点位2']);
    points[1].locate.click();
    assert.deepEqual(calls.at(-1), ['focus', 2, 3]);
    toggle.click();
    assert.equal(toggle.attributes['aria-expanded'], 'true');
    assert.equal(objectiveLabels(panel).length, 7);
    assert.ok(objectiveLabels(panel).some(text => text.includes('通用目标')));
    assert.equal(panel.querySelector('.quest-obj-points').querySelectorAll('.quest-obj-point').length, 2);
    const maps = panel.querySelectorAll('.quest-objective-map-group');
    assert.deepEqual(maps.map(group => group.dataset.mapId), ['mapB', 'mapC', 'mapD', 'mapE', '']);
    assert.ok(maps.every(group => group.open));
    toggle.click();
    assert.equal(objectiveLabels(panel).length, 2);
  }
  state.map = 'mapD';
  ctx.refreshQuestCardForMap();
  assert.deepEqual(objectiveLabels(doc.card), ['外图目标']);
  assert.equal(doc.card.querySelector('.quest-objectives-toggle').textContent, '展开全部目标');
});

test('地图点位卡在元数据前置顶命中目标，定位到实际点击的点，其余内容默认折叠', async () => {
  const { doc, ctx, task, calls } = await objectiveHarness({ guideHtml: '<p>攻略</p>', sections: [
    { title: '任务完成对话', html: '<p>任务完成</p>' },
  ] });
  const point = task.objectives[0].spots[0];
  // 即使上次打开别的卡片已经滚动，点位入口也要复位。
  doc.card.scrollTop = 380;
  ctx.showQuestCard({ id: task.id }, point);
  const focus = doc.card.querySelector('.quest-point-focus');
  assert.ok(focus);
  assert.match(doc.card.html, /id="qc-focus"[\s\S]*?坐标: 2\.0, 0\.0, 3\.0[\s\S]*?class="qg-wrap"/);
  assert.equal(doc.card.scrollTop, 0);
  assert.equal(focus.querySelector('.quest-obj-text').textContent, task.objectives[0].text);
  const points = focus.querySelectorAll('.quest-obj-point');
  assert.deepEqual(points.map(button => button.textContent), ['点位1', '点位2']);
  assert.equal(points[1].classList.contains('current'), true);
  points[1].locate.click();
  assert.deepEqual(calls.at(-1), ['focus', 2, 3]);
  assert.equal(doc.card.guideFocus.point, point);
  assert.equal(doc.card.guideFocus.index, 0);
  assert.equal(doc.card.guideFocus.container, focus);
  const panel = doc.card.querySelector('.quest-objectives');
  const at = doc.card.children.indexOf(focus);
  assert.equal(doc.card.children[at+1], panel);
  assert.equal(doc.card.children[at+2], doc.card.querySelector('.quest-card-meta'));
  assert.equal(doc.card.children[at+3], doc.card.querySelector('.test-inventory-panel'));
  assert.deepEqual(objectiveLabels(panel), []);
  const groups = panel.querySelectorAll('.quest-objective-map-group');
  assert.ok(groups.every(group => !group.open));
  assert.equal(groups[0].dataset.mapId, 'mapA');
  assert.equal(groups[0].querySelector('.quest-obj-text').textContent, '本图文字目标');
  assert.ok(!panel.querySelector('.quest-objective-navigation').open);
  assert.match(doc.card.html, /<details class="qg-block quest-dialogue"><summary class="qg-title">任务完成对话<\/summary>/);
  panel.querySelector('.quest-objectives-toggle').click();
  assert.ok(objectiveLabels(panel).includes('本图文字目标'));
  // 已隐藏/完成的命中目标仍可置顶。再次从列表打开恢复原本的本图机制。
  ctx.quest.completedObjectives.add('a');
  ctx.showQuestCard({ id: task.id }, point);
  assert.ok(doc.card.querySelector('.quest-point-focus').querySelector('.quest-obj-target'));
  assert.ok(doc.card.querySelectorAll('.quest-objective-map-group').every(group => !group.open));
  ctx.quest.completedObjectives.delete('a');
  ctx.showQuestCard({ id: task.id }, null);
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
  assert.deepEqual(objectiveLabels(doc.card), ['本图与两张外图的混合目标', '本图文字目标']);
});

test('实际地图点击入口支持复用原始点位或克隆坐标回退，拒绝歧义及跨图误命中', async () => {
  const { task, view, doc, ctx } = await objectiveHarness();
  const { taskLocation } = await import('../renderer/common/quest-filter.js');
  const item = { id: task.id, ...taskLocation(task, 'mapA') };
  assert.equal(item.spots.length, 1);
  view.onQuestClick(item, item.zones[0]);
  assert.equal(doc.card.questZone, item.zones[0]);
  assert.equal(doc.card.guideFocus.index, 0);
  const copied = { ...item.spots[0] };
  view.onQuestClick({ ...item, spots: [copied] }, copied);
  assert.equal(doc.card.questZone, item.spots[0]);
  assert.equal(doc.card.guideFocus.point, item.spots[0]);
  assert.equal(doc.card.querySelector('.quest-point-focus').querySelector('.quest-obj-text').textContent, task.objectives[0].text);
  // 点位几何相同且归属于不同目标时，坐标回退不能猜测。
  task.objectives.push({ id: 'ambiguous', text: '重叠目标', spots: [{ ...copied }] });
  view.onQuestClick({ id: task.id }, copied);
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
  view.onQuestClick(item, item.spots[0]); // 原始引用仍然精确命中
  assert.equal(doc.card.guideFocus.index, 0);
  view.onQuestClick({ id: task.id }, { ...copied, map: 'mapB' });
  assert.equal(doc.card.questZone, null);
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
  view.onQuestClick({ id: task.id }, { ...copied, x: 999 });
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
  assert.ok(objectiveLabels(doc.card).includes('本图文字目标'));
  ctx.refreshQuestCardForMap(true);
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
});

test('实际攻略接线将命中图文与图片置顶，普通任务按本图目标、库存、攻略排序', async () => {
  const guide = { map: 'mapA', guideHtml: '<p>攻略</p>', sections: [{ title: '物品收集', html: '<p>需求</p>' }] };
  const { doc, ctx, task, view, useRealGuideWire } = await objectiveHarness(guide);
  useRealGuideWire();
  let photo, otherPhoto, demand, demandBlock;
  doc.card.renderGuide = card => {
    const wrap = doc.createElement('div'); wrap.className = 'qg-wrap'; wrap.scrollTop = 150;
    const rich = doc.createElement('div'); rich.className = 'qg-rich qg-guide';
    const paragraph = doc.createElement('p'); paragraph.textContent = task.objectives[0].text;
    photo = doc.createElement('img'); photo.setAttribute('data-shot', 'target-reference');
    const other = doc.createElement('p'); other.textContent = task.objectives[2].text;
    otherPhoto = doc.createElement('img'); otherPhoto.setAttribute('data-shot', 'other-reference');
    rich.append(paragraph, photo, other, otherPhoto);
    demand = doc.createElement('div'); demand.setAttribute('data-quest-demands', '');
    demandBlock = doc.createElement('div'); demandBlock.className = 'qg-block';
    demandBlock.append(demand);
    Object.defineProperty(demand, 'parentElement', { get: () => demandBlock });
    wrap.append(rich, demandBlock); card.append(wrap);
  };
  const hit = task.objectives[0].spots[0];
  view.onQuestClick({ id: task.id, spots: [hit] }, hit);
  const focus = doc.card.querySelector('.quest-point-focus');
  const inventory = doc.card.querySelector('.test-inventory-panel');
  assert.equal(focus.querySelector('.quest-focused-guide').querySelector('img'), photo);
  assert.equal(photo.src, 'app://data/task-shots/target-reference.webp');
  assert.ok(photo.classList.contains('lightbox-trigger'));
  assert.ok(focus.parent.children.indexOf(focus) < focus.parent.children.indexOf(inventory));
  assert.ok(!otherPhoto.closest('.quest-guide-map-group').open);
  assert.equal(doc.card.scrollTop, 0);
  assert.equal(doc.card.querySelector('.qg-wrap').scrollTop, 0);
  ctx.showQuestCard({ id: task.id }, null);
  assert.equal(doc.card.querySelector('.quest-point-focus'), null);
  assert.ok(photo.closest('.quest-guide-map-group').open);
  const index = selector => doc.card.children.indexOf(doc.card.querySelector(selector));
  assert.ok(index('.quest-objectives') >= 0 && index('.quest-objectives') < index('.test-inventory-panel'));
  assert.ok(index('.test-inventory-panel') < doc.card.children.indexOf(demandBlock.parent));
  const detail = ctx.questDetail(task, 'mapA');
  assert.ok(detail.querySelector('.test-inventory-panel'));
  assert.deepEqual(objectiveLabels(detail), ['本图与两张外图的混合目标', '本图文字目标']);
});

test('完整地图/目标菜单覆盖地图超过三张、每个点位、纯文字及通用目标，执行实际跳转处理', async () => {
  const { ctx, task, calls } = await objectiveHarness();
  const panel = ctx.questObjectives(task, 'mapA');
  const menu = panel.querySelector('.quest-objective-navigation');
  assert.equal(menu.open, undefined); // details 不设置 open，浏览器默认折叠
  const mapButtons = menu.querySelectorAll('.quest-objective-map-go');
  assert.equal(mapButtons.length, 5);
  mapButtons.find(button => button.textContent.includes('mapE')).click();
  assert.deepEqual(calls.at(-1), ['select', 'mapE']);
  const points = menu.querySelectorAll('.quest-objective-point-go');
  assert.equal(points.length, 5);
  points.find(button => button.title.includes('7.0, 8.0')).locate.click();
  assert.deepEqual(calls.at(-1), ['goto', 'mapC', 7, 8]);
  points.find(button => button.title.includes('2.0, 3.0')).locate.click();
  assert.deepEqual(calls.at(-1), ['focus', 2, 3]);
  const general = menu.querySelectorAll('.quest-objective-text-go').find(button => button.textContent.includes('通用目标'));
  general.click();
  assert.equal(panel.querySelector('.quest-objectives-toggle').attributes['aria-expanded'], 'false');
  const revealed = panel.querySelectorAll('.quest-objective-map-group').find(group => group.dataset.mapId === '');
  assert.equal(revealed.open, true);
  assert.ok(revealed.children.some(row => row.classList.contains('quest-obj-target') && row.textContent.includes('通用目标')));
});

test('无本图目标、无地图的旧数据与坏坐标可查阅全部文字目标', async () => {
  const { ctx } = await objectiveHarness();
  for (const task of [{ objectives: [{ text: '交物品' }] }, { objectives: [{ text: '未知坐标', spots: [{ map: 'mapZ', x: NaN, z: 2 }] }] }]) {
    const panel = ctx.questObjectives(task, 'mapA');
    assert.deepEqual(objectiveLabels(panel), []);
    panel.querySelector('.quest-objectives-toggle').click();
    assert.equal(objectiveLabels(panel).length, 1);
    assert.equal(panel.querySelectorAll('.quest-objective-point-go').length, 0);
  }
});


test('当前地图已完成目标独立折叠，其他图可单独打开并定位', async () => {
  const { ctx, task, calls } = await objectiveHarness();
  ctx.quest.completedObjectives.add('a');
  const panel = ctx.questObjectives(task, 'mapA');
  assert.deepEqual(objectiveLabels(panel), ['本图文字目标']);
  const groups = panel.querySelectorAll('.quest-objective-map-group');
  const done = groups.find(group => group.dataset.mapId === 'mapA');
  assert.match(done.textContent, /mapA · 已完成/);
  assert.ok(!done.open);
  done.open = true;
  assert.deepEqual(objectiveLabels(panel), ['本图文字目标', '本图与两张外图的混合目标']);
  const other = groups.find(group => group.dataset.mapId === 'mapC');
  other.open = true;
  other.querySelector('.quest-obj-go').click();
  assert.deepEqual(calls.at(-1), ['goto', 'mapC', 7, 8]);
  ctx.questLine.done.add(task.id);
  panel.refreshGroups();
  assert.ok(panel.querySelectorAll('.quest-objective-map-group').find(group => group.dataset.mapId === 'mapA').open);
  assert.deepEqual(objectiveLabels(ctx.questObjectives(task, 'mapA')), []);
});


// Small DOM double for the actual lightbox and guide-grouping event handlers.
function referenceDom() {
  const doc = { activeElement: null };
  class Element {
    constructor(tag) {
      this.tagName = tag; this.ownerDocument = doc; this.children = []; this.parent = null;
      this.handlers = {}; this.attributes = {}; this.dataset = {}; this.style = {}; this.text = '';
      this.classes = new Set(); this.isConnected = true;
      this.classList = { add: x => this.classes.add(x), remove: x => this.classes.delete(x), contains: x => this.classes.has(x) };
    }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this.text = value; }
    append(...nodes) { for (const node of nodes) this.insertBefore(node, null); }
    insertBefore(node, before) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
      const index = before ? this.children.indexOf(before) : this.children.length;
      this.children.splice(index, 0, node); node.parent = this;
    }
    get childNodes() { return this.children; }
    matches(selector) {
      return selector === 'a[data-map]' ? this.tagName === 'a' && !!this.attributes['data-map'] : this.tagName === selector;
    }
    querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    getAttribute(name) { return this.attributes[name]; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; delete this[name]; }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    dispatch(type, props = {}) {
      const event = { target: this, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, ...props };
      for (const fn of this.handlers[type] || []) fn(event);
      return event;
    }
    focus() { doc.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setPointerCapture(id) { this.pointerId = id; }
    hasPointerCapture(id) { return this.pointerId === id; }
    releasePointerCapture(id) { if (this.pointerId === id) this.pointerId = null; }
  }
  doc.createElement = tag => new Element(tag);
  return doc;
}

test('玩偶和钥匙 Wiki 图片、任务配图支持点击和键盘 Lightbox，拦截外层点击', async () => {
  const { appendWikiDetails, wireLightboxImage } = await import('../renderer/common/phase6-map-ui.js');
  const doc = referenceDom();
  const calls = [];
  const open = (...args) => calls.push(args);
  for (const url of ['https://example.test/doll.png', 'app://data/wiki/key.webp']) {
    const card = doc.createElement('div');
    appendWikiDetails(card, { imageUrl: url }, () => {}, open);
    const img = card.querySelector('img');
    assert.equal(img.tabIndex, 0);
    assert.equal(img.getAttribute('role'), 'button');
    const click = img.dispatch('click');
    assert.ok(click.prevented && click.stopped);
    assert.deepEqual(calls.at(-1), [url, '刷点参考图片', img]);
    img.dispatch('keydown', { key: 'Enter' });
    assert.deepEqual(calls.at(-1), [url, '刷点参考图片', img]);
  }
  const guideImg = doc.createElement('img');
  guideImg.src = 'app://data/task-shots/example.webp';
  wireLightboxImage(guideImg, open, '攻略截图');
  assert.ok(guideImg.dispatch('keydown', { key: ' ' }).stopped);
  assert.deepEqual(calls.at(-1), [guideImg.src, '攻略截图', guideImg]);
});

test('攻略从点击位置开始循环翻页，过滤非法及重复地址、复位缩放，单图和玩家截图不串图', async () => {
  const { createReferenceLightbox, wireLightboxImage } = await import('../renderer/common/phase6-map-ui.js');
  const doc = referenceDom(), node = name => doc.createElement(name);
  const dialog = node('dialog'), win = node('window'), img = node('img'), ref = node('img');
  const viewer = createReferenceLightbox(dialog, img, node('span'), node('button'), win);
  const a = 'app://data/task-shots/a.webp', b = 'app://data/task-shots/b.webp';
  ref.src = b;
  wireLightboxImage(ref, viewer.open, '现场', [a, 'file:///secret.jpg', b, a]);
  ref.dispatch('click');
  const [prev, next, count] = dialog.children;
  assert.equal(count.textContent, '2 / 2');
  win.dispatch('keydown',{ key:'+' });
  win.dispatch('keydown',{ key:'ArrowRight' });
  assert.match(img.style.transform,/scale\(1\)/);
  assert.equal(img.src,a);
  assert.equal(count.textContent,'1 / 2');
  prev.dispatch('click');
  assert.equal(img.src,b);
  next.dispatch('click');
  assert.equal(img.src,a);
  viewer.close();
  assert.equal(doc.activeElement,ref);
  viewer.open(a, '单张', node('img'));
  assert.ok(prev.hidden && next.hidden && count.hidden);
  viewer.openCapture('data:image/png;base64,QQ==', '用户截图', ref);
  win.dispatch('keydown',{ key:'ArrowLeft' });
  assert.ok(count.hidden && img.src.startsWith('data:image/png'));
});

test('顶层 Lightbox：放大缩小、拖动、键盘复位、空白和 ESC 关闭、焦点恢复', async () => {
  const { createReferenceLightbox } = await import('../renderer/common/phase6-map-ui.js');
  const doc = referenceDom(), win = doc.createElement('window');
  const dialog = doc.createElement('dialog'), image = doc.createElement('img');
  const caption = doc.createElement('span'), close = doc.createElement('button'), trigger = doc.createElement('img');
  dialog.classList.add('hidden');
  const viewer = createReferenceLightbox(dialog, image, caption, close, win);
  viewer.open('app://data/task-shots/demo.webp', '攻略截图', trigger);
  assert.equal(dialog.open, true);
  assert.equal(doc.activeElement, close);
  assert.equal(image.src, 'app://data/task-shots/demo.webp');
  assert.equal(caption.textContent, '攻略截图');
  const wheel = dialog.dispatch('wheel', { deltaY: -100 });
  assert.ok(wheel.prevented && wheel.stopped);
  assert.match(image.style.transform, /scale\(1.15\)/);
  dialog.dispatch('wheel', { deltaY: 100 });
  assert.match(image.style.transform, /scale\(1\)/);
  image.dispatch('pointerdown', { button: 0, pointerId: 1, clientX: 10, clientY: 15 });
  image.dispatch('pointermove', { pointerId: 1, clientX: 25, clientY: 35 });
  assert.match(image.style.transform, /translate\(15px, 20px\)/);
  image.dispatch('pointerup', { pointerId: 1 });
  win.dispatch('keydown', { key: '0' });
  assert.equal(image.style.transform, 'translate(0px, 0px) scale(1)');
  assert.ok(dialog.dispatch('click', { target: image }).stopped);
  assert.equal(dialog.open, true);
  const esc = win.dispatch('keydown', { key: 'Escape' });
  assert.ok(esc.prevented && esc.stopped);
  assert.equal(dialog.open, false);
  assert.equal(doc.activeElement, trigger);
  assert.equal(image.src, undefined);
  viewer.open('https://example.test/reference.png', '刷点', trigger);
  assert.equal(image.referrerPolicy, 'no-referrer');
  dialog.dispatch('click');
  assert.equal(dialog.open, false);
  viewer.open('file:///secret.png', '', trigger);
  assert.equal(dialog.open, false);
});

test('攻略图文整体按地图分组，当前未完成图文置顶展开，已完成及无归属图可展开', async () => {
  const { questObjectiveModel, groupGuideImages } = await import('../renderer/common/phase6-map-ui.js');
  const doc = referenceDom();
  const rich = doc.createElement('section');
  const mapLink = map => { const p = doc.createElement('p'); const a = doc.createElement('a'); a.setAttribute('data-map', map); p.append(a); return p; };
  const photo = id => { const p = doc.createElement('p'); const image = doc.createElement('img'); image.src = id; p.append(image); return p; };
  const unknown = photo('unknown'), aDone = photo('done'), aTodo = photo('todo'), b = photo('other');
  const doneTitle = doc.createElement('h3'); doneTitle.textContent = '已完成的目标';
  const todoTitle = doc.createElement('h3'); todoTitle.textContent = '未完成的目标';
  rich.append(unknown, mapLink('mapA'), doneTitle, aDone, todoTitle, aTodo, mapLink('mapB'), b);
  const model = questObjectiveModel({ maps: ['mapA', 'mapB'], objectives: [
    { id: 'done', maps: ['mapA'], text: '已完成的目标' }, { id: 'todo', maps: ['mapA'], text: '未完成的目标' },
    { id: 'other', maps: ['mapB'], text: '其他图' },
  ] }, 'mapA');
  groupGuideImages(rich, model, 'mapA', id => id, entry => entry.objective.id === 'done', 'mapA、mapB');
  assert.equal(aTodo.parent, rich.children[0]);
  assert.equal(todoTitle.parent, aTodo.parent);
  assert.equal(doneTitle.parent, aDone.parent);
  assert.equal(aTodo.parent.dataset.mapId, 'mapA');
  assert.ok(aTodo.parent.open);
  assert.equal(aTodo.dataset.objectiveIndex, '1');
  for (const [block, id, label] of [[unknown, '', '通用'], [aDone, 'mapA', '已完成'], [b, 'mapB', 'mapB']]) {
    assert.equal(block.parent.tagName, 'details');
    assert.equal(block.parent.dataset.mapId, id);
    assert.ok(!block.parent.open);
    assert.ok(block.parent.children[0].textContent.includes(label));
  }
  assert.equal(rich.querySelectorAll('img').length, 4);
});


test('点位攻略只置顶命中点的图文，其他点位、同图目标和外图图文仍可折叠查看', async () => {
  const { questObjectiveModel, groupGuideImages } = await import('../renderer/common/phase6-map-ui.js');
  const doc = referenceDom();
  const rich = doc.createElement('section'), focus = doc.createElement('section');
  const first = { map: 'mapA', x: 1, z: 2, id: 'first' };
  const clicked = { map: 'mapA', x: 3, z: 4, id: 'clicked' };
  const otherMap = { map: 'mapB', x: 5, z: 6, id: 'otherMap' };
  const model = questObjectiveModel({ maps: ['mapA', 'mapB'], objectives: [
    { id: 'a', text: '取得遗失的硬盘', spots: [first, clicked, otherMap] },
    { id: 'b', text: '找到办公室钥匙', maps: ['mapA'] },
  ] }, 'mapA');
  const paragraph = (text, point) => {
    const p = doc.createElement('p'); p.textContent = text;
    if (point) {
      const link = doc.createElement('a'); link.setAttribute('data-map', point.map);
      link.setAttribute('data-marker', point.id); p.append(link);
    }
    return p;
  };
  const photo = id => { const image = doc.createElement('img'); image.src = id; return image; };
  const firstTitle = paragraph('取得遗失的硬盘', first), firstImage = photo('first');
  const clickedTitle = paragraph('取得遗失的硬盘', clicked), clickedImage = photo('clicked');
  const otherTitle = paragraph('找到办公室钥匙'), otherImage = photo('same-map-other');
  const foreignTitle = paragraph('取得遗失的硬盘', otherMap), foreignImage = photo('other-map');
  rich.append(firstTitle, firstImage, clickedTitle, clickedImage, otherTitle, otherImage, foreignTitle, foreignImage);
  groupGuideImages(rich, model, 'mapA', id => id, () => false, 'mapA、mapB', null,
    { index: 0, mapId: 'mapA', point: clicked, container: focus });
  assert.deepEqual(focus.children, [clickedTitle, clickedImage]);
  assert.deepEqual(rich.querySelectorAll('img').map(img => img.src), ['first', 'same-map-other', 'other-map']);
  assert.ok(rich.children.every(group => group.tagName === 'details' && !group.open));
  assert.equal(firstImage.parent.dataset.mapId, 'mapA');
  assert.equal(otherImage.parent.dataset.mapId, 'mapA');
  assert.equal(foreignImage.parent.dataset.mapId, 'mapB');
});

test('任务地图别名与中文关键词归一，优先真实点位，未知地图不编造坐标', async () => {
  const { createQuestMapResolver, normalizeQuestMaps, questObjectiveModel } = await import('../renderer/common/phase6-map-ui.js');
  const maps = { ground: { key: 'ground-zero', name: '中心区' }, factory: { key: 'factory', name: '工厂' }, lab: { key: 'the-lab', name: '实验室' } };
  const available = [{ id: 'halloween-factory', key: 'factory', name: '工厂疫区' }];
  const resolver = createQuestMapResolver(maps, available);
  assert.equal(resolver.resolve('65b8d6f5cdde2479cb2a3125'), 'ground');
  assert.equal(resolver.resolve('59fc81d786f774390775787e'), 'factory');
  assert.equal(resolver.resolve('halloween-factory'), 'halloween-factory');
  assert.deepEqual(resolver.fromText('在工厂疫区搜索'), ['halloween-factory']);
  const task = { maps: ['ground-zero-21'], objectives: [
    { maps: ['65b8d6f5cdde2479cb2a3125'], spots: [{ map: 'ground-zero', x: 0, z: 7 }] },
    { text: '在实验室查找线索', zones: [{ x: 0, z: 10 }] },
    { maps: ['factory', 'lab'], spots: [{ x: 1, z: 2 }] },
  ] };
  normalizeQuestMaps({ maps, tasks: [task] }, available);
  assert.deepEqual(task.maps, ['ground', 'lab', 'factory']);
  assert.equal(task.objectives[0].spots[0].map, 'ground');
  assert.equal(task.objectives[1].zones[0].map, 'lab');
  assert.equal(task.objectives[2].spots[0].map, undefined);
  assert.equal(questObjectiveModel(task, 'lab').maps[0].id, 'lab');
});

test('攻略深链优先标记 ID 或明确坐标，中文目标唯一匹配可定位，多点不盲选', async () => {
  const { questObjectiveModel, guideNavigationTarget } = await import('../renderer/common/phase6-map-ui.js');
  const a = { map: 'm', id: 'marker-a', x: 1, z: 2 }, b = { map: 'm', x: 4, z: 6 }, c = { map: 'm', x: 8, z: 9 };
  const model = questObjectiveModel({ maps: ['m'], objectives: [
    { text: '寻找科学家办公室的钥匙', spots: [a] },
    { text: '取得遗失的硬盘', spots: [b, c] },
  ] }, 'm');
  assert.equal(guideNavigationTarget(model, 'm', '其他说明', 'marker-a').point, a);
  assert.equal(guideNavigationTarget(model, 'm', '寻找科学家办公室的钥匙 📍在地图上查看').point, a);
  assert.equal(guideNavigationTarget(model, 'm', '取得遗失的硬盘').point, null);
  assert.equal(guideNavigationTarget(model, 'm', '取得遗失的硬盘', null, { x: 4, z: 6 }).point, b);
  assert.equal(guideNavigationTarget(model, 'm', '无关文字').point, null);
});


test('目标选中与图钉定位同图即时生效，跨图等待目标地图加载且不残留上一目标图钉', async () => {
  const { doc, ctx, task, state, view, calls } = await objectiveHarness();
  const panel = ctx.questObjectives(task, 'mapA'); doc.root.appendChild(panel);
  panel.querySelector('.quest-locate').click();
  assert.equal(view.questFocus.x, 1);
  assert.equal(view.questFocus.z, 2);
  assert.equal(panel.querySelector('.quest-obj-target').dataset.objectiveIndex, '0');
  const other = panel.querySelectorAll('.quest-objective-map-group').find(group => group.dataset.mapId === 'mapD');
  other.querySelector('.quest-obj-go').click();
  assert.deepEqual(calls.at(-1), ['goto', 'mapD', 40, 50]);
  assert.equal(view.questFocus.x, 1);
  state.map = 'mapD'; ctx.applyPendingQuestTarget();
  assert.equal(view.questFocus.x, 40);
  assert.equal(view.questFocus.z, 50);
  assert.equal(panel.querySelector('.quest-obj-target').dataset.objectiveIndex, '1');
  const current = ctx.questObjectives(task, 'mapD');
  assert.equal(current.querySelector('.quest-obj-target').dataset.objectiveIndex, '1');
  state.map = 'mapA';
  const text = panel.querySelectorAll('.quest-obj').find(row => row.dataset.objectiveIndex === '2');
  text.querySelector('.quest-obj-go').click();
  assert.equal(view.questFocus, null);
  assert.equal(panel.querySelector('.quest-obj-target').dataset.objectiveIndex, '2');
  text.querySelector('.quest-obj-go').click();
  assert.equal(view.questFocus, null);
  assert.equal(panel.querySelector('.quest-obj-target'), null);
  assert.equal(text.querySelector('.quest-obj-go').getAttribute('aria-pressed'), 'false');
});


test('目标行攻略按钮打开对应地图的图文并高亮原目标段落', async () => {
  const { doc, ctx, task } = await objectiveHarness({ guideHtml: '<p>攻略</p>' });
  ctx.showQuestCard({ id: task.id }, null);
  const group = doc.createElement('details'); group.className = 'quest-guide-map-group'; group.dataset.mapId = 'mapD'; group.open = false;
  const paragraph = doc.createElement('p'); paragraph.dataset.objectiveIndex = '1'; paragraph.textContent = '外图目标攻略';
  paragraph.dataset.objectiveId = task.objectives[1].id;
  paragraph.dataset.objectiveIndex = '9';
  assert.match(doc.card.html, /quest-card-header[\s\S]*info-close[\s\S]*quest-card-body/);
  const wrap = doc.createElement('div'); wrap.className = 'qg-wrap';
  wrap.scrollTop = 0; wrap.scrollHeight = 500; wrap.clientHeight = 100;
  wrap.rect = { top: 0, bottom: 100 }; paragraph.rect = { top: 140, bottom: 180 };
  group.append(paragraph); wrap.append(group); doc.card.append(wrap);
  const panel = ctx.questObjectives(task, 'mapA'); doc.root.appendChild(panel);
  const other = panel.querySelectorAll('.quest-objective-map-group').find(node => node.dataset.mapId === 'mapD');
  other.querySelector('.quest-guide-go').click();
  assert.ok(group.open);
  assert.ok(paragraph.classList.contains('quest-guide-target'));
  assert.equal(wrap.scrollTop, 80);
  assert.equal(doc.card.scrollTop, 0);
});


test('列表与详情用同一入口查看钥匙，点击普通物品仍打开物品资料', async () => {
  const { ctx, task, doc, calls } = await objectiveHarness();
  ctx.quest.dump.keyIds = new Set(['room-key']);
  task.objectives[1].itemIds = ['room-key', 'part'];
  const panel = ctx.questObjectives(task, 'mapD'); doc.root.appendChild(panel);
  const [key, part] = panel.querySelectorAll('.quest-item-icon');
  assert.deepEqual(panel.querySelectorAll('.quest-item-link').map(el=>el.dataset.itemCopy), ['room-key','part']);
  key.click();
  assert.deepEqual(calls.at(-1), ['library','keys','room-key']);
  part.click();
  assert.deepEqual(calls.at(-1), ['library','items','part']);
  ctx.openQuestCatalogItem('alternative-key', true);
  assert.deepEqual(calls.at(-1), ['library','keys','alternative-key']);
});

test('提交物品目标与隐藏地点独立，手动完成并撤销，目标物品链接打开资料库', async () => {
  const { ctx, task, doc, calls } = await objectiveHarness();
  task.objectives[1].itemIds = ['test-item'];
  const panel = ctx.questObjectives(task, 'mapD'); doc.root.appendChild(panel);
  let control = panel.querySelector('.quest-obj-complete');
  assert.ok(!control.checked);
  panel.querySelector('.quest-item-icon').click();
  assert.deepEqual(calls.at(-1), ['library','items','test-item']);
  control.checked = true; control.click();
  await vm.runInContext('questItemSubmission', ctx);
  assert.ok(ctx.quest.completedObjectives.has('b'));
  assert.ok(!ctx.quest.hiddenObjectives.has('b'));
  assert.ok(calls.some(call=>call[0]==='save'));
  panel.refreshGroups();
  const completed = panel.querySelectorAll('.quest-objective-map-group').find(g=>g.dataset.completed==='true');
  assert.ok(completed);
  control = completed.querySelector('.quest-obj-complete');
  assert.ok(control.checked);
  control.checked = false; control.click();
  await vm.runInContext('questItemSubmission', ctx);
  assert.ok(!ctx.quest.completedObjectives.has('b'));
});


test('成员调色优先级保留旧默认色，并拒绝纯绿作为成员色', async () => {
  const { effectiveMemberColor } = await import('../renderer/common/phase6-map-ui.js');
  const { peerColor } = await import('../renderer/common/room.js');
  const peer = { id: 'p', memberColor: '#AaBbCc' };
  assert.equal(effectiveMemberColor(peer, { p: '#123ABC' }), '#123abc');
  assert.equal(effectiveMemberColor(peer, { p: '#00FF00' }), '#aabbcc');
  assert.equal(effectiveMemberColor({ ...peer, memberColor: '#00ff00' }), peerColor('p'));
  assert.equal(effectiveMemberColor({ id: 'p' }), peerColor('p'));
});

test('共享钥匙去重，消耗品按各自任务和进度计算', async () => {
  const { memberCarryForMap } = await import('../renderer/common/phase6-map-ui.js');
  const objectives = [{ id: 'mine-only', type: 'mark', maps: ['test-map'], text: '标记' },
    { id: 'team', type: 'mark', maps: ['test-map'], text: '标记', count: 2, requiredKeys: [['key1', 'key2']] }];
  const tasks = [{ id: 'task', name: 'Task', maps: ['test-map'], objectives }];
  const members = [{ id: 'mine', options: { checked: new Set(['task']), hiddenObjectives: new Set(['mine-only']) } },
    { id: 'peer', options: { checked: new Set(['task']) } }];
  const result = memberCarryForMap(tasks, 'test-map', members, { itemName: id => id });
  assert.deepEqual(result.keys.map(key => [key.ids, key.taskIds]), [[['key1', 'key2'], ['task']]]);
  assert.deepEqual(result.members.map(member => member.bring.items[0].count), [2, 3]);
});


test('大地图用本局可撤点更新雷达路线，未知时回退阵营，清除时发布 null', async () => {
  const { addRouteKeys } = await import('../renderer/common/key-route.js');
  const { planRoute, extractForFaction } = await import('../renderer/common/route-planner.js');
  const { mergeExtractFactions, isCooperativeExtract, raidExtractAllowed, conditionalExit } = await import('../renderer/common/extract-merge.js');
  const { raidExtractStatuses, raidExtractStatus, extractMarkerIds } = await import('../renderer/common/phase6-map-ui.js');
  const { routeFloorKey } = await import('../renderer/common/radar-navigation.js');
  const { isRoutePoint } = await import('../renderer/common/route-planner-contract.js');
  const nodes = new Map();
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, { value: 'pmc', dataset: {}, add(o) { this.options.push(o); }, options: [{}, {}, {}], classList: { toggle() {} }, setAttribute() {} });
    return nodes.get(id);
  };
  const state = { detail: { id: 'map', extracts: [
    { id: 'pmc-door', name: 'PMC door', faction: 'pmc', position: { x: 5, z: 0 } },
    { id: 'conditional-door', name: 'Closed', faction: 'scav', position: { x: 10, z: 0 } },
    { id: 'open-door', name: 'Open', faction: 'scav', position: { x: 20, z: 0 } },
  ] } };
  const payloads = [];
  let onCancel;
  const context = vm.createContext({ $, state, quest: { dump: { tasks: [] }, pickRoute: members => members }, questLine: { done: new Set() },
    lootRoute:{plan:()=>({only:false,stops:[]})},
    ...await import('../renderer/common/door-anchors.js'), ...await import('../renderer/common/route-entrance.js'),
    ...await import('../renderer/common/quest-members.js'), ...await import('../renderer/common/phase6-map-ui.js'),
    ...await import('../renderer/common/room.js'), ...await import('../renderer/common/navigation-metrics.js'),
    currentMapId: () => state.detail.id, questSuppressedObjectives: () => new Set(),
    api: { setLocalRoute: route => { payloads.push(route); return Promise.resolve(true); } },
    view: { player: { x: 0, z: 0 }, setRoute(_plan, options) { onCancel = options.onCancel; return true; },
      cancelRouteStartPick() {}, clearRoute() { const callback = onCancel; onCancel = null; callback?.('clear'); } },
    ...require('../renderer/common/extract-eligibility'),
    lastMainState: {}, currentTravelProfile: () => null, travelText: () => '', conditionalExit, planRoute, addRouteKeys, extractForFaction, Option: class { constructor(label, value) { Object.assign(this, { label, value }); } }, mergeExtractFactions, isCooperativeExtract, raidExtractAllowed, isRoutePoint, routeFloorKey, raidExtractStatuses, raidExtractStatus, extractMarkerIds });
  vm.runInContext(source.slice(source.indexOf('let routeActive = false;'), source.indexOf('function currentMapId()')), context);
  vm.runInContext('startTaskRoute()', context);
  assert.equal(payloads.at(-1).points.at(-1).label, 'PMC door');
  assert.equal($('#route-end').options[0].textContent, '自动 · PMC door');
  assert.equal($('#route-available').hidden, true);
  state.raidExtracts = { mapId: 'map', entries: [
    { id: 'conditional-door', status: 'conditional' }, { id: 'open-door', status: 'available' },
  ] };
  vm.runInContext('renderTaskRoute(); renderTaskRoute()', context);
  assert.equal(payloads.length, 2);
  assert.equal($('#route-end').options[0].textContent, '自动 · Open');
  assert.deepEqual(JSON.parse(JSON.stringify(payloads.at(-1))), { mapId: 'map', points: [
    { x: 0, z: 0, floor: null, label: '当前位置' }, { x: 20, z: 0, floor: null, label: 'Open' },
  ] });
  assert.equal($('#route-available').textContent, '本局可撤离 1 处');
  assert.match($('#route-available').title, /Open/);
  assert.deepEqual($('#route-end').options.slice(2).map(o => o.label.split(' · ')[0]), ['Open', 'Closed', 'PMC door']);
  state.raidRole = 'scav';
  vm.runInContext("remainingRouteTaskPoints = () => { throw new Error('Scav 不应读取 PMC 任务'); }; renderTaskRoute()", context);
  assert.equal(payloads.length, 3);
  assert.equal(payloads.at(-1).faction, 'scav');
  assert.equal(payloads.at(-1).points.at(-1).label, 'Open');
  assert.equal($('#route-faction').value, 'scav');
  vm.runInContext('clearTaskRoute()', context);
  assert.equal(payloads.length, 4);
  assert.equal(payloads.at(-1), null);
  // Scav 局也能手动补选漏识别点，识别刷新只更新状态，不替换导航。
  state.raidExtracts.entries = [{ id: 'conditional-door', status: 'conditional' }];
  vm.runInContext('startTaskRoute()', context);
  assert.match($('#route-available').textContent, /暂无稳定出口/);
  assert.equal(payloads.at(-1), null);
  vm.runInContext("routeEnd = routeOptions.find(e => e.label === 'Open'); renderTaskRoute()", context);
  assert.match($('#route-end').value, /^open-door:/);
  assert.match($('#route-available').textContent, /手选.*未识别/);
  assert.equal(payloads.at(-1).fixedExit, true);
  assert.equal(payloads.at(-1).points.at(-1).label, 'Open');
  state.raidExtracts.entries.push({ id: 'open-door', status: 'unavailable' });
  vm.runInContext('renderTaskRoute()', context);
  assert.match($('#route-end').value, /^open-door:/);
  assert.match($('#route-available').textContent, /识别为关闭/);
  vm.runInContext('routeEnd = undefined; renderTaskRoute()', context);
  assert.equal($('#route-end').value, 'auto');
  assert.equal(payloads.at(-1), null);
  state.detail.extracts[1].exitPreference = 'noBackpack';
  state.cfg = { extractPreferences: { noBackpack: true } };
  vm.runInContext('renderTaskRoute()', context);
  assert.match($('#route-available').textContent, /按偏好优先 1 处/);
  assert.equal(payloads.at(-1).points.at(-1).label, state.detail.extracts[1].name);
  assert.equal(payloads.at(-1).fixedExit, undefined);
  state.cfg.extractPreferences.noBackpack = false;
  vm.runInContext('renderTaskRoute()', context);
  assert.equal(payloads.at(-1), null);
});

test('急诊室的故事按攻略八个唯一标记排序，共用定位按钮且完整显示', async () => {
  const { audit } = require('../tools/audit-quest-points');
  const id = '64f3176921045e77405d63b5';
  const { report } = audit();
  assert.deepEqual(report.find(r => r[1] === id).slice(2, 5), [3, 8, 8]);
  const dump = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/quests-dump.json')));
  require('../src/quests-data').applyQuestsOverlay(dump, path.join(__dirname, '../data'));
  const task = dump.tasks.find(t => t.id === id);
  const spots = task.objectives[0].spots;
  const ids = [...require('../data/task-guides.json').guides[id].guideHtml.matchAll(/data-marker="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(spots.map(p => p.x + ',' + p.z)).size, 8);
  assert.deepEqual(spots.map(p => p.markerId), ids);
  assert.equal(new Set(spots.map(p => p.label)).size, 8);
  const { ctx, calls, state } = await objectiveHarness();
  state.map = spots[0].map;
  for (const count of [4, 8]) {
    const panel = ctx.questObjectives({ ...task, objectives: [{ ...task.objectives[0], spots: spots.slice(0, count) }] }, state.map);
    const list=panel.querySelector('.quest-obj-list');
    const visible = () => list.querySelectorAll('.quest-obj-point').filter(p => !p.hidden);
    assert.equal(visible().length,count);
    assert.equal(panel.querySelector('.quest-point-toggle'),null);
    assert.equal(list.querySelectorAll('.quest-locate').length,1);
    assert.equal(visible().at(-1).textContent,String(count));
    list.querySelector('.quest-locate').click();
    assert.deepEqual(calls.at(-1), ['focus', spots[0].x, spots[0].z]);
  }
});

test('攻略固定导航按点位滚动、高亮、校正图片偏移，折叠和回顶可取消旧请求', async t => {
  const { indexGuidePoints, mountGuidePoints } = await import('../renderer/common/quest-guide-points.js');
  const { questObjectiveModel } = await import('../renderer/common/phase6-map-ui.js');
  const doc = objectiveDom();
  const body = doc.createElement('div'), rich = doc.createElement('div');
  body.className = 'quest-card-body';
  body.scrollTop = 0;
  doc.card.append(body);
  body.append(rich);
  const spots = [1, 2, 3].map(i => ({ map: 'm', x: i, z: i }));
  const model = questObjectiveModel({ objectives: [{ text: '收集', spots }] }, 'm');
  for (const i of [1, 2, 3]) {
    const block = doc.createElement('p');
    block.textContent = (i === 1 ? '刷点#' : '刷新点 #' ) + i;
    rich.append(block);
  }
  const indexed = indexGuidePoints(rich, model);
  assert.equal(indexed.size, 3);
  const frames = [];
  const old = global.requestAnimationFrame;
  global.requestAnimationFrame = fn => frames.push(fn);
  t.after(() => { if (old) global.requestAnimationFrame = old; else delete global.requestAnimationFrame; });
  let selected;
  mountGuidePoints(doc.card, model, indexed, null, (_, p) => { selected = p; nav.selectPoint(p); }, String);
  const nav = doc.card.querySelector('.quest-point-nav');
  assert.equal(nav.parent, body.parent);
  const blocks = body.querySelectorAll('.quest-point-section');
  const buttons = nav.querySelector('.quest-point-strip').children;
  const target = blocks[1];
  assert.equal(target.dataset.pointIndex, '2');
  target.isConnected = true;
  let top = 210;
  target.getBoundingClientRect = () => ({ top: top - body.scrollTop });
  buttons[1].click();
  assert.equal(selected, spots[1]);
  assert.equal(body.scrollTop, 210);
  assert.ok(target.classList.contains('quest-guide-target'));
  assert.equal(buttons[1].getAttribute('aria-pressed'), 'true');
  await Promise.resolve();
  top += 35;
  frames.shift()();
  assert.equal(body.scrollTop, 245);
  nav.children[1].click();
  assert.ok(blocks.every(b => !b.open));
  nav.children[1].click();
  assert.ok(blocks.every(b => b.open));
  buttons[1].click();
  nav.children[2].click();
  await Promise.resolve();
  frames.shift()();
  assert.equal(body.scrollTop, 0);
});

test('全库编号段落均有独立点位锚点，已校准的图片 ID 按攻略出现顺序重排', async () => {
  const { indexGuidePoints, orderGuideSpots } = await import('../renderer/common/quest-guide-points.js');
  const { questObjectiveModel } = await import('../renderer/common/phase6-map-ui.js');
  const { applyTaskWikiData } = await import('../renderer/common/task-wiki-data.js');
  const dump = structuredClone(require('../data/quests-dump.json'));
  require('../src/quests-data').applyQuestsOverlay(dump, path.join(__dirname, '../data'));
  applyTaskWikiData(dump, require('../data/task-spawn-images.json'));
  const { guides } = require('../data/task-guides.json');
  orderGuideSpots(dump.tasks, guides);
  let tasks = 0;
  for (const task of dump.tasks) {
    const html = guides[task.id]?.guideHtml || '';
    const numbered = /刷(?:新)?点\s*[#＃]?\s*\d+/;
    if (!numbered.test(html)) continue;
    const doc = objectiveDom(), rich = doc.createElement('div');
    for (const [, inner] of html.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)) {
      const p = doc.createElement('p');
      p.textContent = inner.replace(/<[^>]+>/g, '');
      const link = inner.match(/data-map="([^"]+)" data-marker="([^"]+)"/);
      if (link) {
        const a = doc.createElement('a');
        a.setAttribute('data-map', link[1]);
        a.setAttribute('data-marker', link[2]);
        p.append(a);
      }
      rich.append(p);
    }
    const paragraphs = rich.children.filter(p => numbered.test(p.textContent));
    if (paragraphs.length < 2) continue;
    const indexed = indexGuidePoints(rich, questObjectiveModel(task));
    const hits = paragraphs.map(p => indexed.get(p));
    assert.ok(hits.every(Boolean), task.name);
    assert.equal(new Set(hits.map(h => h.point)).size, hits.length, task.name);
    for (const [i, hit] of hits.entries()) assert.equal(hit.entry.points[i].point, hit.point, task.name);
    tasks++;
  }
  assert.ok(tasks >= 52);
});
