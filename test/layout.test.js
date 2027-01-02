'use strict';

/**
 * 主窗口布局的硬约束（曾经踩过：顶栏加了"常驻标注工具条"这一行之后，
 * 左右两个浮窗还钉在固定的 top: 58px，于是压住了标注工具条）。
 *
 * 正确结构：
 *   header.topbar（可能有多行：控件行 + 常驻标注工具条）
 *   #workarea            <- 侧栏挂在这一层，上沿 = 顶栏下沿（顶栏几行都不怕）
 *     aside#quest-panel  <- 绝对定位浮窗（左）
 *     main#map-root      <- 地图（MapView 会 innerHTML 它，里面**不能**放侧栏）
 *     aside#legend-panel <- 绝对定位浮窗（右）
 *   aside.statusbar
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');
const html = read('renderer/map.html');
const css = read('renderer/map.css');

test('状态栏按地图、楼层、角色和来源分工，快捷入口保持按钮语义', () => {
  const bar = html.match(/<aside class="statusbar">([\s\S]*?)<\/aside>/)[1];
  assert.doesNotMatch(bar, /st-exfil|最近撤离/);
  for (const name of ['mode','map','floor','log','shot','goon']) {
    assert.ok(bar.includes('<button type="button" id="st-' + name + '"'));
  }
  for (const name of ['map','floor']) {
    const control = name + '-choice-list';
    assert.equal(html.split('id="' + control + '"').length, 2);
    assert.equal(html.split('aria-controls="' + control + '"').length, 3);
  }
  assert.match(bar, /本局角色[\s\S]*st-role-value[\s\S]*st-role-auto/);
  for (const name of ['map','floor','role','mode']) {
    assert.match(bar, new RegExp('<button [^>]*id="st-' + name + '-auto" [^>]*aria-pressed="true">自动</button>'));
  }
  assert.match(bar, /id="st-mode-value"[\s\S]*id="status-mode"/);
  assert.match(css, /button\.status-auto\[aria-pressed="true"\]/);
  assert.match(bar, /status-location[\s\S]*st-pos[\s\S]*st-heading[\s\S]*st-source">地图来源/);
  assert.match(css, /\.status-location\s*\{[^}]*margin-left:\s*auto/);
  assert.match(bar, /status-primary[\s\S]*st-map[\s\S]*st-floor[\s\S]*st-role[\s\S]*st-goon[\s\S]*status-location[\s\S]*st-mode/);
  assert.match(css, /\.statusbar button:not\(:disabled\):hover[^}]*text-decoration: none/);
});

test('楼层自动按钮与实际名称分开更新，手选不影响按下状态', () => {
  const source = read('renderer/map.js');
  const code = source.slice(source.indexOf('function renderFloorStatus()'), source.indexOf('function pickFloor('));
  const badge = {}, display = {}, view = { floor:'auto' }, state = { cfg: { autoFloor: true } };
  const render = require('node:vm').runInNewContext(code + '\nrenderFloorStatus', {
    view, state, currentFloor: ()=>'2楼', $: () => display,
    renderStatusAuto(name, enabled) { assert.equal(name, 'floor'); badge.enabled = enabled; },
  });
  render();
  assert.deepEqual([badge.enabled,display.textContent],[true,'2楼']);
  view.floor = 'Second_Floor';
  render();
  assert.deepEqual([badge.enabled,display.textContent],[true,'2楼']);
  state.cfg.autoFloor = false;
  view.atlasLevels = {selected:'auto',label:'地下1层'};
  render();
  assert.deepEqual([badge.enabled,display.textContent],[false,'地下1层']);
});

test('主窗口：两个浮窗挂在 #workarea 下，不在地图容器里', () => {
  const iWork = html.indexOf('id="workarea"');
  const iQuest = html.indexOf('id="quest-panel"');
  const iMap = html.indexOf('id="map-root"');
  const iLegend = html.indexOf('id="legend-panel"');
  const iStatus = html.indexOf('class="statusbar"');
  for (const [name, i] of [['#workarea', iWork], ['#quest-panel', iQuest], ['#map-root', iMap], ['#legend-panel', iLegend], ['状态栏', iStatus]]) {
    assert.ok(i > 0, `map.html 里找不到 ${name}`);
  }
  // 三个都在 #workarea 里，且状态栏在它外面（顺序无所谓：侧栏是绝对定位，
  // 但 workarea 必须"包住"地图与两个侧栏，收尾的 </div> 要在状态栏之前）
  assert.ok(iWork < iMap, '#workarea 应该在 #map-root 之前');
  assert.ok(iWork < iQuest, '#quest-panel 要在 #workarea 之后（即它里面）');
  assert.ok(iWork < iLegend, '#legend-panel 要在 #workarea 之后（即它里面）');
  const workareaClose = html.indexOf('</div>', Math.max(iQuest, iMap, iLegend));
  assert.ok(workareaClose > 0 && workareaClose < iStatus, '#workarea 的 </div> 应该在状态栏之前');

  // MapView 会 this.el.innerHTML = ...（this.el = #map-root），侧栏放进去会被抹掉
  const mainStart = html.lastIndexOf('<main', iMap);
  const mainEnd = html.indexOf('</main>', iMap);
  const mapRoot = html.slice(mainStart, mainEnd);
  assert.ok(!mapRoot.includes('<aside'), '#map-root 里不能放侧栏（MapView 会重置它的 innerHTML）');
  assert.ok(!mapRoot.includes('id="quest-panel"') && !mapRoot.includes('id="legend-panel"'));

  // 顶栏里带着常驻标注工具条
  assert.match(html, /<header class="topbar">[\s\S]*?id="anno-bar"[\s\S]*?<\/header>/, '标注工具条要在顶栏里');
});

test('主窗口 CSS：侧栏用「相对 workarea」的定位，不许再写死顶栏高度', () => {
  assert.match(css, /\.workarea \{[^}]*position:\s*relative[^}]*\}/, '.workarea 必须 position: relative（侧栏的定位基准）');
  assert.match(css, /\.workarea \{[^}]*display:\s*flex[^}]*\}/, '.workarea 用 flex 行布局（地图占满剩余宽度）');
  assert.match(css, /#map-root \{[^}]*flex:\s*1[^}]*\}/, '#map-root 要吃掉剩余宽度');

  /** 取把某选择器当"基础规则"的那一条（带 position: absolute 的那条，而不是 @media 里的覆写） */
  const baseRule = (sel) => {
    const re = new RegExp(`\\${sel} \\{[^}]*\\}`, 'g');
    const all = css.match(re) || [];
    const rule = all.find((r) => /position:\s*absolute/.test(r));
    assert.ok(rule, `map.css 里找不到 ${sel} 的基础规则（position: absolute）`);
    return rule;
  };
  for (const sel of ['.legend-panel', '.quest-panel']) {
    const rule = baseRule(sel);
    assert.match(rule, /top:\s*0/, `${sel} 应该 top: 0（= workarea 上沿）`);
    assert.match(rule, /bottom:\s*0/, `${sel} 应该 bottom: 0（= workarea 下沿，正好在状态栏上方）`);
    assert.ok(!/top:\s*58px/.test(rule), `${sel} 不能再写死 top: 58px（顶栏现在有两行）`);
    assert.ok(!/bottom:\s*34px/.test(rule), `${sel} 不能再写死 bottom: 34px（状态栏高度会变）`);
  }
  assert.ok(!/top:\s*58px/.test(css), 'map.css 里不该再有 "顶栏 58px" 这种写死的偏移');
});

