import { pointInPolygon } from './map-view.js';
import { isRoutePoint } from './route-planner-contract.js';
import { routeFloorKey } from './radar-navigation.js';
import { safeWikiImage, wireLightboxImage } from './phase6-map-ui.js';

/** Rank unchecked task spots on the active map; prefer the current floor. */
export function nearbyTaskSpawns({ position, detail, points = [], radius = 90, limit = 5 } = {}) {
  if (!isRoutePoint(position)) return [];
  const floor = routeFloorKey(detail, position);
  const seen = new Set();
  return points.flatMap(point => {
    if (!point?.spawnKey || seen.has(point.spawnKey) || !isRoutePoint(point)) return [];
    const meters = Math.hypot(point.x - position.x, point.z - position.z);
    if (meters > radius) return [];
    seen.add(point.spawnKey);
    const sameFloor = floor != null && floor === routeFloorKey(detail, point);
    return [{ ...point, meters, sameFloor }];
  }).sort((a, b) => Number(b.sameFloor) - Number(a.sameFloor) || a.meters - b.meters).slice(0, limit);
}

// 在同一片刷点里走几步，距离排名和顺路下一站都可能变。保留原来的翻页顺序，
// 用新点位对象刷新米数。当前点离开范围或被排查后，再按新的距离和路线选首点。
function keepNearbyOrder(previous, points, current) {
  if (!current || !points.some(p => p.spawnKey === current.spawnKey && p.mapId === current.mapId)) return points;
  const rank = new Map(previous.map((p, i) => [p.spawnKey, i]));
  const order = p => rank.get(p.spawnKey) ?? previous.length;
  return [...points].sort((a, b) => order(a) - order(b));
}

// 卡片的实际高度取决于标题换行、图片比例和按钮。等异步排版完成再夹回地图内，避免拖动偏移后找不到操作区。
export function bindNearbyLayout(root) {
  const resize = new ResizeObserver(entries => {
    for (const entry of entries) {
      const { inlineSize, blockSize } = entry.borderBoxSize[0];
      if (entry.target === root) {
        root.style.setProperty('--guide-w', inlineSize + 'px');
        root.style.setProperty('--guide-h', blockSize + 'px');
      } else root.style.setProperty('--map-height', blockSize + 'px');
    }
  });
  resize.observe(root);
  resize.observe(root.parentElement);
  return config => {
    root.dataset.position = config.nearbyGuidePosition || 'bottom-right';
    const opacity = Number(config.nearbyGuideOpacity ?? 100);
    root.style.setProperty('--guide-opacity', String(Number.isFinite(opacity) ? Math.min(100, Math.max(30, opacity)) / 100 : 1));
    root.style.setProperty('--guide-size', (config.nearbyGuideSize ?? 560) + 'px');
    root.style.setProperty('--guide-x', (config.nearbyGuideX || 0) + 'px');
    root.style.setProperty('--guide-y', (config.nearbyGuideY || 0) + 'px');
  };
}

