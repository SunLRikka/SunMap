import * as art from './pointer-art.js';
export const { pointerArt, pointerMascot } = art.default || globalThis.SunMapPointer;
let dismiss;

export function pointAtItem(element, { name, value, effect, companion, id } = {}) {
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
  function place() {
    const r = element.getBoundingClientRect();
    if (!element.isConnected || !r.width || r.bottom <= 0 || r.top >= innerHeight) return clear();
    const x = r.left + r.width / 2;
    const left = Math.max(5, Math.min(innerWidth - tip.offsetWidth - 5, x - tip.offsetWidth / 2));
    const below = r.top < tip.offsetHeight + 14;
    tip.classList.toggle('below', below);
    tip.style.setProperty('--arrow', Math.round(Math.min(tip.offsetWidth - 10, Math.max(10, x - left))) + 'px');
    tip.style.left = left + 'px';
    tip.style.top = (below ? r.bottom + 10 : r.top - tip.offsetHeight - 10) + 'px';
  }
  function clear() {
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
