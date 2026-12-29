// 已校准的点位可晚于任务表加载。只调整展示顺序，保留坐标对象与对应图片。
export function orderGuideSpots(tasks, guides) {
  if (!guides) return;
  for (const task of tasks || []) {
    const html = guides[task.id]?.guideHtml;
    if (!html) continue;
    for (const { spots } of task.objectives || []) {
      if (!(spots?.length > 1) || !spots.some(p => p.markerId)) continue;
      const slots = Array(spots.length).fill(null);
      const ids = new Map(spots.filter(p => p.markerId).map(p => [p.markerId, p]));
      // 少数页面把第三、第四段也写成了 #1。标记唯一时仍可按图文出现次序绑定。
      const links = [...html.matchAll(/data-marker="([^"]+)"/g)];
      const numbered = links.filter((match, i) =>
        /刷(?:新)?点\s*[#＃]?\s*\d+/.test(html.slice(match.index, links[i + 1]?.index)));
      if (numbered.length !== spots.length) continue;
      const seen = new Set();
      for (const [i, match] of numbered.entries()) {
        const point = ids.get(match[1]);
        if (!point || seen.has(point)) continue;
        slots[i] = point;
        seen.add(point);
      }
      if (!seen.size) continue;
      const rest = spots.filter(p => !seen.has(p));
      spots.splice(0, spots.length, ...slots.map(p => p || rest.shift()));
    }
  }
}

// 同一目标在 Wiki 中常常重复「查看地图 → 编号 → 图片」，先绑定整段，再按地图和焦点搬动 DOM。
export function indexGuidePoints(rich, model) {
  const blocks = [...rich.children];
  const points = model.entries.flatMap(entry => entry.points.map(({ point }) => ({ entry, point })));
  const numbered = blocks.map((block, i) => ({
    i, number: Number(block.textContent?.match(/刷(?:新)?点\s*[#＃]?\s*(\d+)/)?.[1]),
  })).filter(row => row.number);
  const candidates = model.entries.filter(entry => entry.points.length === numbered.length);
  const ordered = candidates.length === 1 && numbered.length > 1;
  const ordinalAt = new Map(numbered.map((row, i) => [row.i, i]));
  const starts = new Map();
  let header = -1;
  for (const [i, block] of blocks.entries()) {
    const link = block.querySelector('a[data-map]');
    if (link) {
      header = i;
      const id = link.getAttribute('data-marker');
      const hit = id && points.find(({ point }) => point.markerId === id || point.id === id);
      starts.set(i, hit || null);
    }
    if (!ordinalAt.has(i)) continue;
    const start = header >= 0 ? header : i;
    if (!starts.get(start) && ordered) {
      const entry = candidates[0], point = entry.points[ordinalAt.get(i)].point;
      const map = blocks[start].querySelector('a[data-map]')?.getAttribute('data-map');
      if (!point.markerId && (!map || map === point.map)) starts.set(start, { entry, point });
    }
    header = -1;
  }
  const result = new Map();
  let active;
  for (const [i, block] of blocks.entries()) {
    if (starts.has(i)) active = starts.get(i);
    if (active) result.set(block, active);
  }
  return result;
}

export function compactPointButtons(container) {
  const buttons = [...container.children].filter(b => !b.classList.contains('quest-locate'));
  if (buttons.length <= 4) return;
  const toggle = container.ownerDocument.createElement('button');
  toggle.type = 'button';
  toggle.className = 'quest-obj-go quest-point-toggle';
  function set(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起' : '+' + (buttons.length - 3) + ' 展开';
    container.classList.toggle('expanded', open);
    for (const button of buttons.slice(3)) {
      button.hidden = !open;
      if (button.locate) button.locate.hidden = !open;
    }
  }
  toggle.addEventListener('click', e => { e.stopPropagation(); set(toggle.getAttribute('aria-expanded') !== 'true'); });
  container.append(toggle);
  set(false);
}

export function mountGuidePoints(card, model, indexed, focus, navigate, mapName, locate) {
  const body = card.querySelector('.quest-card-body');
  if (!body) return;
  const doc = card.ownerDocument;
  const sections = new Map(), buttons = new Map();
  const nav = doc.createElement('nav');
  nav.className = 'quest-point-nav';
  nav.setAttribute('aria-label', '攻略点位');
  const strip = doc.createElement('div');
  strip.className = 'quest-point-strip';
  nav.append(strip);
  const add = (parent, text, handler) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', handler);
    parent.append(button);
    return button;
  };
  for (const entry of model.entries) {
    for (const map of new Set(entry.points.map(({ point }) => point.map))) {
      const points = entry.points.filter(({ point }) => point.map === map);
      if (points.length < 2 && !points.some(({ point }) => point.markerId)) continue;
      points.forEach(({ point, kind }, i) => {
        if (kind === '区域' && entry.hasGuideSpots) return;
        const button = add(strip, '点位 ' + (i + 1), () => navigate(map, point, entry));
        button.dataset.pointIndex = String(i + 1);
        button.title = ['查看详情', mapName(map), entry.objective.text, point.label].filter(Boolean).join(' · ');
        buttons.set(point, button);
      });
    }
  }
  for (const [block, { point, entry }] of indexed) {
    if (!buttons.has(point) || !block.parentElement) continue;
    let section = sections.get(point);
    if (!section) {
      section = doc.createElement('details');
      section.className = 'quest-point-section';
      section.dataset.pointIndex = buttons.get(point).dataset.pointIndex;
      section.dataset.objectiveIndex = String(entry.index);
      section.dataset.mapId = point.map;
      section.open = true;
      const title = doc.createElement('summary');
      title.textContent = '刷新点 #' + section.dataset.pointIndex + (point.label ? ' · ' + point.label : '');
      section.append(title);
      block.before(section);
      sections.set(point, section);
    }
    section.append(block);
  }
  if (!buttons.size) return;
  body.before(nav);
  let selected, timer, observer, revision = 0;
  const cancel = () => {
    revision++;
    clearTimeout(timer);
    observer?.disconnect();
    body.style.paddingBottom = '';
    selected?.classList.remove('quest-guide-target');
  };
  for (const event of ['wheel', 'touchstart', 'pointerdown']) body.addEventListener(event, cancel, { passive: true });
  function select(point, scroll = true) {
    cancel();
    for (const [p, button] of buttons) button.setAttribute('aria-pressed', String(p === point));
    const button = buttons.get(point);
    if (button) strip.scrollLeft = button.offsetLeft - strip.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
    selected = sections.get(point);
    if (!scroll || !selected) return false;
    const token = revision, target = selected;
    for (let node = target; node && node !== body; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true;
    }
    target.classList.add('quest-guide-target');
    const align = () => {
      if (revision !== token || !target.isConnected || !target.open) return;
      // 最后一段内容比窗口矮时也要能贴顶。按缺口留白，换点时清掉。
      const top = body.scrollTop + target.getBoundingClientRect().top - body.getBoundingClientRect().top;
      if (top > body.scrollHeight - body.clientHeight) body.style.paddingBottom =
        (parseFloat(body.style.paddingBottom) || 0) + Math.ceil(top - body.scrollHeight + body.clientHeight) + 'px';
      body.scrollTop = top;
    };
    align();
    // 库存异步返回空列表时会收起整块，图片解码并非唯一会改变滚动范围的事件。
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(align);
      for (const child of body.children) observer.observe(child);
    }
    const images = [...body.querySelectorAll('img[data-shot]')].filter(img =>
      !img.complete && img.getClientRects().length &&
      (target.contains(img) || (img.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)));
    Promise.allSettled(images.map(img => { img.loading = 'eager'; return img.decode(); }))
      .then(() => {
        // 静默/后台窗口的动画帧会暂停，解码结束时也要校准一次。
        align();
        requestAnimationFrame(align);
      });
    timer = setTimeout(() => {
      observer?.disconnect();
      target.classList.remove('quest-guide-target');
    }, 1600);
    return true;
  }
  if (sections.size) {
    const toggle = add(nav, '全部折叠', () => {
      cancel();
      const expand = ![...sections.values()].every(s => s.open);
      for (const section of sections.values()) {
        section.open = expand;
        const group = section.closest('.quest-guide-map-group');
        if (expand && group) group.open = true;
      }
      update();
    });
    function update() {
      toggle.textContent = [...sections.values()].every(s => s.open) ? '全部折叠' : '全部展开';
    }
    for (const section of sections.values()) section.addEventListener('toggle', update);
  }
  if (locate && focus?.point) {
    const go = add(nav, '定位 →', () => locate(focus.point));
    go.className = 'quest-locate';
    go.title = '将地图镜头移到当前点位';
  }
  add(nav, '回到顶部', () => { cancel(); body.scrollTop = 0; });
  nav.selectPoint = select;
  select(focus?.point, false);
}
