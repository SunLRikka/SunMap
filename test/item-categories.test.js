'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {validWebp,includeStoryIcons} = require('../tools/fetch-item-icons');
const {buildStoryItems} = require('../renderer/common/story-items');
const economy = require('../data/economy-dump.json');
const stories = buildStoryItems(require('../data/storylines.json'),require('../data/storylines-branches.json'));

test('同名分类按稳定 ID 区分，直接在父级的物品、未知物品与重复需求各保留一次', async () => {
  const { itemCategories, categoryDepth, categoryTable, categoryDepthHtml } = await import('../renderer/common/item-categories.js');
  const categories = [['top','大类'],['a','同名','top'],['b','同名','top'],['c','子类','b']]
    .map(([id,name,parent])=>({id,name,parent,handbook:true}));
  const items = categories.map(({id})=>({id,name:id,cat:id}));
  const tree = itemCategories({categories,items});
  const rows = ['top','a','b','c','other','a'].map((key,i)=>({key,i}));
  for (const depth of [0,1,2,3]) {
    const view = categoryTable(tree,rows,depth,row=>row.key);
    assert.deepEqual(view.rows.map(r=>r.i).sort(),rows.map(r=>r.i));
    assert.deepEqual(view.rows.filter(r=>r.key==='a').map(r=>r.i),[1,5]);
    const path = id => view.paths[view.rows.findIndex(r=>r.key===id)].map(n=>n.id);
    assert.deepEqual(path('c'),['top','b','c'].slice(0,depth));
    assert.deepEqual(path('a'),['top','a'].slice(0,depth));
    assert.deepEqual(path('other'),depth?['uncategorized']:[]);
    assert.equal(categoryDepth(String(depth)),depth);
    assert.match(categoryDepthHtml(depth),new RegExp('value="'+depth+'" selected'));
  }
  assert.equal(categoryDepth(null),2);
  assert.equal(categoryDepth('4',0),0);
});

test('资料库四页的三级合并不漏行、不重复，展开后的首个分类遵循仓库手册顺序', async () => {
  const {itemCategories,categorySubset,categoryTable} = await import('../renderer/common/item-categories.js');
  const tree = itemCategories(economy);
  for (const rows of [economy.items,economy.ammo,economy.gear,economy.keys]) {
    const subset = categorySubset(tree,rows);
    const grouped = categoryTable(tree,rows,3);
    assert.equal(grouped.paths[0][0].id,subset.roots[0].id);
    assert.deepEqual(grouped.rows.map(r=>r.id).sort(),rows.map(r=>r.id).sort());
    for (const [index,row] of grouped.rows.entries()) {
      assert.deepEqual(grouped.paths[index].map(g=>g.id),tree.paths.get(row.id).slice(0,3).map(g=>g.id));
    }
  }
});

test('常驻手册树以分类 ID 保留展开、折叠与滚动，换选时只展开新路径', async () => {
  const { categoryTreeHtml, categoryView, restoreCategoryView } = await import('../renderer/common/item-categories.js');
  assert.match(categoryTreeHtml({nodes:new Map(),roots:[]},'',String), /id="f-category" open><summary hidden>/);
  const make = (selected, open, top) => {
    const branches = ['a','b','c'].map(id=>({
      open:open.includes(id), contains:button=>button.dataset.category===id,
    }));
    const buttons = branches.map((branch,i)=>({dataset:{category:['a','b','c'][i]},closest:()=>branch}));
    const nav = {scrollTop:top, querySelector:()=>({dataset:{category:selected},scrollIntoView(){nav.scrolled=true;}}),
      querySelectorAll:s=>buttons.filter((_,i)=>!s.includes('[open]')||branches[i].open)};
    return {querySelector:()=>nav,nav,opened:()=>buttons.filter((_,i)=>branches[i].open).map(b=>b.dataset.category)};
  };
  const saved = categoryView(make('a',['b'],75));
  const same = make('a',['a'],0), changed = make('c',[],0);
  restoreCategoryView(same,saved);
  assert.deepEqual(same.opened(),['b']);
  assert.equal(same.nav.scrollTop,75);
  assert.ok(!same.nav.scrolled);
  restoreCategoryView(changed,saved);
  assert.deepEqual(changed.opened(),['b','c']);
  assert.ok(changed.nav.scrolled);
});

test('剧情物品均有离线缩略图和大图，剧情专用道具按任务物品归类', async () => {
  const {itemCategories,categoryTreeHtml} = await import('../renderer/common/item-categories.js');
  const items = new Map(economy.items.map(i=>[i.id,i]));
  const extras = [...stories.values()].filter(i=>!items.has(i.id));
  const tree = itemCategories(economy, extras);
  const fetched = includeStoryIcons(economy.items);
  assert.equal(fetched.length,items.size+extras.length);
  assert.equal(new Set(fetched.map(i=>i.id)).size,fetched.length);
  const taskItems = tree.roots.find(c=>c.name==='任务物品');
  for (const item of stories.values()) {
    const entry = items.get(item.id) || item;
    for (const file of [entry.icon,entry.grid]) {
      assert.ok(validWebp(fs.readFileSync(require.resolve('../data/item-icons/'+file))),file);
    }
    if (entry.storyOnly) assert.ok(taskItems.items.has(entry.id));
  }
  const ammo = tree.roots.find(c=>c.name==='弹药');
  const boxes = ammo.children.find(c=>c.name==='弹药包');
  assert.ok(boxes.children.length>1);
  for (const id of boxes.items) assert.ok(items.get(id).types.includes('ammoBox'),items.get(id).name);
  for (const [label,pattern] of [['面部装备',/Death Shadow.*金色/],['战术胸挂',/Ten-Speed SF.*丛林绿/],['26×75毫米 信号弹',/信号弹（蓝）/]]) {
    const item = economy.items.find(i=>pattern.test(i.name));
    assert.ok([...tree.nodes.values()].find(c=>c.name===label).items.has(item.id));
  }
  for (const leaf of boxes.children) for (const id of leaf.items) assert.ok(ammo.items.has(id));
  const html = categoryTreeHtml(tree, boxes.children[0].id, String).replace(/data-category="[^"]+"/g,'');
  assert.doesNotMatch(html,/\[!\]|[a-f0-9]{24}/);
  assert.match(html,/弹药 › 弹药包 ›/);
  const ids = new Set(tree.roots.flatMap(c=>[...c.items]));
  for (const i of items.values()) assert.ok(ids.has(i.id), i.name);
  assert.deepEqual(tree.roots.slice(0,5).map(c=>c.name), ['武器','武器零件与配件','弹药','装备','医疗物品']);
  const {categorySubset} = await import('../renderer/common/item-categories.js');
  const keys = categorySubset(tree,economy.keys);
  assert.equal(keys.roots[0].name,'钥匙');
  assert.equal(new Set(keys.roots.flatMap(n=>[...n.items])).size,economy.keys.length);
});