/** Keep the selected image and focused controls stable across player updates. */
export function createNearbySpawnCard(root, { openImage, onInspect, onSkip, onSkipTask, onSnooze, onDisable, onPoint } = {}) {
  const doc = root.ownerDocument;
  function make(tag, className, text) {
    const el = doc.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  const heading = make('strong', 'nearby-spawn-heading', '附近刷点');
  const label = make('div', 'nearby-spawn-label');
  const meta = make('div', 'nearby-spawn-meta');
  const media = make('div', 'nearby-spawn-media');
  const actions = make('div', 'nearby-spawn-actions');
  const prev = make('button', 'nearby-spawn-prev', '‹');
  const next = make('button', 'nearby-spawn-next', '›');
  const inspect = make('button', 'nearby-spawn-inspect', '已排查');
  const skip = make('button', 'nearby-spawn-skip', '本局略过此点');
  const skipTask = make('button', 'nearby-spawn-skip-task', '我已找到');
  for (const button of [prev, next, inspect, skip, skipTask]) button.type = 'button';
  prev.setAttribute('aria-label', '上一个附近刷点');
  next.setAttribute('aria-label', '下一个附近刷点');
  actions.append(prev, next, inspect);
  if (typeof onSkip === 'function') actions.append(skip);
  if (typeof onSkipTask === 'function') actions.append(skipTask);
  skip.title = '尚未排查，本局不再导航到这个位置';
  skipTask.title = '本局不再提示该任务的刷点，不会完成任务';
  for (const [label, handler] of [['暂停 1 分钟', onSnooze], ['关闭提醒', onDisable]]) {
    if (!handler) continue;
    const button = make('button', 'nearby-spawn-dismiss', label);
    button.type = 'button';
    button.addEventListener('click', handler);
    actions.append(button);
  }
  root.replaceChildren(heading, label, meta, media, actions);
  let items = [];
  let selectedKey = null;
  let previewKey = null;
  let activeImage = null;

  function draw() {
    root.hidden = !items.length;
    const index = Math.max(0, items.findIndex(point => point.spawnKey === selectedKey));
    const point = items[index];
    if (!point) {
      selectedKey = previewKey = activeImage = null;
      media.replaceChildren();
      return;
    }
    if (point.spawnKey !== selectedKey) activeImage = null;
    selectedKey = point.spawnKey;
    label.textContent = point.label;
    meta.textContent = `${index + 1}/${items.length} · ${Math.round(point.meters)} 米${point.sameFloor ? ' · 同层' : ''}`;
    prev.disabled = next.disabled = items.length < 2;
    inspect.disabled = typeof onInspect !== 'function';
    if (!point.images?.includes(activeImage)) activeImage = null;
    const src = safeWikiImage(activeImage || point.imageUrl);
    const key = JSON.stringify([point.spawnKey, src, point.label]);
    if (key === previewKey) return;
    previewKey = key;
    const empty = () => make('span', 'nearby-spawn-no-image', '暂无此刷点的示意图');
    if (!src) {
      media.replaceChildren(empty());
      return;
    }
    const img = make('img', 'nearby-spawn-image');
    img.alt = point.label || '刷点示意图';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { if (img.parentNode === media) media.replaceChildren(empty()); }, { once: true });
    if (typeof openImage === 'function') wireLightboxImage(img, openImage, img.alt, point.images);
    img.src = src;
    media.replaceChildren(img);
  }
  function cycle(step) {
    if (!items.length) return;
    const current = Math.max(0, items.findIndex(point => point.spawnKey === selectedKey));
    activeImage = null;
    selectedKey = items[(current + step + items.length) % items.length].spawnKey;
    draw();
    onPoint?.(selectedKey);
  }
  prev.addEventListener('click', () => cycle(-1));
  next.addEventListener('click', () => cycle(1));
  function bindAction(button, action) {
    button.addEventListener('click', () => {
      const point = items.find(item => item.spawnKey === selectedKey) || items[0];
      if (point) action?.(point);
    });
  }
  bindAction(inspect, onInspect);
  bindAction(skip, onSkip);
  bindAction(skipTask, onSkipTask);
  draw();
  return {
    update(points) {
      items = keepNearbyOrder(items, points, items.find(p => p.spawnKey === selectedKey));
      draw();
    },
    cycle,
    showPage(page) {
      if (!page || !items.some(item => item.spawnKey === page.point.spawnKey)) return;
      selectedKey = page.point.spawnKey;
      activeImage = page.src;
      draw();
    }
  };
}

// 同一个攻略经常先介绍钥匙，再介绍目标物。只用同图、同目标段落内的图，歧义时保留空态。
export function guideSpawnImage(...args) {
  return guideSpawnImages(...args)[0] || null;
}

