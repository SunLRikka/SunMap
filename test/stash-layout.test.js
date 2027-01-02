'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createStashLayouts, snapshotLayout } = require('../src/stash-layout');
const { mergeStashResults } = require('../src/stash-shot');

test('仓库图标和简称独立操作，外箱双击与格子边缘选中仍可用', async t => {
  const { createStashView, stashDetailsHtml, stashModel } = await import('../renderer/common/library-stash.js');
  for (const [key,value] of Object.entries({window:{addEventListener(){}}, localStorage:{getItem(){}}})) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key]);
  }
  const cards = { querySelectorAll:()=>[] }, info = {}, messages = [];
  const panel = {querySelectorAll:()=>[],querySelector:s=>({'.stash-cards':cards,'.stash-info':info})[s]};
  const host = {style:{setProperty(){}},querySelectorAll:()=>[],
    querySelector:s=>s==='.stash-panel' ? panel : panel.querySelector(s)};
  const draw = createStashView({host,notify:text=>messages.push(text)});
  const rows = [{id:'a'.repeat(24),name:'医疗<包>',short:'医',total:2},
    {id:'b'.repeat(24),name:'外箱',total:1,container:true}];
  const slots = rows.map((r,x)=>({x,y:0,id:r.id,w:1,h:1,count:r.total}));
  const snapshot = {mode:'pve',layout:{time:1,views:[{kind:'stash',cols:2,rows:1,slots}]},stashRows:rows};
  draw(snapshot,'');
  assert.ok(host.innerHTML.includes('data-item-label="'+rows[0].id+'" data-item-copy="医疗&lt;包&gt;"'));
  assert.ok(host.innerHTML.includes('data-item-detail="'+rows[0].id+'"'));
  assert.ok(!host.innerHTML.includes('data-item-detail="'+rows[1].id+'"'));
  const slot = i => ({dataset:{pos:'0:'+i+':0',itemId:rows[i].id}});
  panel.onclick({target:{closest:s=>s==='button'?slot(0):null}});
  assert.match(info.innerHTML,/data-item-copy="医疗&lt;包&gt;">医疗&lt;包&gt; ×2/);
  panel.ondblclick({target:{closest:()=>slot(1)}});
  assert.match(messages[0],/尚未关联/);
  const row = stashModel(snapshot,'',()=>null).rows.find(r=>r.id===rows[0].id);
  assert.match(stashDetailsHtml(row),/<h2 data-item-copy="医疗&lt;包&gt;">/);
  const style = fs.readFileSync(require.resolve('../renderer/common/stash-art.css'),'utf8');
  assert.match(style,/\.stash-art\[data-item-detail\]::before\s*\{[^}]+inset:\d+%;[^}]+pointer-events:auto/);
  assert.match(style,/small\[data-item-label\]\[data-item-copy\]\s*\{[^}]+pointer-events:auto/);
});

test('行情刷新按物品、格位与折叠组复用节点，移除过期行时不挪动其他行', async () => {
  const { refreshStashRows } = await import('../renderer/common/library-stash.js');
  const moves = [];
  function branch(dataset, children = []) {
    const host = {
      dataset, children, isEqualNode: () => true,
      get firstElementChild() { return children[0] || null; },
      get nextElementSibling() { return this.parent.children[this.parent.children.indexOf(this) + 1] || null; },
      remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
      insertBefore(node, cursor) {
        moves.push(node.dataset);
        node.remove();
        children.splice(cursor ? children.indexOf(cursor) : children.length, 0, node);
        node.parent = host;
      },
    };
    for (const node of children) node.parent = host;
    return host;
  }
  const card = (itemId, pos) => branch({itemId, pos});
  const a = card('x', '0:1:1'), b = card('x', '0:1:3'), c = card('y');
  const group = branch({section:'上交'}, [c,a,b]);
  const host = branch({}, [group]);
  const fresh = rows => branch({}, [branch({section:'上交'}, rows)]);
  refreshStashRows(host, fresh([card('x','0:1:1'),card('x','0:1:3')]));
  assert.deepEqual(moves, []);
  assert.equal(host.firstElementChild, group);
  assert.equal(group.firstElementChild, a);
  const d = card('z');
  refreshStashRows(host, fresh([card('x','0:1:3'),card('x','0:1:1'),d]));
  assert.equal(group.children[0], b);
  assert.equal(group.children[1], a);
  assert.equal(group.children[2], d);
  assert.deepEqual(moves, [b.dataset,d.dataset]);
});

