import { optionalObjective } from './quest-filter.js';

// 段落编号和 UI 排序不一定一致。只用同任务同地图的标记，或已校准的唯一照片。
export function shortLocation(text) {
  const brief = String(text || '').replace(/<[^>]+>|&nbsp;|&#160;/gi, ' ').trim()
    .replace(/^(?:物品)?刷(?:新)?点\s*[#＃]?\s*\d+[，,。:：、.\s]*/, '')
    .replace(/^位于/, '').split(/[。！；;\n]|[，,](?=(?:拾取|获取|找到|拿到|完成|放置|标记|搜索|幸存|撤离|上交|注意|需要|这个点需要|如果|然后|最后|之后|建议|该任务|有几率|有概率))/)[0]
    .replace(/^([一二三四五六七八九十\d]+楼)，在(.{1,6}?[里内])(?=[一二三四五六七八九十\d])/, '$1$2，')
    .replace(/\s+/g, ' ').trim();
  if (!brief || /^(?:刷新点|刷新位置|图中|见图|如图|任务要求|完成任务|上交|拾取后|击杀|幸存撤离|注意|有几率)/.test(brief)) return '';
  return brief.length > 42 ? brief.slice(0, 41) + '…' : brief;
}

function attachLocationHints(task, html) {
  const hints = new Map();
  const add = (key, text) => hints.set(key, hints.has(key) && hints.get(key) !== text ? '' : text);
  for (const block of html.split(/(?=<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?data-marker=")/i)) {
    const [title, ...body] = block.split('</p>');
    const map = title.match(/data-map="([^"]+)"/)?.[1];
    const markers = [...title.matchAll(/data-marker="([^"]+)"/g)];
    if (!map || markers.length !== 1) continue;
    const hint = body.map(p=>shortLocation(p)).find(Boolean);
    if (!hint) continue;
    add(map + ':' + markers[0][1], hint);
    for (const [,shot] of block.matchAll(/data-shot="([\w-]+)"/g)) add(map + ':shot:' + shot, hint);
  }
  for (const o of task.objectives || []) for (const point of [...(o.spots || []), ...(o.zones || [])]) {
    const marker = point.markerId || point.zoneGuideMarker || point.plantGuideMarker;
    const photos = (point.imageUrls || [point.imageUrl]).map(url=>String(url).match(/([\w-]+)\.webp/)?.[1]);
    const hits = new Set(photos.map(id=>hints.get(point.map + ':shot:' + id)).filter(Boolean));
    const hint = hits.size === 1 ? [...hits][0] : hits.size ? '' : marker && hints.get(point.map + ':' + marker);
    if (hint) point.locationHint = hint;
  }
}

// 已校准的点位可晚于任务表加载。只调整展示顺序，保留坐标对象与对应图片。
export function orderGuideSpots(tasks, guides) {
  if (!guides) return;
  for (const task of tasks || []) {
    const html = guides[task.id]?.guideHtml;
    if (!html) continue;
    attachLocationHints(task, html);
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
  const text = s => (s || '').replace(/[\s\p{P}\p{S}]/gu, '');
  const sameObjective = new Map();
  let header = -1;
  for (const [i, block] of blocks.entries()) {
    const link = block.querySelector('a[data-map]');
    if (link) {
      header = i;
      const id = link.getAttribute('data-marker');
      const map = link.getAttribute('data-map');
      const title = text(block.textContent?.replace(link.textContent, ''));
      let hit = id && points.find(({ point }) => point.map === map && (point.markerId === id || point.id === id));
      // 「多鱼之漏」第二、三份文件的链接标记写反了。仅当标题和本段图片都唯一指向同一坐标时纠正。
      if (hit && title && hit.entry.objective.type === 'findQuestItem' && text(hit.entry.objective.text) !== title) {
        const exact = points.filter(({ entry, point }) => point.map === map && text(entry.objective.text) === title);
        if (exact.length === 1 && exact[0].point.imageUrls?.length) {
          for (let j = i + 1; j < blocks.length && !blocks[j].querySelector('a[data-map]'); j++) {
            const shot = blocks[j].querySelector('img[data-shot]')?.getAttribute('data-shot');
            if (!shot) continue;
            if (exact[0].point.imageUrls.includes('app://data/task-shots/' + shot + '.webp')) hit = exact[0];
            break;
          }
        }
      }
      starts.set(i, hit || null);
      // 燃油危机有两个不同的「任选一辆」。快照里的判定区没有 Wiki 标记 ID，
      // 只在地图、目标原文和图文段数都吻合时，按该目标自己的顺序匹配。
      if (!hit) {
        const entries = model.entries.filter(e => e.maps?.includes(map) && title && text(e.objective.text) === title);
        if (entries.length === 1) {
          const entry = entries[0];
          if (!sameObjective.has(entry)) sameObjective.set(entry, []);
          sameObjective.get(entry).push({ i, map });
        }
      }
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
  for (const [entry, links] of sameObjective) {
    const map = links[0].map;
    const choices = candidatePoints(entry, map);
    if (!choices.length || choices.length !== links.length || links.some(l => l.map !== map) ||
        choices.some(p => p.markerId)) continue;
    links.forEach(({ i }, ordinal) => { if (!starts.get(i)) starts.set(i, { entry, point:choices[ordinal] }); });
  }
  const result = new Map();
  let active;
  for (const [i, block] of blocks.entries()) {
    if (starts.has(i)) active = starts.get(i);
    if (active) result.set(block, active);
  }
  return result;
}

// 点位只在同一目标和同一地图内编号。切换查看不影响完成状态，判定区与刷新点分开。
export function candidatePoints(entry, map) {
  const o = entry?.objective;
  if (!o?.id) return [];
  const valid = p => p.map === map && Number.isFinite(p.x) && Number.isFinite(p.z);
  const spots = (o.spots || []).filter(valid);
  const zones = (o.zones || []).filter(valid);
  // 击杀区与多件收集沿用相同的查看工具，不改变累计进度或标成「任选一处」。
  if (o.type === 'shoot' && zones.length > 1) return zones;
  if (o.type === 'findItem' && spots.length > 1) return spots;
  if (o.count !== 1) return [];
  if (o.type === 'findQuestItem' && o.item && spots.length > 1) return spots;
  if (spots.length > 1 && spots.some(p => p.markerId)) return spots;
  if (zones.length > 1 && !spots.length && ['mark', 'visit', 'plantItem'].includes(o.type)) return zones;
  return [];
}

export function candidateGroups(model, preferredMap, completed, showOptional) {
  const groups = [];
  for (const entry of model.entries) {
    const o = entry.objective;
    if (!showOptional && optionalObjective(o)) continue;
    for (const map of entry.maps) {
      const points = candidatePoints(entry, map);
      if (!points.length) continue;
      const choice = /任意一|任选一/.test(o.text);
      const label = choice ? o.text.match(/标记(.+?)的任意一/)?.[1] : '';
      const name = label || (o.type === 'findQuestItem' ? '刷新点' : '目标 ' + (entry.index + 1));
      groups.push({entry, map, points, label:name + (choice ? ' · 任选一处' : ''), done: completed?.has(o.id) });
    }
  }
  // 同图优先，当前地图不涉及该任务时也能先看攻略，不会擅自切图。
  const preferred = groups.filter(g => g.map === preferredMap);
  const local = preferred.length ? preferred : groups;
  return { groups, initial: local.find(g => !g.done) || local[0] };
}

export function candidatePicker(container,candidates,initial,select,jump) {
  const doc=container.ownerDocument;
  let current=initial;
  const panel = doc.createElement('div');
  panel.className = 'quest-candidates';
  const grid = doc.createElement('div');
  grid.className = 'quest-numbers';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', '查看候选点位');
  grid.style.setProperty('--columns', Math.min(candidates.length, 8));
  grid.style.setProperty('--narrow', Math.min(candidates.length, 4));
  const locate = doc.createElement('button');
  locate.type = 'button';
  locate.className = 'quest-locate';
  locate.title = '移动地图镜头到当前点位';
  locate.addEventListener('click',event=>{event.stopPropagation();jump(current);});
  const buttons = candidates.map((point, i) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'quest-obj-point';
    button.textContent = String(i + 1);
    button.title = '查看点位 ' + (i + 1) + (point.label ? ' · ' + point.label : '');
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click',event=>{
      event.stopPropagation();
      panel.markPoint(point);
      select(point);
    });
    grid.append(button);
    return button;
  });
  panel.markPoint=point=>{
    const i=candidates.indexOf(point);
    if (i<0) return;
    current=point;
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    locate.textContent='定位到点位 '+(i+1);
  };
  panel.append(grid,locate);
  container.append(panel);
  panel.markPoint(initial);
  return panel;
}

export function mountCandidates(card, focus, indexed, callbacks) {
  const { candidates, container } = focus;
  const doc = card.ownerDocument;
  const body = card.querySelector('.quest-card-body');
  const panel = candidatePicker(container,candidates,focus.point,select,callbacks.locate);
  const detail = doc.createElement('div');
  detail.className = 'quest-candidate-detail';
  const title = doc.createElement('strong');
  const coords = doc.createElement('div');
  coords.className = 'row muted';
  const media = doc.createElement('div');
  media.className = 'qg-rich quest-focused-guide';
  const adjust = doc.createElement('div');
  detail.append(title, coords, media, adjust);
  panel.append(detail);
  const pages = new Map(candidates.map(point => [point, []]));
  for (const [block, hit] of indexed) {
    if (hit.entry.index !== focus.index || !pages.has(hit.point)) continue;
    indexed.delete(block);
    block.remove();
    // 保留攻略说明与嵌入的物品链接，移除重复的标题和定位入口。
    const link = block.querySelector('a[data-map]');
    if (link) {
      link.remove();
      const plain = text => text.replace(/[\s\p{P}\p{S}]/gu, '');
      if (plain(block.textContent) === plain(hit.entry.objective.text || '') && !block.querySelector('img')) continue;
    }
    if (block.firstChild?.nodeType === 3) block.firstChild.textContent =
      block.firstChild.textContent.replace(/^\s*刷(?:新)?点\s*[#＃]?\s*\d+[，、,:：\s]*/, '');
    if (block.textContent.trim() || block.querySelector('img')) pages.get(hit.point).push(block);
  }
  const sections = new Map();
  for (const [point, blocks] of pages) {
    const section = doc.createElement('div');
    const photos = blocks.filter(b => b.querySelector('img'));
    if (!photos.length) for (const src of point.imageUrls || [point.imageUrl]) {
      if (!src) continue;
      const img = doc.createElement('img');
      img.src = src;
      img.alt = point.label || '任务点位';
      section.append(img);
    }
    section.append(...photos, ...blocks.filter(b => !photos.includes(b)));
    sections.set(point, section);
    media.append(section);
  }
  function select(point) {
    if (!panel.isConnected || !pages.has(point)) return false;
    const top = body.scrollTop;
    const i = candidates.indexOf(point);
    focus.point = card.questZone = point;
    panel.markPoint(point);
    title.textContent = point.label || '点位 ' + (i + 1);
    for (const [p, section] of sections) section.hidden = p !== point;
    adjust.replaceChildren();
    callbacks.select(point, coords, adjust);
    body.scrollTop = top;
    return true;
  }
  panel.selectPoint = select;
  select(focus.point);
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
