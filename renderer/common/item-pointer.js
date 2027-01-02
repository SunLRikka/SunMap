import * as art from './pointer-art.js';
export const { pointerArt, pointerMascot } = art.default || globalThis.SunMapPointer;
let dismiss;

function intersect(a, b) {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right), bottom = Math.min(a.bottom, b.bottom);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

// 容器可以拖到窗口内的任意位置。仅按屏幕顶部留白判断，会把提示压在容器标题和标签上。
export function pointerPosition(cell, frame, width, height, screen, labels) {
  const rect = intersect(cell, frame);
  if (!rect) return null;
  const x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2;
  const clamp = (n, max) => Math.max(5, Math.min(max - 5, n));
  const left = clamp(x - width / 2, screen.width - width);
  const top = clamp(y - height / 2, screen.height - height);
  const choices = [
    ['above', left, rect.top - height - 10],
    ['below', left, rect.bottom + 10],
    ['left', rect.left - width - 10, top],
    ['right', rect.right + 10, top],
    // 密集的容器标签挡住四周时，移到仓库格子外，保留指向同一行的箭头。
    ['left', frame.left - width - 10, top],
    ['right', frame.right + 10, top],
  ];
  for (const [side, l, t] of choices) {
    if (l < 5 || t < 5 || l + width > screen.width - 5 || t + height > screen.height - 5) continue;
    if (side === 'above' && t < frame.top) continue;
    const vertical = side === 'above' || side === 'below';
    const box = { left:l - 4, top:t - 4, right:l + width + 4, bottom:t + height + 4 };
    if (labels.some(label => intersect(box, label))) continue;
    const arrow = Math.min((vertical ? width : height) - 10, Math.max(10, vertical ? x - l : y - t));
    return { side, left:l, top:t, arrow };
  }
  return null;
}

export function pointAtItem(element, { name, value, effect, companion, id, zoom = false } = {}) {
  dismiss?.();
  if (!element?.isConnected) return false;
  const tip = document.createElement('div');
  tip.className = 'item-pointer';
  tip.dataset.itemId = id;
  tip.dataset.effect = effect;
  tip.setAttribute('role', 'status');
  if (companion) tip.append(pointerMascot(pointerArt(value, effect)));
  const text = document.createElement('span');
  text.textContent = name;
  tip.append(text);
  if (Number.isFinite(value) && value > 0) {
    const price = document.createElement('b');
    price.textContent = Math.round(value).toLocaleString('zh-CN') + ' ₽';
    tip.append(price);
  }
  document.body.append(tip);
  const scroll = element.closest('.stash-scroll');
  const panel = element.closest('.stash-panel');
  let startZoom = zoom && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function place() {
    if (!element.isConnected) return clear();
    const screen = { width:innerWidth, height:innerHeight, left:0, top:0, right:innerWidth, bottom:innerHeight };
    const frame = scroll ? intersect(screen, scroll.getBoundingClientRect()) : screen;
    const cell = element.getBoundingClientRect();
    if (!frame || !intersect(cell, frame)) return clear();
    const labels = [];
    for (const bar of panel?.querySelectorAll('.case-title,.case-tools,.stash-grid-tools') || []) {
      labels.push(bar.getBoundingClientRect());
    }
    for (const grid of panel?.querySelectorAll('.stash-scroll') || []) {
      const bounds = grid.getBoundingClientRect();
      for (const tag of grid.querySelectorAll('.stash-slot em')) {
        const visible = intersect(tag.getBoundingClientRect(), bounds);
        if (visible) labels.push(visible);
      }
    }
    const position = pointerPosition(cell, frame, tip.offsetWidth, tip.offsetHeight, screen, labels);
    if (startZoom) {
      startZoom = false;
      // 靠边的物品向网格内放大，避免最后一格短暂撑出滚动条。
      const x = cell.left - frame.left < cell.width * .15 ? 'left' : frame.right - cell.right < cell.width * .15 ? 'right' : 'center';
      const y = cell.top - frame.top < cell.height * .15 ? 'top' : frame.bottom - cell.bottom < cell.height * .15 ? 'bottom' : 'center';
      element.style.setProperty('--item-jump-origin', x + ' ' + y);
      element.addEventListener('animationend', stopZoom);
      element.addEventListener('animationcancel', stopZoom);
      element.classList.add('item-jump-zoom');
    }
    tip.style.visibility = position ? '' : 'hidden';
    if (!position) return;
    tip.dataset.side = position.side;
    tip.style.setProperty('--arrow', Math.round(position.arrow) + 'px');
    tip.style.left = position.left + 'px';
    tip.style.top = position.top + 'px';
  }
  function stopZoom() {
    if (!zoom) return;
    element.classList.remove('item-jump-zoom');
    element.style.removeProperty('--item-jump-origin');
    element.removeEventListener('animationend', stopZoom);
    element.removeEventListener('animationcancel', stopZoom);
  }
  function clear() {
    stopZoom();
    tip.remove();
    clearTimeout(timer);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    window.removeEventListener('pointerdown', clear, true);
    if (dismiss === clear) dismiss = null;
  }
  const timer = setTimeout(clear, 3200);
  dismiss = clear;
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  window.addEventListener('pointerdown', clear, true);
  place();
  return true;
}