test('仓库按模式和批次恢复分类、商人，缺失商人及临时跳转不回写偏好', async t => {
  const { createStashView } = await import('../renderer/common/library-stash.js');
  const { createLibraryFilterStore } = require('../renderer/common/library-filters');
  for (const [key, value] of Object.entries({ window:{addEventListener(){}}, localStorage:{getItem(){}} })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => prev ? Object.defineProperty(globalThis,key,prev) : delete globalThis[key]);
  }
  const patches = [];
  const forMode = createLibraryFilterStore({pve:{stashFilter:'custom'}},
    async patch => patches.push(patch.libraryFilters));
  const cards = {querySelectorAll:()=>[]};
  const panel = {querySelectorAll:()=>[],querySelector:s=>({'.stash-cards':cards,'.stash-info':{}})[s]};
  const host = {style:{setProperty(){}},querySelectorAll:()=>[],
    querySelector:s=>s === '.stash-panel' ? panel : panel.querySelector(s)};
  const draw = createStashView({host});
  const sale = {id:'a',name:'药品',total:1,subtotal:10,canSell:true,traderId:'doctor',source:'医生'};
  const show = (mode, time, rows = [sale], target) => draw({ mode, layout:{time}, stashRows:rows,
    saleStatus:'ready', ...forMode(mode) }, '', target);
  show('regular', 1);
  panel.onclick({target:{closest:()=>({dataset:{filter:'sell'}})}});
  panel.onchange({target:{matches:s=>s === '.stash-trader',value:'doctor'}});
  show('pve', 1);
  assert.match(host.innerHTML, /data-filter="custom" aria-pressed="true"/);
  show('regular', 2);
  assert.match(host.innerHTML, /data-filter="sell" aria-pressed="true"/);
  assert.match(host.innerHTML, /value="doctor" selected/);
  show('regular', 3, [{...sale,traderId:'other'}]);
  assert.match(host.innerHTML, /data-item-id="a"/);
  assert.doesNotMatch(host.innerHTML, /value="doctor"/);
  show('regular', 3, [sale], 'a');
  assert.match(host.innerHTML, /data-filter="all" aria-pressed="true"/);
  show('regular', 4);
  assert.match(host.innerHTML, /value="doctor" selected/);
  assert.deepEqual(patches, [{regular:{stashFilter:'sell'}},{regular:{stashTrader:'doctor'}}]);
  const material = {...sale,id:'m',name:'配方耗材',craftMaterial:true};
  panel.onclick({target:{closest:()=>({dataset:{filter:'craft'}})}});
  show('regular', 5, [sale,material]);
  assert.match(host.innerHTML,/data-filter="craft" aria-pressed="true">配方材料 1/);
  assert.match(host.innerHTML,/data-item-id="m"/);
  assert.doesNotMatch(host.innerHTML,/data-item-id="a"|class="stash-sale"/);
  panel.onclick({target:{closest:()=>({dataset:{filter:'keep'}})}});
  assert.match(host.innerHTML,/data-item-id="m"/);
  assert.doesNotMatch(host.innerHTML,/data-item-id="a"/);
});

