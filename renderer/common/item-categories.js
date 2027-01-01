import { handbookOrder } from './handbook-order.js';
const clean = name => String(name || '').replace(/\[!\]/g, '').trim().replaceAll('&','与').replace('Battle Pass','战斗通行证');
const missing = name => !name || /^[a-f0-9]{24}$/i.test(name);
const order = new Intl.Collator('zh-CN',{numeric:true});

export function itemCategories(economy, extras = []) {
  const nodes = new Map();
  for (const c of economy.categories || []) if (c.handbook) {
    nodes.set(c.id,{id:c.id,name:clean(c.name),parent:c.parent,children:[],items:new Set()});
  }
  const find = name => [...nodes.values()].find(c => c.name === name);
  const boxes = find('弹药包'), quests = find('任务物品');
  const other = { id:'uncategorized', name:'未分类', children:[], items:new Set() };

  const caliber = item => item?.name.match(/^(?:\.\d+\s*[A-Za-z0-9]+|\d+(?:\.\d+)?(?:x|\/)\d+(?:mm)?)/i)?.[0];
  const orphaned = [];
  const examples = new Map();
  for (const it of [...economy.items, ...extras]) {

    const groups = [it.cat,...(it.cats || []),(it.storyOnly || it.taskOnly) && quests?.id].map(id=>nodes.get(id)).filter(Boolean);
    // 手册里缺名的根节点混有信号弹、弹药包和装备，不能按第一件物品命名整个分支。
    if (!groups.length || groups.every(g=>!g.parent && missing(g.name))) {
      orphaned.push(it);
      continue;
    }
    for (const node of groups) {
      if (!node.parent && missing(node.name)) continue;
      node.items.add(it.id);
      if (!examples.has(node.id)) examples.set(node.id,it);
    }
  }
  for (const node of nodes.values()) {
    if (!missing(node.name)) continue;
    const sample = examples.get(node.id);
    // 新版手册部分弹药包分类只返回 ID，口径从它实际包含的弹药名称取得。
    node.name = node.parent === boxes?.id && caliber(sample) || '其他';
  }
  for (const item of orphaned) {
    const types = item.types || [];
    const group = types.includes('glasses') ? find('眼部装备') :
      types.includes('grenade') ? find('投掷物') :
      types.includes('keys') ? find('钥匙') :
      types.includes('mods') ? find(/供弹包|弹匣/.test(item.name) ? '弹匣' : '武器零件与配件') :
      types.includes('ammo') && !/信号弹/.test(item.name) ? find('弹药') :
      /已密封|装备箱|Twitch|LATAM/.test(item.name) ? find('密封容器') :
      types.includes('ammoBox') ? [...nodes.values()].find(n=>n.parent===boxes?.id && n.name===caliber(item)) || boxes :
      types.includes('ammo') && /信号弹/.test(item.name) ? find('26×75毫米 信号弹') :
      types.includes('rig') ? find('战术胸挂') : types.includes('wearable') && /面具|面罩|面甲/.test(item.name) ? find('面部装备') : null;
    (group || other).items.add(item.id);
  }
  if (other.items.size) nodes.set(other.id,other);
  const roots = [];
  for (const node of nodes.values()) {
    const seen = new Set([node.id]);
    let parent = nodes.get(node.parent);
    while (parent && !seen.has(parent.id)) {
      for (const id of node.items) parent.items.add(id);
      seen.add(parent.id);
      parent = nodes.get(parent.parent);
    }
    if (parent) node.parent = null;
  }
  for (const node of nodes.values()) {
    if (node.items.size) (nodes.get(node.parent)?.children || roots).push(node);
  }
  const sort = list => {
    list.sort((a,b)=>(handbookOrder[b.id] ?? -1) - (handbookOrder[a.id] ?? -1) || order.compare(a.name,b.name));
    for (const node of list) sort(node.children);
  };
  sort(roots);
  const paths = new Map();
  const visit = (list, parent = []) => {
    for (const node of list) {
      const path = [...parent, node];
      for (const id of node.items) if ((paths.get(id)?.length || 0) < path.length) paths.set(id, path);
      visit(node.children, path);
    }
  };
  visit(roots);
  return { nodes, roots, paths };
}