test('主窗口缩放后仍能调回原倍率，地图与操作按钮组可在窗口内换行', () => {
  assert.match(html, /<select id="set-ui-scale" aria-label="软件缩放">/);
  assert.doesNotMatch(css, /\.brand\s*\{[^}]*display:\s*none/);
  assert.match(css, /\.topbar-center, \.topbar \.controls\s*\{[^}]*max-width:\s*100%/);
  for (const group of ['topbar-center', 'controls']) {
    assert.match(css, new RegExp('\\.' + group + ' \\{[^}]*flex-wrap:\\s*wrap'));
  }
});

test('图例、收起按钮与路线留白共用同一个窄屏宽度，任务清单不会被筛选区挤没', () => {
  assert.match(css, /:root\s*\{[^}]*--legend-width:\s*244px/);
  assert.match(css, /@media \(max-width: 1180px\)[\s\S]*?\.workarea\s*\{\s*--legend-width:\s*210px/);
  assert.match(css, /\.legend-panel\s*\{[^}]*width:\s*var\(--legend-width\)/);
  assert.match(css, /#legend-edge\s*\{[^}]*right:\s*var\(--legend-width\)/);
  assert.match(css, /--route-legend-gutter:\s*var\(--legend-width\)/);
  assert.match(css, /\.quest-panel\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.quest-content\s*\{[^}]*min-height:\s*min\(100%, [1-9]\d*px\)/);
});

test('手动价图标查物品、名称复制，保留选用和修改按钮；道具弹窗随条目重置图名', async () => {
  const vm = require('node:vm');
  const source = read('renderer/map.js');
  const cut = (a,b) => source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  const nodes = {};
  const create = tag => ({tag,dataset:{},children:[],open:true,value:'',
    append(...nodes) { this.children.push(...nodes); }, setAttribute(k,v){this[k]=v;},
    replaceChildren(...nodes){ this.children=nodes; },querySelector:s=>get(s),focus(){}});
  const get = s=>nodes[s] ||= create(s);
  const item = { id:'a'.repeat(24),name:'长名称的物品',short:'物品',icon:'item-icon.webp' };
  const next = { ...item, id:'b'.repeat(24), name:'另一件物品' };
  const lookups = new Map(), rendered = [];
  get('#price-mode').value = 'pve';
  const context = { document:{createElement:create}, $:get, state:{cfg:{backpackPrices:{pve:{[item.id]:123}}}},
    pricePlans:()=>[], loadPriceCatalog:async()=>({items:[item],byId:new Map([[item.id,item]])}),
    queryTokens:()=>['物品'],matchFields:()=>true,lastMainState:null,ITEM_SEARCH_KEYS:[],
    api:{itemWiki:id=>new Promise(resolve=>lookups.set(id,resolve))},
    quest:{dump:{wikiItems:{[item.id]:item,[next.id]:next}}},taskWikiItemIcon:it=>it.icon,
    appendWikiButtons(slot, opts){rendered.push([opts.id,opts.en]);} };
  vm.runInNewContext(cut('function priceItemLabel(', 'function paintFoodOptions(') +
    cut('async function renderManualPrices(', 'const mirrorSettings =') +
    cut('function openQuestCatalogItem(', 'async function openLibraryMapDetail('),context);
  await context.renderManualPrices();
  const [label,choose] = get('#price-results').children[0].children;
  assert.equal(label.children[0].dataset.itemDetail,item.id);
  assert.equal(label.children[1].dataset.itemCopy,item.name);
  assert.equal(choose.textContent,'选用');
  choose.onclick();
  assert.equal(get('#price-value').value,123);
  const edit = get('#price-rows').children[0].children.find(b=>b.textContent==='修改');
  get('#price-picker').hidden=true;
  edit.onclick();
  assert.equal(get('#price-picker').hidden,false);
  context.openQuestCatalogItem(item.id);
  assert.equal(get('h3').dataset.itemCopy,item.name);
  assert.equal(get('img').dataset.itemDetail,item.id);
  const first = get('[data-item-wiki]').children[0];
  context.openQuestCatalogItem(next.id);
  const current = get('[data-item-wiki]').children[0];
  assert.notEqual(current,first);
  first.isConnected=false;
  current.isConnected=true;
  lookups.get(next.id)('next');
  lookups.get(item.id)('previous');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(rendered,[[next.id,'next']]);
  assert.equal(get('h3').dataset.itemCopy,next.name);
  assert.equal(get('img').dataset.itemDetail,next.id);
});

test('设置搜索与手动价长名称允许换行，物品图标不被长名称压扁', () => {
  assert.match(css, /#settings-hits button, \.price-item\s*\{[^}]*white-space:\s*normal[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.price-item img\s*\{[^}]*flex:\s*none/);
});

test('滚动条：暗色主题自定义（细/圆角/悬停变亮），别用原生那种又宽又亮的', () => {
  assert.match(css, /::-webkit-scrollbar \{[^}]*width:\s*\d+px/, '要有 ::-webkit-scrollbar 宽度设置');
  assert.match(css, /::-webkit-scrollbar-thumb \{[^}]*border-radius:\s*999px/, '滑块要圆角');
  assert.match(css, /::-webkit-scrollbar-thumb \{[^}]*background-clip:\s*content-box/, '用透明边框把滑块收窄，看着才细');
  assert.match(css, /::-webkit-scrollbar-thumb:hover/, '要有效果（悬停变亮）');
  assert.match(css, /::-webkit-scrollbar-track \{[^}]*background:\s*transparent/, '轨道要透明（别留一条浅灰槽）');
  // 注意：一旦写了标准属性 scrollbar-width/scrollbar-color，Chromium 会忽略上面的 ::-webkit-* 规则
  assert.ok(!/scrollbar-width\s*:/.test(css), '别同时写 scrollbar-width（会让上面的规则失效）');
  assert.ok(!/scrollbar-color\s*:/.test(css), '别同时写 scrollbar-color（会让上面的规则失效）');
});

test('拖窗口改大小：底图 viewBox 与覆盖层（标记/玩家）必须按新尺寸重算', () => {
  // 踩过：主窗口拖右下角放大后，底图（SVG viewBox 是渲染那一刻写死的）被
  // preserveAspectRatio 整体缩放居中，而覆盖层里的屏幕坐标、贴着右边缘的图例都还在原处 ——
  // 看着就是"图例和地图背景错位"。修法是尺寸一变就重画一次。
  const mv = read('renderer/common/map-view.js');
  // 2026-11-15：覆盖层重绘改成「合帧」（rAF 合并），但**尺寸变化必须同步重画** ——
  // 底图刚按新 viewBox 画完、覆盖层要是等下一帧，中间会有一帧"图"和"标记"错位
  // （验收里就是玩家标记停在上一个中心）。所以这里要求 handleResize 调的是
  // #renderOverlayNow()（同步），不是 #renderOverlay()（排队）。
  assert.match(mv, /handleResize\(\)\s*\{\s*this\.#requestRender\(\)/, '调整尺寸须复用渲染队列');
  assert.match(mv, /#requestRender\(\) \{[\s\S]{0,500}?#renderTransform\(\)[\s\S]{0,200}?#renderOverlayNow\(\)/,
    '底图与覆盖层须在同一帧更新');
  assert.match(mv, /new ResizeObserver\(\(\) => this\.handleResize\(\)\)/, '缺少 ResizeObserver 兜底');
  assert.match(mv, /_resizeObserver\.observe\(this\.container\)/, 'ResizeObserver 要观察地图容器');

  const js = read('renderer/map.js');
  assert.match(js, /addEventListener\('resize', \(\) => view\.handleResize\(\)\)/, '主窗口要显式接一次 window resize');
});

test('主窗口没有"图钉化（置顶）"功能：按钮 / 渲染层 / IPC / preload 四处都不许回来', () => {
  const js = read('renderer/map.js');
  const main = read('main.js');
  const pre = read('preload.js');
  // 按钮没了
  assert.ok(!html.includes('btn-pin'), 'map.html 里不该再有 #btn-pin');
  assert.ok(!html.includes('图钉化'), 'map.html 里不该再出现"图钉化"');
  // 渲染层接线没了
  assert.ok(!js.includes("'#btn-pin'"), 'map.js 里不该再有 #btn-pin 的接线');
  assert.ok(!js.includes('togglePin'), 'map.js 里不该再调 togglePin');
  // 主进程不再提供置顶 IPC
  assert.ok(!main.includes("'window:pin'"), 'main.js 里不该再注册 window:pin');
  assert.ok(!main.includes('pinnedState'), 'main.js 里不该再有 pinnedState');
  assert.ok(!/mainWin\.setAlwaysOnTop\(/.test(main), '主窗口不该再被置顶（setAlwaysOnTop 只属于悬浮雷达）');
  assert.ok(!pre.includes('togglePin'), 'preload 不该再暴露 togglePin');
  // 雷达的置顶必须保留（那是悬浮窗能显示在游戏上的前提）
  assert.ok(main.includes("miniWin.setAlwaysOnTop(true, 'screen-saver')"), '雷达仍要置顶');
});