test('仓库跨筛选搜索只临时放宽分类和出售对象，清空筛选一次重置本模式', async t => {
  const { createStashView } = await import('../renderer/common/library-stash.js');
  const { itemCategories } = await import('../renderer/common/item-categories.js');
  for (const [key,value] of Object.entries({ window:{addEventListener(){}}, localStorage:{getItem(){}} })) {
    const before = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>before ? Object.defineProperty(globalThis,key,before) : delete globalThis[key]);
  }
  const cards = { querySelectorAll:()=>[] };
  const panel = {querySelectorAll:()=>[],querySelector:s=>({'.stash-cards':cards,'.stash-info':{}})[s]};
  const host = {style:{setProperty(){}},querySelectorAll:()=>[],querySelector:s=>s==='.stash-panel' ? panel : panel.querySelector(s)};
  const rows = [
    {id:'a',name:'药品',cat:'med',total:1,subtotal:10,canSell:true,traderId:'doctor',source:'医生'},
    {id:'b',name:'钥匙',cat:'key',total:1,subtotal:15,keepReason:'任务'},
  ];
  const tree = itemCategories({items:rows,categories:['med','key'].map(id=>({id,name:id,handbook:true}))});
  const patches = [], snapshot = {mode:'pve',layout:{time:1},saleStatus:'ready',stashRows:rows,tree,
    filters:{stashFilter:'sell',stashTrader:'doctor',stashCategory:'med'},saveFilters:p=>patches.push(p)};
  let search = '钥匙';
  const draw = createStashView({host,setQuery:q=>{search=q;}});
  draw(snapshot,search);
  assert.doesNotMatch(host.innerHTML,/data-item-id="b"/);
  panel.onchange({target:{matches:s=>s==='[data-search-all]',checked:true}});
  assert.match(host.innerHTML,/data-item-id="b"/);
  draw(snapshot,'');
  assert.match(host.innerHTML,/data-category="med" aria-pressed="true"/);
  assert.match(host.innerHTML,/value="doctor" selected/);
  assert.doesNotMatch(host.innerHTML,/data-item-id="b"/);
  assert.deepEqual(patches,[]);
  draw(snapshot,search);
  panel.onclick({target:{closest:()=>({dataset:{clearFilters:''}})}});
  assert.equal(search,'');
  assert.equal(host.innerHTML.match(/class="stash-card"/g).length,2);
  assert.deepEqual(patches,[{stashFilter:'all',stashTrader:'',stashCategory:''}]);
});

