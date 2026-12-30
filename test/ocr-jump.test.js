'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('F3 只允许当前浮窗按结果跳转，任务聚焦主图，设施清旧过滤并切模式', () => {
  const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const start = source.indexOf("ipcMain.handle('ocr:jump'");
  const block = source.slice(start, source.indexOf('\n  });', start) + 6);
  const sent = [], sender = {};
  let jump, options;
  require('node:vm').runInNewContext(block, {
    ipcMain:{ handle:(_,cb)=>{jump=cb;} }, ocrPriceWin:{webContents:sender}, hideOcrPriceWin(){},
    mainWin:{webContents:{send:(channel,target)=>sent.push([channel,target.id])}}, focusMainWindow:()=>true,
    openLibrary:o=>{options=o;}, ocrPricePayload:{mode:'pve',needs:{rows:[
      {kind:'task',questId:'q'}, {kind:'hideout',moduleId:'workbench'} ]}},
  });
  assert.equal(jump({sender:{}},0),false);
  assert.equal(jump({sender},2),false);
  assert.equal(jump({sender},0),true);
  assert.deepEqual(sent,[['library:map-detail','q']]);
  assert.equal(jump({sender},1),true);
  const lib = fs.readFileSync(path.join(__dirname,'../renderer/library.js'),'utf8');
  const state = {mode:'regular',q:'a',sel:{},filters:{hideoutStatus:'max'},pages:{}};
  const body = lib.slice(lib.indexOf('function applyGoto('),lib.indexOf('function selectById('));
  require('node:vm').runInNewContext(body+'\napplyGoto(options)',{
    state,options,TABS:[{id:'hideout'}],lsSet(){},LS_MODE:'mode',paintMode(){},$:()=>({}),
  });
  assert.equal(state.mode,'pve');
  assert.equal(state.q,'');
  assert.equal(state.filters.hideoutStatus,'');
  assert.equal(state.sel.hideout,'workbench');
});

test('F3 价格报告等待详情异步挂载后展开定位，切换物品和普通跳转不抢位置', async () => {
  const lib = fs.readFileSync(path.join(__dirname, '../renderer/library.js'), 'utf8');
  const pending = [], scrolls = [];
  const state = { mode: 'regular', tab: 'items', priceReasons: true, q: '上次搜索', sel: {}, pages: {},
    data: { economy: { items: [{ id: 'saline' }], keys: [{ id: 'key' }] } } };
  const panel = { open: false, scrollIntoView(opts) { scrolls.push([this.open, opts.block]); } };
  const host = { dataset: {}, replaceChildren() {}, isConnected: true,
    querySelector(selector) { assert.equal(selector, '.price-reason'); return panel; } };
  const { applyGoto, updatePriceReason } = require('node:vm').runInNewContext(
    lib.slice(lib.indexOf('function applyGoto('), lib.indexOf('function onGoto(')) +
    lib.slice(lib.indexOf('let priceReasonSeq'), lib.indexOf('function hideDetail(')) +
    '({ applyGoto, updatePriceReason })', {
      state, TABS: [{ id: 'items' }, { id: 'keys' }], lsSet() {}, LS_MODE: 'mode', paintMode() {}, $: () => host,
      api: { priceInsight: () => new Promise(resolve => pending.push(resolve)) },
      escapeHtml: String, priceReasonHtml: r => r.summary,
    });
  const show = (id, mode, priceReport) => {
    applyGoto({ tab: 'items', id, mode, priceReport });
    assert.equal(state.q, '');
    host.dataset = { priceItem: state.sel[state.tab], mode: state.mode };
    return updatePriceReason();
  };
  const stale = show('key', 'regular', true);
  const selected = show('saline', 'pve', true);
  assert.equal(state.mode, 'pve');
  assert.equal(state.sel.items, 'saline');
  pending.shift()({ summary: '过期' });
  await stale;
  assert.equal(panel.open, false);
  pending.shift()({ summary: '当前报告' });
  await selected;
  assert.deepEqual(scrolls, [[true, 'start']]);
  panel.open = false;
  const normal = show('saline', 'pve', false);
  pending.shift()({ summary: '普通详情' });
  await normal;
  assert.equal(panel.open, false);
  assert.equal(scrolls.length, 1);
});
