'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(require.resolve('../renderer/library.js'),'utf8');
const section = (start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const format = section('function escapeHtml(', 'function offersCell(') + section('function countText(', 'function pctInt(');

test('资料库收到同值配置或修改未启用译名时保留输入，切换方案或改当前译名才刷新', () => {
  const { activeNameSignature } = require('../renderer/common/display-names');
  const applied = [];
  let invalidations = 0;
  const observe = vm.runInNewContext(section('function collectionStateChanged(', 'function invalidateCollection(') +
    'collectionStateChanged', {
    state:{tab:'items'}, syncAppearance(){}, mascotActive:()=>false, syncTraderCostume(){}, mountedPlayerEditor:null,
    ritualUI:{observe(){}}, document:{body:{classList:{toggle(){}}}},
    AquaDisplayNames:{activeNameSignature, setNameScheme: names => applied.push(names.active)},
    invalidateCollection(){ invalidations++; },
  });
  const broadcast = (active,text)=>observe({ config:{nameSchemes:{active,schemes:[{name:'自用',text}]}} });
  broadcast('default','');
  broadcast('default','');
  broadcast('default','boss/tagilla = 大锤');
  assert.equal(invalidations,1);
  broadcast('自用','boss/tagilla = 大锤');
  broadcast('自用','boss/tagilla = 大锤');
  broadcast('自用','boss/tagilla = 塔吉拉');
  assert.deepEqual(applied,['default','自用','自用']);
  assert.equal(invalidations,3);
});

test('收藏和勾选复用当前详情，外部库存变化重新取数，两种刷新都恢复滚动位置', async () => {
  const table = { scrollTop:85, scrollLeft:13 }, body = { scrollTop:46 };
  const calls = [];
  const redraw = vm.runInNewContext(section('function renderKeepCollectionScroll(', 'function collectionTools(') +
    'renderKeepCollectionScroll', {
    state:{tab:'collect'}, $:sel=>sel==='#list-host'?{querySelector:()=>table}:body,
    async render(localEdit) { calls.push(localEdit); table.scrollTop=table.scrollLeft=body.scrollTop=0; },
  });
  for (const patch of [true,undefined]) {
    redraw(patch);
    await Promise.resolve();
    assert.deepEqual([table.scrollTop,table.scrollLeft,body.scrollTop],[85,13,46]);
  }
  assert.deepEqual(calls,[true,false]);
});

test('从制作查看多件材料，关闭一次即恢复页码、搜索、选中项、双向滚动和焦点', () => {
  const table = { scrollTop:524, scrollLeft:30 };
  const body = { scrollTop:25 };
  const make = () => ({ childNodes:[{}], replaceChildren(...nodes){this.childNodes = nodes;},
    querySelectorAll:()=>[table],querySelector:()=>body,classList:{toggle(){}} });
  const host = make(), detail = make(), q = {}, search = {}, back = {};
  const original = host.childNodes[0], panel = detail.childNodes[0];
  host.scrollTop = 58;
  const state = { tab:'craft', q:'电线', mode:'regular', temporaryFilter:true, returnQuery:{q:'旧搜索'},
    pages:{craft:3}, sel:{craft:'recipe'}, playerContexts:new Map(), data:{economy:{}}, searchAll:true };
  let focused = false, calls = 0;
  const api = vm.runInNewContext(section('let detailMarkup, materialPreview','function showMaterialPreview') +
    '({ openLibraryItem, closeLibraryDetail })', {
    state, document:{activeElement:{isConnected:true,focus(){focused=true;}}}, itemById:()=>({}), collectionTab:()=>false,
    $:sel=>({'#list-host':host,'#detail':detail,'#q':q,'#library-search-all':search,'#material-back':back,'#detail .detail-body':body}[sel]),
    onGoto(o) {
      calls++;
      state.tab = o.tab;
      state.searchAll = false;
      state.q = '';
      state.returnQuery = null;
      host.replaceChildren({});
      detail.replaceChildren({});
      state.pages.craft = 1;
      state.sel.craft = null;
      host.scrollTop = body.scrollTop = table.scrollTop = table.scrollLeft = 0;
    },
    TABS:[{id:'craft',label:'制作',ph:'搜索配方'}], listPages:new Map(), pendingGoto:null, renderSeq:0,
    paintTabs(){}, paintMode(){}, paintListChoice(){}, restoreLibraryFilters(){},
  });
  api.openLibraryItem('a');
  api.openLibraryItem('b');
  assert.equal(calls,2);
  assert.equal(back.hidden,false);
  api.closeLibraryDetail();
  assert.equal(back.hidden,true);
  assert.equal(state.tab,'craft');
  assert.equal(state.sel.craft,'recipe');
  assert.equal(state.pages.craft,3);
  assert.equal(state.returnQuery.q,'旧搜索');
  assert.equal(q.value,'电线');
  assert.equal(search.checked,true);
  assert.equal(original,host.childNodes[0]);
  assert.equal(panel,detail.childNodes[0]);
  assert.deepEqual([host.scrollTop,body.scrollTop,table.scrollTop,table.scrollLeft],[58,25,524,30]);
  assert.ok(focused);
});

test('收集行名称复制全名、图标打开详情，详情头图独立放大', () => {
  const item = {id:'abc',name:'短<枪>',icon:'abc.webp'};
  const f = vm.runInNewContext(format+section('function libraryIconHtml(', 'function storyBadge(')+
    section('function itemNameHtml(', 'let chartWindow')+'({itemNameHtml,itemIconHtml})', {
    state:{tab:'collect'},PRICE_TABS:['items'],itemById:()=>item,storyBadge:()=>'',itemArt:()=>({sources:['abc.webp']}),
  });
  const html = f.itemNameHtml(item,item.name,'简称');
  assert.match(html,/data-item-copy="短&lt;枪&gt;"/);
  assert.match(html,/data-item-detail="abc"/);
  assert.match(f.itemIconHtml(item,'big'),/data-act="item-zoom".*<img/);
});

test('获取渠道分类收起，配方工具显示角标，解锁按钮只跳任务', async () => {
  const panel = vm.runInNewContext(section('function supplyPanel(', 'function bindItemSupply(')+'supplyPanel("x")',
    {state:{data:{}}});
  for (const kind of ['fir','craft','trade']) assert.ok(panel.includes('<details class="'+kind+'-source"'));
  const { recipeCard } = await import('../renderer/common/price-reason.js');
  const id = 'a'.repeat(24), task = 'b'.repeat(24);
  const names = { image:()=> 'app://data/item-icons/tool.webp', item:()=> '工具', task:()=> '前置任务',
    recipe:()=>({taskIds:[task],mats:[{id,name:'工具',count:1,tool:true}]}) };
  const html = recipeCard({kind:'craft',recipeId:'r'},String,names);
  assert.match(html,/class="recipe-tool"[^>]+不计入材料成本/);
  assert.ok(html.includes('data-kind="task" data-id="'+task+'">前置任务'));
  assert.doesNotMatch(html,/中文 Wiki|英文 Wiki/);
});

test('账本和物品详情的配方可折叠材料，保留产物、解锁、成本及毛利，长清单默认收起', async () => {
  const { marketRecipeCard } = await import('../renderer/common/price-reason.js');
  const id = 'c'.repeat(24), task = 'e'.repeat(24);
  const render = count => marketRecipeCard({id:'r',stationId:'s',reward:[{item:id,count:2}]},String,{
    image:()=> 'app://data/item-icons/tool.webp', item:()=> '产物', task:()=> '前置任务',
    recipe:()=>({label:'工作台 2 级',taskIds:[task],mats:Array(count).fill({id,count:1,unit:10}),
      complete:true,cost:count*10,value:100,profit:100-count*10}),
  },id);
  const long = render(5);
  assert.match(long, /工作台 2 级.*前置任务.*<details class="recipe-materials"><summary>材料明细 · 5 项/);
  assert.match(long, /<\/details><div class="price-material product">.*产物.*×2.*成本 50 ₽.*毛利 \+50 ₽/);
  assert.match(render(1), /<details class="recipe-materials" open>/);
});

test('S1 只读索引按条件和材料去重，保留工具、旧物品名称，不混入 PVPS', () => {
  const { previousOnly } = require('../tools/build-market-baseline');
  const unchanged = {mode:'pve',id:'old',stationId:'s',level:1,reward:[{item:'same',count:1}],require:[{item:'a',count:1},{item:'b',count:2}]};
  const removed = {...unchanged,reward:[{item:'old',count:1}],require:[{item:'a',count:2},{item:'tool',tool:true,count:1}]};
  const inputs = [['craft','s',1,'old',1,[['a',2]]]];
  const archive = previousOnly({barters:[],crafts:[unchanged,removed,removed]},
    {barters:[],crafts:[{...unchanged,id:'new',require:[...unchanged.require].reverse()},{...removed,mode:'regular'}]},
    'pve',inputs,new Map([['old','旧产物']]));
  assert.deepEqual(archive.rows,[[0,[['tool',1]]]]);
  const state = {mode:'pve', data:{marketBaseline:{season:2,previousRecipes:{pve:archive},inputs:{pve:inputs}}}};
  const render = vm.runInNewContext(format+section('function previousRecipesHtml(', 'function renderRecipes(')+'previousRecipesHtml',
    {state,itemById:id=>id==='old'?null:{name:id},stationLabel:()=> '工作台',matchText:(s,q)=>s.includes(q)});
  assert.equal(render(true),'');
  state.libraryLegacyRecipes = true;
  assert.equal(render(false),'');
  assert.equal(render(true,'other'),'');
  const html = render(true,'s','旧产物');
  assert.match(html,/只读参考.*工作台.*工具.*tool.*旧产物/);
  assert.doesNotMatch(html,/favorite-craft|<button|data-item-detail|毛利/);
  state.mode = 'pvps';
  assert.match(render(true),/未收录 S1 赛季服配方/);
  assert.equal(require('../renderer/common/field-contract').libraryLegacyRecipes,false);
});
