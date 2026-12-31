'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {validWebp,includeStoryIcons} = require('../tools/fetch-item-icons');
const {buildStoryItems} = require('../renderer/common/story-items');
const economy = require('../data/economy-dump.json');
const stories = buildStoryItems(require('../data/storylines.json'),require('../data/storylines-branches.json'));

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
