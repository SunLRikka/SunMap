// 原生 option 的 title 在系统菜单里不能悬停。保留 select 作为地图、统计和 change 事件的唯一来源。
export function bindMapChoice(select, list, hint, counts = () => null) {
  const doc = select.ownerDocument, win = doc.defaultView;
  let index = -1, hovering = false;
  const clamp = (n, low, high) => Math.max(low, Math.min(n, high));
  function close() {
    list.hidden = hint.hidden = true;
    select.setAttribute('aria-expanded', 'false');
    select.removeAttribute('aria-activedescendant');
    select.removeAttribute('aria-describedby');
  }
  function previewCurrent() {
    if (!hovering || !list.hidden) return;
    // 避免系统黄色 title 和深色明细叠在一起。离开后恢复原控件的提示。
    if (select.title) {
      select.dataset.mapTitle = select.title;
      select.removeAttribute('title');
    }
    preview(select, select.options[select.selectedIndex]);
  }
  function part(parent, type, label) {
    const el = doc.createElement('span');
    el.className = type;
    el.textContent = label;
    parent.append(el);
    return el;
  }
  function chart(stats) {
    hint.replaceChildren();
    const size = Math.max(stats.mine, stats.peer, 1);
    const line = (label,total,values) => {
      const line = part(hint,'map-count-line','');
      part(line,'',label);
      const track = part(line,'map-count-bar','');
      for (const [kind,n] of values) if (n) part(track,kind,'').style.width = (100*n/size)+'%';
      part(line,'',total);
    };
    const kinds = [['支线',stats.side],['剧情',stats.story],['行动',stats.operation]];
    line('我',stats.mine,kinds.map(([,n],i)=>['map-count-'+i,n]));
    const keys = part(hint,'map-count-keys','');
    kinds.forEach(([name,n],i)=>part(keys,'map-count-'+i,name+' '+n));
    if (!stats.sources.length) return;
    line('队友',stats.peer,[['map-count-0',stats.peer]]);
    for (const s of stats.sources) part(hint,'map-count-member',(s.badge || '')+' '+s.name+' · '+s.count);
    part(hint,'map-count-total','共同支线 '+stats.shared+'　去重合计 '+stats.unique);
  }
  function preview(row, option) {
    hint.hidden = !option?.title;
    if (hint.hidden) { select.removeAttribute('aria-describedby'); return; }
    const stats = counts(option.value);
    if (stats) chart(stats);
    else hint.textContent = option.title;
    select.setAttribute('aria-describedby', hint.id);
    const box = row.getBoundingClientRect();
    const bounds = list.hidden ? box : list.getBoundingClientRect();
    const width = hint.offsetWidth, height = hint.offsetHeight;
    const right = bounds.right + 8, left = bounds.left - width - 8;
    const beside = !list.hidden && (right + width <= win.innerWidth - 6 || left >= 6);
    const x = beside ? (right + width <= win.innerWidth - 6 ? right : left) : bounds.left;
    const y = beside ? box.top : box.bottom + height + 8 <= win.innerHeight ? box.bottom + 6 : box.top - height - 6;
    hint.style.left = clamp(x, 6, win.innerWidth - width - 6) + 'px';
    hint.style.top = clamp(y, 6, win.innerHeight - height - 6) + 'px';
  }
  function highlight(next, scroll) {
    const row = list.children[next];
    if (!row || list.hidden) return;
    list.children[index]?.classList.remove('active');
    index = next;
    row.classList.add('active');
    select.setAttribute('aria-activedescendant', row.id);
    if (scroll) row.scrollIntoView({ block: 'nearest' });
    preview(row, select.options[index]);
  }
  function commit(next) {
    const option = select.options[next];
    close();
    if (!option?.value || option.disabled || select.selectedIndex === next) return;
    select.selectedIndex = next;
    select.dispatchEvent(new Event('input', { bubbles:true }));
    select.dispatchEvent(new Event('change', { bubbles:true }));
  }
  function open(value = select.value) {
    const box = select.getBoundingClientRect();
    if (select.disabled || !select.options.length || !box.width) return;
    select.focus({ preventScroll:true });
    list.replaceChildren(...Array.from(select.options, (option, i) => {
      const row = doc.createElement('div');
      row.id = list.id + '-' + i;
      row.dataset.value = option.value;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      if (!option.value || option.disabled) row.setAttribute('aria-disabled', 'true');
      const stats = counts(option.value);
      if (stats && option.dataset.name) {
        part(row,'map-choice-name',option.dataset.name);
        const bars = part(row,'map-choice-members','');
        const actor = (badge,n) => {
          const tag = part(bars,'map-choice-actor','');
          part(tag,'map-choice-badge',badge);
          part(tag,'',n);
        };
        actor('我',stats.mine);
        for (const source of stats.sources) actor(source.badge || source.name,source.count);
        row.setAttribute('aria-label', option.dataset.name + ' ' + (option.title || '无任务'));
      } else row.textContent = option.textContent;
      row.onpointerenter = () => highlight(i, false);
      row.onclick = () => commit(i);
      return row;
    }));
    list.hidden = false;
    select.setAttribute('aria-expanded', 'true');
    const below = win.innerHeight - box.bottom - 12, above = box.top - 12;
    const down = below >= Math.min(300, above);
    list.style.maxHeight = Math.max(0, down ? below : above) + 'px';
    list.style.left = clamp(box.left, 6, win.innerWidth - list.offsetWidth - 6) + 'px';
    list.style.top = (down ? box.bottom + 6 : box.top - list.offsetHeight - 6) + 'px';
    const next = Array.from(select.options).findIndex(opt => opt.value === value);
    highlight(next < 0 ? select.selectedIndex : next, true);
  }
  // 在 mousedown 截止 Chromium 原生菜单，仍允许标签、辅助技术和脚本通过 click 展开。
  select.addEventListener('mousedown', e => { if (e.button === 0) e.preventDefault(); });
  select.addEventListener('click', e => { e.preventDefault(); if (list.hidden) open(); else close(); });
  select.addEventListener('blur', close);
  select.addEventListener('pointerenter', () => { hovering = true; previewCurrent(); });
  select.addEventListener('pointerleave', () => {
    hovering = false;
    if (list.hidden) close();
    if (!select.title && select.dataset.mapTitle) select.title = select.dataset.mapTitle;
    delete select.dataset.mapTitle;
  });
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('scroll', () => {
    const row = list.children[index];
    if (!row || list.hidden) return;
    const box = row.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (box.top >= bounds.top && box.bottom <= bounds.bottom) preview(row, select.options[index]);
    else hint.hidden = true;
  });
  select.addEventListener('keydown', e => {
    if (e.key === 'Tab') { close(); return; }
    if (e.ctrlKey || e.metaKey || !['ArrowDown','ArrowUp','Home','End','Enter',' ','Escape','F4'].includes(e.key)) return;
    if (e.key === 'Escape' && list.hidden) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.key === 'Escape' || !list.hidden && (e.key === 'F4' || e.altKey && e.key === 'ArrowUp')) return close();
    if (list.hidden) {
      open();
      if (!['Home','End'].includes(e.key)) return;
    }
    if (e.key === 'Enter' || e.key === ' ') return commit(index);
    const step = e.key === 'ArrowUp' || e.key === 'End' ? -1 : 1;
    let next = e.key === 'Home' ? 0 : e.key === 'End' ? select.options.length - 1 : index + step;
    for (; select.options[next]; next += step) {
      if (select.options[next].value && !select.options[next].disabled) return highlight(next, true);
    }
  });
  doc.addEventListener('pointerdown', e => {
    if (!list.hidden && !select.contains(e.target) && !list.contains(e.target)) close();
  }, true);
  win.addEventListener('resize', close);
  win.addEventListener('blur', close);
  select.addEventListener('change', close);
  new win.MutationObserver(() => {
    if (!list.hidden) open(list.children[index]?.dataset.value);
    else previewCurrent();
  }).observe(select, { childList:true });
}
