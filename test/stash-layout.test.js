'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createStashLayouts, snapshotLayout } = require('../src/stash-layout');
const { mergeStashResults } = require('../src/stash-shot');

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