// 复用手册层级，只统计当前分页或仓库中出现的物品。
export function categorySubset(tree, rows) {
  const nodes = new Map();
  for (const { id } of rows) {
    for (const node of tree.paths.get(id) || []) {
      if (!nodes.has(node.id)) nodes.set(node.id, { ...node, items:new Set(), children:[] });
      nodes.get(node.id).items.add(id);
    }
  }
  const pick = list => list.filter(n=>nodes.has(n.id)).map(node=>{
    const copy = nodes.get(node.id);
    copy.children = pick(node.children);
    return copy;
  });
  return { nodes, roots:pick(tree.roots), paths:tree.paths };
}

const depths = ['直接散开','按大类合并','按子类合并','精细分类'];
export function categoryDepth(value, fallback = 2) {
  return /^[0-3]$/.test(String(value)) ? Number(value) : fallback;
}

export function categoryDepthHtml(depth, scope) {
  const attrs = scope === 'stash' ? 'class="category-depth stash-depth" aria-label="仓库分组"' :
    'class="category-depth" aria-label="物品分组"';
  return '<select '+attrs+'>' +
    depths.map((name,i)=>'<option value="'+i+'"'+(i===depth?' selected':'')+'>'+name+'</option>').join('') + '</select>';
}

// 分页前先把同组物品排在一起。页首跨组时重新带出标题，行号仍只对应该页的物品。
export function categoryTable(tree, rows, depth, idOf) {
  const ordered = [], paths = [];
  function visit(groups, parents) {
    for (const {node,rows,children} of groups) {
      const path = node ? [...parents,{id:node.id,name:node.name,count:rows.length}] : parents;
      if (children.length) visit(children,path);
      else for (const row of rows) { ordered.push(row); paths.push(path); }
    }
  }
  visit(categoryGroups(tree,rows,depth,idOf),[]);
  return { rows:ordered, paths };
}

// 一级只取手册大类。物品同时属于多条路径时沿用手册已选的最深路径，避免重复计价。
// 按手册顺序合并，组内沿用调用方的价格或名称排序。返回的叶组可直接用于卡片或分页表格。
const ranks = new WeakMap();
export function categoryGroups(tree, rows, depth, idOf = row => row.id, fallback) {
  if (!depth || !rows.length) return [{ rows, children:[] }];
  let rank = tree && ranks.get(tree);
  if (!rank) {
    rank = new Map();
    const collect = nodes => nodes.forEach(n=>{ rank.set(n.id, rank.size); collect(n.children); });
    if (tree) { collect(tree.roots); ranks.set(tree,rank); }
  }
  const root = { groups:new Map() };
  for (const row of rows) {
    const path = tree?.paths.get(idOf(row)) || fallback?.(row) || [{ id:'uncategorized', name:'未分类' }];
    let branch = root;
    for (let level = 0; level < depth; level++) {
      const node = path[level];
      if (!branch.groups.has(node?.id)) branch.groups.set(node?.id, { node, rows:[], groups:new Map() });
      branch = branch.groups.get(node?.id);
      branch.rows.push(row);
      // 物品可能直接挂在含子类的父分类下，保留无标题的叶组，避免漏掉这部分行。
      if (!node) break;
    }
  }
  function finish(parent) {
    const groups = [...parent.groups.values()];
    return groups.sort((a,b)=>(rank.get(a.node?.id) ?? Infinity) - (rank.get(b.node?.id) ?? Infinity))
      .map(g=>({ node:g.node, rows:g.rows, children:finish(g) }));
  }
  return finish(root);
}