function fixture() {
  const region = {kind:'container', x:10,y:10,w:40,h:30,cell:10,cols:4,rows:3};
  const frame = {regions:[region],occurrences:[{ itemId:'a',count:2,foundInRaid:true,labels:['private'],
    box:{x:30,y:20,w:10,h:20,cols:1,rows:2} }], matched:[{itemId:'a',count:2}]};
  const {views, matched} = mergeStashResults([frame,frame]);
  views.unshift({kind:'stash',frame:1,cols:10,rows:8,slots:[{id:'box',x:2,y:1,w:4,h:4,count:1}]});
  return {views,matched};
}
test('多个同尺寸容器分列，位置不叠加库存。只有确认的物品入图，保留宽高，不存截图路径和标签', t=>{
  const { views,matched }=fixture();
  assert.equal(matched[0].count,2);
  const rows=[{itemId:'a',total:2},{itemId:'box',total:1}];
  const data=snapshotLayout(views,rows,42);
  assert.equal(data.views.length,3);
  assert.deepEqual(data.views[1].slots[0],{id:'a',count:2,x:2,y:1,w:1,h:2,fir:true,uncertain:false,recorded:2});
  assert.doesNotMatch(JSON.stringify(data),/private|labels|path|pixels/);
  assert.equal(snapshotLayout(views,rows.slice(1)).views[1].slots.length,0);
  const dir=fs.mkdtempSync(require('path').join(require('os').tmpdir(),'stash-layout-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store=createStashLayouts(dir,assert.fail);
  store.set('pve',data);
  assert.throws(()=>store.link('pve',{time:0,view:1,slot:'0:2:1'},()=>true),/更新/);
  assert.throws(()=>store.link('pve',{time:42,view:1,slot:'0:2:1'},()=>false),/无法/);
  store.link('pve',{time:42,view:1,slot:'0:2:1'},id=>id==='box');
  assert.throws(()=>store.link('pve',{time:42,view:2,slot:'0:2:1'},()=>true),/已关联/);
  store.flush();
  const reloaded=createStashLayouts(dir,assert.fail);
  const next=reloaded.get('pve',{box:{total:1}});
  assert.equal(next.views[1].slots.length,0);
  assert.equal(next.links[1],'0:2:1');
  assert.equal(reloaded.get('regular',{}),null);
  reloaded.link('pve',{time:42,view:1,slot:''},()=>true);
  assert.deepEqual(reloaded.get('pve',{}).links,{});
  reloaded.set('pve',null);
  reloaded.flush();
  assert.equal(createStashLayouts(dir,assert.fail).get('pve',{}),null);
});

test('旧版仅数量可查看，禁用时不误推，可搜索容器并定位同名多处',async()=>{
  const {stashModel}=await import('../renderer/common/library-stash.js');
  const stashRows=[{id:'a',name:'电源线',total:2,subtotal:100,canSell:true},{id:'b',name:'其他',total:1,subtotal:5,keepReason:'任务'}];
  const snapshot={stashRows,saleStatus:'off'};
  const old=stashModel(snapshot,'',()=>null);
  assert.equal(old.rows[0].canSell,false);
  assert.equal(old.rows[0].spots.length,0);
  const {views}=fixture();
  const live=stashModel({...snapshot,layout:{views},saleStatus:'ready'},'容器 2',()=>null);
  assert.equal(live.rows[0].spots.length,2);
  assert.equal(live.rows[0].canSell,true);
  assert.deepEqual(live.rows.map(r=>r.matches),[true,false]);
});

test('容器截图先导入也能显示外箱图片与标签，隐藏截图号和行列，名称及标签均可搜索',async()=>{
  const {stashModel,stashDetailsHtml}=await import('../renderer/common/library-stash.js');
  const stashRows=[{id:'a',name:'药品',total:1,subtotal:10},{id:'b',name:'医疗物品箱',grid:'box.webp',total:1,subtotal:1,container:true}];
  const layout={links:{0:'1:0:0'},views:[
    {kind:'container',frame:7,slots:[{id:'a',x:2,y:3,count:1}]},
    {kind:'stash',slots:[{id:'b',x:0,y:0,count:1,tag:'日常医疗<箱>'}]},
  ]};
  for (const query of ['医疗物品箱','日常医疗']) {
    const {rows}=stashModel({stashRows,layout},query,()=>null);
    assert.equal(rows[0].matches,true);
    const html=stashDetailsHtml(rows[0]);
    assert.match(html,/data-spot="0:2:3".*box\.webp.*日常医疗&lt;箱&gt;/s);
    assert.doesNotMatch(html,/容器 1|图 7|第 4 行|第 3 列|上次识别|<箱>/);
  }
});

test('同批标签两端均唯一才关联，允许用户更改或解除，重新加载不再自动覆盖', t => {
  const { views } = fixture();
  const rows = [{ itemId: 'box', total: 2 }, { itemId: 'a', total: 2 }];
  const box = views[0].slots[0];
  box.tag = '素材+任务';
  views[0].slots.push({ ...box, x: 6, tag: '藏身处' });
  views[1].tag = box.tag;
  views[2].tag = '藏身处';
  const layout = snapshotLayout(views, rows, 42);
  assert.deepEqual(layout.links, { 1: '0:2:1', 2: '0:6:1' });
  const dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'stash-tags-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createStashLayouts(dir, assert.fail);
  store.set('pve', layout);
  store.link('pve', { time: 42, view: 1, slot: '' }, () => true);
  store.link('pve', { time: 42, view: 2, slot: '0:2:1' }, () => true);
  store.flush();
  const restored = createStashLayouts(dir, assert.fail).get('pve', { box: { total: 2 } });
  assert.deepEqual(restored.links, { 2: '0:2:1' });
  assert.equal(restored.views[1].tag, box.tag);
});

test('重复、缺失、模糊或箱种冲突不猜测，标签不沿用物品搜索的标点折叠', () => {
  const { views } = fixture();
  const rows = [{ itemId: 'box', total: 2 }];
  const [stash, a, b] = views, box = stash.slots[0];
  const links = () => snapshotLayout(views, rows, 42).links;
  box.tag = 'A-1';
  for (const value of [undefined, '', 'A1', 'a-1', 'A+1', 'A-1\n', {}, 'A-1\uFFFD']) {
    a.tag = value;
    assert.deepEqual(links(), {});
  }
  a.tag = b.tag = box.tag;
  assert.deepEqual(links(), {});
  delete b.tag;
  a.containerId = 'other';
  assert.deepEqual(links(), {});
  a.containerId = box.id;
  assert.deepEqual(snapshotLayout(views, []).links, {});
  stash.slots.push({ ...box, x: 6 });
  assert.deepEqual(links(), {});
  stash.slots[1].id = 'unchecked';
  assert.deepEqual(links(), {});
  stash.slots.pop();
  box.uncertain = true;
  assert.deepEqual(links(), {});
  box.uncertain = false;
  assert.deepEqual(links(), { 1: '0:2:1' });
});

test('仓库截图隔着弹窗，用滚动条、标签和格位校验同一外箱，重复内箱只留一份', async t => {
  const { stashModel } = await import('../renderer/common/library-stash.js');
  const cell = 20;
  const stash = (shift, other, tag = '日常医疗') => ({
    regions: [{ kind:'stash', cell, x:0, y:0, cols:10, rows:10 }],
    // 重复行本身没有纹理，不足以匹配；滑块移动 20 像素对应仓库滚动两格。
    scroll:{ x:0, top:0, phase:0, w:200, cell, thumb:{ start:shift / 2, length:100 },
      rows:Array.from({length:200}, () => Array(30).fill(12)) },
    occurrences:[tag, other].flatMap((t, i) => t ? [{ itemId:'box', tag:t, count:1,
      box:{x:80*i, y:80-shift, w:60, h:60} }] : [])
  });
  const popup = (tag, fir = false) => ({
    regions: [{ kind:'container', x:0, y:0, cols:8, rows:8, cell, w:160, h:160, tag, containerId:'box' }],
    occurrences: [{ itemId:'pill', count:1, foundInRaid:fir, box:{x:40,y:20,w:20,h:20} }],
    matched: [{ itemId:'pill', count:1, foundInRaidCount:Number(fir) }]
  });
  const batch = mergeStashResults([stash(0), popup('日常医疗'), stash(40), popup('日常医疗',true)]);
  assert.deepEqual(batch.views.map(v => v.frames), [[1,3],[2,4]]);
  assert.deepEqual(batch.matched.map(m => [m.itemId,m.count,m.foundInRaidCount]), [['box',1,0],['pill',1,1]]);
  const stock = batch.matched.map(m => ({itemId:m.itemId,total:m.count}));
  const withUses = current => {
    const frame = popup('日常医疗');
    frame.occurrences[0].condition = { current, max:8 };
    return frame;
  };
  const repeated = mergeStashResults([stash(0), withUses(2), popup('日常医疗')]);
  const dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'stash-condition-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const store = createStashLayouts(dir, assert.fail);
  store.set('pve', snapshotLayout(repeated.views, stock, 42));
  store.flush();
  const restored = createStashLayouts(dir, assert.fail).get('pve', { box:{ total:1 }, pill:{ total:1 } });
  assert.deepEqual(restored.views[1].slots[0].condition, { current:2, max:8 });
  assert.equal(restored.views[1].slots.length, 1);
  const inconsistent = mergeStashResults([stash(0), withUses(2), withUses(1), withUses(1)]);
  assert.ok(!('condition' in inconsistent.views[1].slots[0]));
  const layout = snapshotLayout(batch.views,stock,42);
  assert.deepEqual(layout.links, {1:'0:0:4'});
  const view = stashModel({layout,stashRows:[{id:'box',container:true,name:'医疗箱',subtotal:1},{id:'pill',name:'布洛芬',subtotal:1}]},'',()=>null);
  assert.deepEqual([...view.boxes.keys()], ['0:0:4']);
  assert.deepEqual(view.rows.find(r => r.id==='pill').spots.map(s => s.key), ['1:2:1']);
  const noThumb = stash(40);
  noThumb.scroll.thumb = null;
  assert.equal(mergeStashResults([stash(0),noThumb]).views.length,2);
  const wrongShift = stash(40);
  wrongShift.scroll.thumb.start = 0;
  assert.equal(mergeStashResults([stash(0),wrongShift]).views.length,2);
  const different = mergeStashResults([stash(0,'急救'),popup('日常医疗'),popup('急救')]);
  assert.equal(different.matched.find(r=>r.itemId==='pill').count,2);
  assert.deepEqual(snapshotLayout(different.views,stock,42).links, {1:'0:0:4',2:'0:4:4'});
  const same = mergeStashResults([stash(0,'日常医疗'),popup('日常医疗'),popup('日常医疗')]);
  assert.equal(same.views.length,3);
  assert.deepEqual(snapshotLayout(same.views,stock,42).links,{});
  // 同批两次拍到大半格位一致的同一箱，转走的单件不能留在总数里。
  const before = popup('日常医疗');
  before.occurrences = Array.from({length:10},(_,i)=>({
    itemId:i===9 ? 'moved' : 'pill',count:1,box:{x:(i%8)*20,y:Math.floor(i/8)*20,w:20,h:20}
  }));
  before.matched = [{itemId:'pill',count:9},{itemId:'moved',count:1}];
  const after = { ...before,occurrences:before.occurrences.slice(0,9),matched:before.matched.slice(0,1) };
  const changed = mergeStashResults([stash(0),before,after]);
  assert.equal(changed.views.length,2);
  assert.equal(changed.views[1].slots.length,9);
  assert.ok(!changed.matched.some(r=>r.itemId==='moved'));
  assert.equal(mergeStashResults([stash(0),before,popup('日常医疗')]).views.length,3);
});

test('未标箱只在内部尺寸、内容、数量都唯一时关联，不能绕过标签冲突', () => {
  const items = new Map(require('../data/economy-dump.json').items.map(i=>[i.id,i]));
  const box = [...items.values()].find(i=>i.short==='医疗箱' && i.bg==='blue');
  const pill = [...items.values()].find(i=>i.short==='布洛芬');
  const make = id => ({id,x:0,y:0,w:1,h:1,count:1});
  const outer = {kind:'stash',frame:1,cols:10,rows:12,slots:[{...make(box.id),w:3,h:3}]};
  const inner = {kind:'container',frame:2,cols:8,rows:8,slots:[make(pill.id)]};
  const links = (count=1) => snapshotLayout([outer,inner],[{itemId:box.id,total:count},{itemId:pill.id,total:1}],42,items).links;
  assert.deepEqual(links(),{1:'0:0:0'});
  assert.deepEqual(links(2),{});
  outer.slots.push({...outer.slots[0],x:3});
  assert.deepEqual(links(),{});
  outer.slots.pop();
  inner.rows = 9;
  assert.deepEqual(links(),{});
  inner.rows = 8;
  const food = [...items.values()].find(i=>i.nameEn==='Can of beef stew (Large)');
  inner.slots = [make(food.id)];
  assert.deepEqual(snapshotLayout([outer,inner],[{itemId:box.id,total:1},{itemId:food.id,total:1}],42,items).links,{});
  inner.slots = [make(box.id)];
  assert.deepEqual(links(),{});
  inner.slots = [make(pill.id)];
  outer.slots[0].tagConflict = true;
  assert.deepEqual(links(),{});
});

test('仓库支持按保留标签搜索，散开不受分类顺序影响，可按单价、总价或出售优先级排序', async () => {
  const { stashModel, orderStashRows } = await import('../renderer/common/library-stash.js');
  const stashRows = [
    {id:'a',name:'绷带',unitPrice:20,subtotal:200,customKeep:true,keepLabels:['急救','常备']},
    {id:'b',name:'药包',unitPrice:90,subtotal:90,customKeep:true,keepLabels:['常备']},
    {id:'c',name:'瓶盖',unitPrice:10,subtotal:10,canSell:true},
    {id:'d',name:'未知'},
  ];
  const {rows} = stashModel({stashRows,saleStatus:'ready'},'急救',()=>null);
  assert.deepEqual(rows.filter(r=>r.matches).map(r=>r.id),['a']);
  const run = (order,unit,depth=0) => orderStashRows(rows,order,unit,r=>r.id==='b'?0:1,depth).map(r=>r.id);
  assert.deepEqual(run('desc',true),['b','a','c','d']);
  assert.deepEqual(run('desc',false),['a','b','c','d']);
  assert.deepEqual(run('sell',false),['c','a','b','d']);
  assert.deepEqual(run('asc',true),['c','a','b','d']);
  assert.deepEqual(run('desc',false,1),['b','a','c','d']);
});