export function guideSpawnImages(html, mapId, text, ordinal, count, markerId, task) {
  if (!html || (!markerId && !text)) return [];
  // 同一目标的刷点顺序会随刷新包改变。没有坐标校准或 Wiki 标记时，编号相同也不能借图。
  if (!markerId && task?.objectives?.some(o => o.text === text &&
      (o.zones?.filter(p => p.map === mapId).length > 1 ||
       (o.type === 'findQuestItem' && o.spots?.filter(p => p.map === mapId).length > 1)))) return [];
  const compact = value => value.replace(/<[^>]+>|&nbsp;|[\s\p{P}]/gu, '');
  const hits = [];
  const blocks = html.split(/(?=<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?data-marker=")/i);
  for (const block of blocks) {
    const heading = block.split('</p>')[0];
    if (!heading.includes(`data-map="${mapId}"`)) continue;
    if (markerId ? !heading.includes(`data-marker="${markerId}"`) : !compact(heading).includes(compact(text))) continue;
    const shots = [...block.matchAll(/data-shot="([\w-]+)"/g)].map(m => m[1]);
    if (shots.length) hits.push(shots);
  }
  const ids = markerId ? hits.flat() : hits.length === count ? hits[ordinal - 1] : null;
  // 「介绍」的照片标在寻找营地段，实际取信点位于营地内部。只认同任务同图唯一的
  // 拾取点与唯一包围它的到访区，已完成到访或只跟队友时也保留这段关联。
  if (!ids?.length && !hits.length && !markerId && count === 1 && task) {
    const objectives = task.objectives || [];
    const pickups = objectives.flatMap(o => (o.spots || []).filter(p => p.map === mapId).map(p => ({ o, p })));
    const { o, p } = pickups[0] || {};
    if (pickups.length === 1 && o.type === 'findQuestItem' && o.text === text) {
      const visits = objectives.filter(v => v.type === 'visit' && v.zones?.some(z => z.map === mapId &&
        z.outline?.length >= 3 && !(p.y < z.bottom || p.y > z.top) &&
        pointInPolygon(z.outline.map(([x,y]) => ({ x,y })), p.x, p.z)));
      if (visits.length === 1) return guideSpawnImages(html, mapId, visits[0].text, 1, 1);
    }
  }
  return [...new Set(ids || [])].map(id => `app://data/task-shots/${id}.webp`);
}

// 一个刷点可以有多张不同角度的图，翻页按图，排查按刷点。手动翻图后定位广播不抢回第一页。
export function createRadarGuide() {
  let pages = [], selected = null, spots = [];
  function current() {
    return selected || pages[0];
  }
  return {
    update({ position, detail, points, next, radius = 50 }) {
      const nearby = nearbyTaskSpawns({ position, detail, points, radius, limit: Infinity });
      const target = nearby.findIndex(p => p.spawnKey === next?.spawnKey);
      if (target > 0) nearby.unshift(...nearby.splice(target, 1));
      const prior = current();
      spots = keepNearbyOrder(spots, nearby, prior?.point);
      // 同一张图可能对应多个点，排查和切点仍需各自的坐标。无图也保留一个空页。
      pages = spots.flatMap(point => {
        const images = [...new Set(point.images?.filter(Boolean))];
        return (images.length ? images : [null]).map(src => ({ point, src }));
      });
      const sameSpot = page => prior && page.point.spawnKey === prior.point.spawnKey && page.point.mapId === prior.point.mapId;
      selected = pages.find(page => sameSpot(page) && page.src === prior.src) || pages.find(sameSpot) || null;
    },
    selectPoint(key) {
      const page = pages.find(p => p.point.spawnKey === key);
      if (!page) return false;
      selected = page;
      return true;
    },
    cycle(step) {
      const page = current();
      if (!page) return;
      const advance = i => (i + step + pages.length) % pages.length;
      const first = advance(pages.indexOf(page));
      let index = first;
      // 只跨过紧邻的同图。全部同图时仍切到相邻点，无图点按坐标逐个看。
      while (page.src && pages[index].src === page.src) {
        index = advance(index);
        if (index === first) break;
      }
      selected = pages[index];
    },
    nextPoint() {
      const page = current();
      if (!page) return;
      const other = p => p.point.spawnKey !== page.point.spawnKey;
      selected = pages.slice(pages.indexOf(page) + 1).find(other) || pages.find(other) || page;
    },
    current,
    preview(epoch) {
      const page = current();
      if (!page) return null;
      const { mapId, label, spawnKey, x, z, meters } = page.point;
      return { epoch, mapId, label, spawnKey, x, z, meters: Math.round(meters), src: page.src,
        index: pages.indexOf(page) + 1, count: pages.length, multiple: pages.some(p => p.point.spawnKey !== spawnKey) };
    },
  };
}