export function appendCategoryGroups(host, groups, folded, appendRows) {
  for (const {node, rows, children} of groups) {
    let content = host;
    if (node) {
      const section = document.createElement('details'), heading = document.createElement('summary');
      section.className = 'category-section';
      section.dataset.section = node.id;
      section.open = !folded.has(node.id);
      section.ontoggle = () => {
        if (section.isConnected) section.open ? folded.delete(node.id) : folded.add(node.id);
      };
      heading.textContent = node.name + ' · ' + rows.length;
      section.append(heading);
      host.append(section);
      content = section;
    }
    if (children.length) appendCategoryGroups(content,children,folded,appendRows);
    else appendRows(content,rows);
  }
}

export function categoryTreeHtml(tree, selected, esc, id = 'f-category') {
  const current = tree.nodes.get(selected);
  const path = [];
  for (let node = current; node; node=tree.nodes.get(node.parent)) path.unshift(node);
  const button = (id,label,count) => '<button type="button" data-category="'+esc(id)+'" aria-pressed="'+(id===selected)+'">'+
    esc(label)+(count ? '<small>'+count+'</small>' : '')+'</button>';
  function branch(node) {
    const own = button(node.id,node.name,node.items.size);
    if (!node.children.length) return '<div class="category-leaf">'+own+'</div>';
    return '<details'+(path.includes(node)?' open':'')+'><summary>'+own+'</summary><div>'+node.children.map(branch).join('')+'</div></details>';
  }
  return '<details class="item-category-tree" id="'+esc(id)+'" open><summary hidden>分类　'+esc(path.map(n=>n.name).join(' › ') || '全部分类')+
    '</summary><nav aria-label="物品分类">'+button('','全部分类')+tree.roots.map(branch).join('')+'</nav></details>';
}

export function categoryBrowser(scope, initial = 2) {
  const key = scope + '.depth';
  const folded = new Set();
  let depth = categoryDepth(globalThis.localStorage?.getItem(key),initial), selected = '';
  function draw(filters, host, tree, all, rows, appendRows, onChange) {
    const subset = categorySubset(tree,all);
    const current = subset.nodes.get(selected);
    selected = current?.id || '';
    const view = categoryView(filters.querySelector('.item-category-tree'));
    const esc = text => String(text).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    filters.innerHTML = categoryDepthHtml(depth) + categoryTreeHtml(subset,selected,esc,scope+'-category');
    restoreCategoryView(filters.querySelector('.item-category-tree'),view);
    const depthSelect = filters.querySelector('.category-depth');
    depthSelect.onchange = () => {
      depth = categoryDepth(depthSelect.value);
      localStorage.setItem(key,String(depth));
      onChange();
    };
    filters.onclick = event => {
      const choice = event.target.closest('[data-category]');
      if (!choice) return;
      event.preventDefault();
      selected = choice.dataset.category;
      onChange();
    };
    const filtered = current ? rows.filter(r=>current.items.has(r.id)) : rows;
    host.replaceChildren();
    appendCategoryGroups(host,categoryGroups(tree,filtered,depth),folded,appendRows);
  }
  return { draw, reset: () => { selected=''; } };
}

// 每次重新筛选都会重建分类控件。用手册 ID 保存展开状态，不把上次列表的 DOM 引用留在内存里。
export function categoryView(menu) {
  if (!menu) return null;
  const nav = menu.querySelector('nav');
  return {
    top:nav.scrollTop,
    selected:nav.querySelector('[aria-pressed=true]')?.dataset.category,
    expanded:new Set(Array.from(nav.querySelectorAll('details[open] > summary button'), b=>b.dataset.category)),
  };
}

export function restoreCategoryView(menu, view) {
  if (!menu) return;
  const nav = menu.querySelector('nav');
  const selected = nav.querySelector('[aria-pressed=true]');
  const changed = selected?.dataset.category !== view?.selected;
  if (view) {
    for (const button of nav.querySelectorAll('details > summary button')) {
      const branch = button.closest('details');
      branch.open = view.expanded.has(button.dataset.category) || (changed && branch.contains(selected));
    }
    nav.scrollTop = view.top;
  }
  if (changed && selected) selected.scrollIntoView({ block:'nearest', container:'nearest' });
}
