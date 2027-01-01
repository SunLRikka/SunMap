// 行情后台更新时，模板中的空槽已经由用户操作或异步请求填充，不能按空模板清掉。
const live = '[data-price-item], [data-chart], #item-supply, #key-extra, [data-fee-result], [data-standing], [data-demand-model], .stash-info, .stash-effects, dialog.stash-details';

export { patch as refreshNode };

function sameImage(a,b) {
  return !!a && !!b && a.getAttribute('src')===b.getAttribute('src') &&
    a.getAttribute('data-axis')===b.getAttribute('data-axis') &&
    a.getAttribute('alt')===b.getAttribute('alt') && a.className===b.className;
}

function patch(node, fresh) {
  if (node.isEqualNode(fresh)) return;
  // 图片加载后会套上中文角标。报价刷新保留原图和已绑定的旋转、回退处理。
  if (fresh.nodeName==='IMG') {
    if (node.nodeName==='IMG' && sameImage(node,fresh)) return;
    if (node.classList?.contains('item-picture')) {
      const id = node.dataset.iconLabel;
      if (sameImage(node.querySelector('img'),fresh) || (id && fresh.src.includes('/'+id+'-'))) return;
    }
  }
  if (node.nodeType !== fresh.nodeType || node.nodeName !== fresh.nodeName) {
    node.replaceWith(fresh);
    return;
  }
  if (node.nodeType === 3) { node.data = fresh.data; return; }
  if (node.nodeType !== 1) return;
  if (node.matches('.stash-art') && fresh.matches('.stash-art')) {
    const img = node.querySelector('img'), next = fresh.querySelector('img');
    if (node.dataset.stashId && node.dataset.stashId===fresh.dataset.stashId && img?.dataset.axis===next?.dataset.axis) return;
    if (sameImage(img,next)) return;
  }
  if (node.dataset.itemLabel && node.dataset.itemLabel===fresh.dataset.itemLabel) return;
  if (node.matches(live) && fresh.matches(live)) return;
  for (const name of node.getAttributeNames()) {
    if (name === 'open' && node.tagName === 'DETAILS') continue;
    if (!fresh.hasAttribute(name)) node.removeAttribute(name);
  }
  for (const name of fresh.getAttributeNames()) {
    if (name === 'open' && node.tagName === 'DETAILS') continue;
    const value = fresh.getAttribute(name);
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  // 浏览器自己区分输入框的当前值与 value 属性。更新默认报价时保留用户改过的值和光标。
  patchChildren(node, fresh);
}

function patchChildren(node, fresh) {
  const previous = [...node.childNodes];
  const children = [...fresh.childNodes];
  for (const [i, child] of children.entries()) {
    if (!previous[i]) node.append(child);
    else patch(previous[i], child);
  }
  for (const old of previous.slice(children.length)) old.remove();
}

function parse(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}

export function refreshListPage(host, page, html, ids) {
  if (html === page.html && ids.length === page.ids.length && ids.every((id,i)=>page.ids[i]===id)) return;
  const wrap = host.querySelector('.table-wrap');
  const top = wrap.scrollTop, left = wrap.scrollLeft;
  const fresh = parse(html);
  const body = host.querySelector('tbody');
  const rows = new Map(page.ids.map((id,i)=>[id,body.rows[i]]));
  // 价格排序后行号会变化。保留仍在本页的物品行，委托事件按新的 data-idx 取最新数据。
  const next = fresh.querySelector('tbody');
  if (!body.querySelector('.category-heading') && !next.querySelector('.category-heading') &&
      page.ids.length && ids.length && rows.size === page.ids.length && new Set(ids).size === ids.length) {
    const keep = new Set(ids);
    for (const [id,row] of rows) if (!keep.has(id)) row.remove();
    for (const [i, row] of [...next.rows].entries()) {
      const current = rows.get(ids[i]);
      if (current) patch(current, row);
      if (body.rows[i] !== current || !current) body.insertBefore(current || row, body.rows[i] || null);
    }
  } else patch(body,next);
  for (const selector of ['.list-tools','.list-summary','thead','.pager']) {
    const old = host.querySelector(selector), replacement = fresh.querySelector(selector);
    if (old && replacement) patch(old, replacement);
  }
  wrap.scrollTop = top;
  wrap.scrollLeft = left;
}

export function refreshDetailBody(body, html) {
  const top = body.scrollTop, left = body.scrollLeft;
  const next = parse(html);
  patchChildren(body, next);
  body.scrollTop = top;
  body.scrollLeft = left;
}

// 报告里的试算监听器闭包依赖本轮配方。配方变化时重新绑定，用配方名匹配旧选择，避免串到另一用途。
export function preserveReport(host, routes) {
  const body = host.closest('.detail-body');
  const top = body?.scrollTop;
  const panelKey = d => d.className || d.querySelector('summary')?.textContent?.split(' · ')[0];
  const panels = new Map();
  for (const panel of host.querySelectorAll('details')) {
    const key = panelKey(panel);
    if (!panels.has(key)) panels.set(key, []);
    panels.get(key).push(panel.open);
  }
  const choice = host.querySelector('[data-recipe-route]');
  const selected = choice?.selectedOptions[0]?.textContent;
  const fields = ['route','price','market'].map(key=>'[data-recipe-'+key+']');
  const values = fields.map(selector=>host.querySelector(selector)?.value);
  const active = fields.find(selector=>host.querySelector(selector)===document.activeElement);
  const old = routes?.[choice?.selectedIndex];
  const changed = (value, original) => value !== (Number.isSafeInteger(original) && original > 0 ? String(original) : '');
  return () => {
    for (const panel of host.querySelectorAll('details')) {
      const open = panels.get(panelKey(panel))?.shift();
      if (open != null) panel.open = open;
    }
    const next = host.querySelector(fields[0]);
    if (next && selected) {
      const index = [...next.options].findIndex(o=>o.textContent === selected);
      if (index >= 0) {
        next.selectedIndex = index;
        next.dispatchEvent(new Event('change'));
        for (const i of [1,2]) {
          const input = host.querySelector(fields[i]);
          const original = i === 1 ? routes?.[0]?.price : old?.marketPrice;
          if (input && (active === fields[i] || changed(values[i], original))) input.value = values[i];
        }
        host.querySelector(fields[1])?.dispatchEvent(new Event('input'));
      }
    }
    if (active) host.querySelector(active)?.focus({preventScroll:true});
    if (body) body.scrollTop = top;
  };
}
