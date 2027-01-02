// 只在指针经过时接管 title。地图缩放会重建大量节点，不能在每一帧全树扫描。
(() => {
  const tip = document.createElement('div');
  tip.className = 'sunmap-tip';
  tip.popover = 'manual';
  tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  let owner, saved, timer, svgTitle, observer, check;
  const target = '[data-sun-tip],[title],[data-item-detail],[data-item-copy]';
  function close() {
    clearTimeout(timer);
    clearInterval(check);
    observer?.disconnect();
    if (owner && !svgTitle && owner.getAttribute('title') === '') {
      if (saved == null) owner.removeAttribute('title');
      else owner.setAttribute('title', saved);
    }
    if (svgTitle && !svgTitle.textContent) svgTitle.textContent = saved;
    owner = saved = svgTitle = null;
    if (tip.matches(':popover-open')) tip.hidePopover();
  }
  function show(label, x, y) {
    if (!label) return;
    tip.textContent = label;
    tip.showPopover();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, x + 10)) + 'px';
    tip.style.top = Math.max(6, y + h + 26 < innerHeight ? y + 18 : y - h - 10) + 'px';
  }
  function hover(e) {
    if (e.buttons) return close();
    const next = e.target.closest(target);
    if (owner?.contains(e.target) && (!next || next===owner || next.contains(owner))) return;
    close();
    owner = next;
    if (!owner && e.target instanceof SVGElement) {
      let parent = e.target;
      while (parent instanceof SVGElement && !(svgTitle=parent.querySelector(':scope > title'))) parent=parent.parentElement;
      if (svgTitle) {
        owner = parent;
        saved = svgTitle.textContent;
        svgTitle.textContent = '';
      }
    }
    if (!owner) return;
    let label;
    function read(records) {
      // 空 title 会阻断从父元素继承的原生提示。业务代码改写标题时，只在离开后还原最新值。
      if (!svgTitle && (!records || records.some(r=>r.attributeName==='title'))) {
        saved = owner.getAttribute('title');
        if (saved !== '') owner.setAttribute('title','');
        observer?.takeRecords();
      }
      label = owner.dataset.sunTip || saved || (owner.dataset.itemCopy ? '复制物品名 · ' + owner.dataset.itemCopy : owner.dataset.itemDetail ? '查看物品详情' : '');
      if (tip.matches(':popover-open')) tip.textContent = label;
    }
    read();
    observer = new MutationObserver(read);
    observer.observe(owner, { attributes: true, attributeFilter: ['title','data-sun-tip'] });
    const { clientX: x, clientY: y } = e;
    timer = setTimeout(() => {
      if (!owner?.isConnected || !owner.matches(':hover')) return close();
      show(label, x, y);
      // 列表刷新可能直接移除悬停节点，不会触发 pointerout。
      check = setInterval(()=>{ if (!owner?.isConnected || !owner.matches(':hover')) close(); },160);
    }, owner.dataset.sunTip ? 60 : 330);
  }
  document.addEventListener('pointerover', hover, true);
  document.addEventListener('pointerout', e => {
    if (owner && !owner.contains(e.relatedTarget)) close();
  }, true);
  for (const name of ['pointerdown','scroll','blur','keydown','resize']) window.addEventListener(name,close,true);
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-item-copy],[data-item-detail]');
    if (!el || el.matches(':disabled')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { itemCopy: name, itemDetail: id } = el.dataset;
    if (name) {
      let result;
      try { await navigator.clipboard.writeText(name); result = '已复制 ' + name; }
      catch { result = '复制失败'; }
      close();
      show(result, e.clientX, e.clientY);
      timer = setTimeout(close, 1250);
    } else if (id) {
      const request = new CustomEvent('sunmap-item-detail', { detail: { id }, cancelable: true });
      if (window.dispatchEvent(request) && !document.documentElement.hasAttribute('data-library-theme')) {
        window.api?.openLibrary?.({ tab:'items', id });
      }
    }
  }, true);
})();
