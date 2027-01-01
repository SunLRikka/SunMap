import { bindNearbyLayout, createNearbySpawnCard } from './nearby-spawn.js';

const rect = el => el.getBoundingClientRect();
const clamp = (x, lo, hi) => Math.min(Math.max(Math.round(x), lo), hi);
export function positionBox(el, box) {
  Object.assign(el.style, { left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px' });
}

// 编辑的是一份草稿，只有保存时才将两套预设一次交给 config:set。
export function guideEditor({ host, stage, card, config, finish, radar, paint, work, activeB = false }) {
  const bar = document.createElement('div');
  bar.className = 'guide-bar';
  const prefix = radar ? 'miniGuide' : 'nearbyGuide';
  const draft = {};
  // 游戏里切到全屏 B 后，预览要能直接调整眼前的图片，不能默认改掉小窗 A。
  let useB = activeB;
  const key = field => prefix + field + (useB ? 'B' : '');
  const action = (name, label, run) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.act = name; b.textContent = label; b.onclick = run; bar.append(b);
    return b;
  };
  bar.append('拖动定位 · 右下角缩放');
  const a = action('a', activeB ? 'A' : 'A · 使用中', () => { useB = false; draw(); });
  const b = action('b', activeB ? 'B · 使用中' : 'B', () => { useB = true; draw(); });
  const out = document.createElement('output');
  bar.append(out);
  if (radar) {
    const layer = action('layer', '调整雷达', () => {
      const front = stage.classList.toggle('radar-front');
      layer.setAttribute('aria-pressed', String(front));
      layer.textContent = front ? '调整图片' : '调整雷达';
    });
  }
  function resize(size, position) {
    draft[key('Size')] = size;
    draft[key('Position')] = position;
    draft[key('X')] = draft[key('Y')] = 0;
    draw();
  }
  action('small', '小窗', () => resize(radar ? 100 : 360, radar ? 'center' : 'bottom-right'));
  action('fit', '铺满宽度', () => resize(radar ? Math.ceil(stage.clientWidth * 100 / radar.offsetWidth) : stage.clientWidth, 'center'));
  action('reset', '撤销当前调整', () => {
    for (const part of ['Size', 'X', 'Y', 'Position']) delete draft[key(part)];
    draw();
  });
  action('cancel', '取消 Esc', () => finish(null));
  action('save', '保存 A / B', () => finish(draft));
  host.append(bar);

  function draw() {
    paint(globalThis.guidePreset({ ...config, ...draft }, useB));
    a.setAttribute('aria-pressed', String(!useB));
    b.setAttribute('aria-pressed', String(useB));
    measureCard();
  }
  function measureCard() {
    out.value = card.offsetWidth + ' × ' + card.offsetHeight + (radar ? ' · 雷达 ' + radar.offsetWidth : '');
  }
  const measure = new ResizeObserver(measureCard);
  measure.observe(card);
  function drag(el) {
    el.dataset.drag = el === radar ? 'radar' : 'image';
    const grip = document.createElement('span');
    grip.className = 'guide-grip';
    grip.textContent = '↘';
    el.append(grip);
    let start;
    el.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      const { x, y, width, height } = rect(el);
      start = { id: event.pointerId, x, y, width, height, px: event.clientX, py: event.clientY, resize: event.target === grip };
    };
    el.onlostpointercapture = () => { start = null; };
    el.onpointermove = event => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.px, dy = event.clientY - start.py;
      const move = !start.resize;
      const parent = rect(stage);
      let width = move ? start.width : start.width + (Math.abs(dx) >= Math.abs(dy) ? dx : dy * start.width / start.height);
      if (el === radar) {
        width = clamp(width, 180, 560);
        draft.miniSize = width;
        draft.miniPos = {
          x: clamp(start.x + (move ? dx : 0) + work.originX, work.x, work.x + work.width - width),
          y: clamp(start.y + (move ? dy : 0) + work.originY, work.y, work.y + work.height - width),
        };
        draw();
        return;
      }
      if (!move) {
        draft[key('Size')] = radar ? clamp(width * 100 / radar.offsetWidth, 40, Math.ceil(parent.width * 100 / radar.offsetWidth))
          : clamp(width, 200, parent.width);
        draw();
      }
      const size = rect(card);
      const box = { width: size.width, height: size.height,
        x: clamp(start.x + (move ? dx : 0), parent.x, parent.right - size.width),
        y: clamp(start.y + (move ? dy : 0), parent.y, parent.bottom - size.height) };
      Object.assign(draft, globalThis.guidePlacement(box, radar ? rect(radar) : parent, prefix, useB));
      draw();
    };
  }
  drag(card);
  if (radar) drag(radar);
  draw();
  return () => measure.disconnect();
}

export function editMapGuide(cfg, settings, activeB) {
  return new Promise(resolve => {
    const host = document.createElement('dialog');
    host.id = 'map-editor';
    host.className = 'guide-workspace';
    const map = document.querySelector('#map-root');
    const stage = document.createElement('div');
    stage.style.position = 'absolute';
    const card = document.createElement('div');
    card.className = 'nearby-spawn-card';
    stage.append(card);
    host.append(stage);
    document.body.append(host);
    const layout = () => {
      positionBox(stage, rect(map));
      for (const side of ['quest', 'legend']) {
        const name = '--route-' + side + '-gutter';
        stage.style.setProperty(name, getComputedStyle(map).getPropertyValue(name));
      }
    };
    const resize = new ResizeObserver(layout);
    resize.observe(map);
    const cancel = () => finish(null);
    let cleanup;
    function finish(patch) {
      resize.disconnect();
      cleanup?.();
      settings.removeEventListener('close', cancel);
      host.close();
      host.remove();
      settings.classList.remove('guide-editing');
      resolve(patch);
    }
    settings.addEventListener('close', cancel);
    host.oncancel = event => { event.preventDefault(); cancel(); };
    settings.classList.add('guide-editing');
    host.showModal();
    layout();
    const sample = createNearbySpawnCard(card, { onSnooze() {}, onDisable() {}, onInspect() {} });
    sample.update([{ label: '化学品 - 4 · 在海关找到装有化学品的载具', spawnKey: 'chemical-4',
      imageUrl: document.querySelector('#mini-guide-image').getAttribute('src'), meters: 12, sameFloor: true }]);
    const paint = bindNearbyLayout(card);
    cleanup = guideEditor({ host, stage, card, config: cfg, finish, paint, activeB });
  });
}
