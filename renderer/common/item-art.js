import { backgrounds, specialSlots, artAliases } from './item-art-data.js';

// -grid 自带英文，-icon 和 base-image 都是无字原图。项目 S2 的备用图也没有角标。
const projectS2 = '6aede7f52510c33996f99bd6';
export function localItemImage(src) {
  const match = /^app:\/\/data\/(item-art|item-icons)\/([a-f0-9]{24})(-icon|-grid)?\.webp$/.exec(src);
  if (!match) return null;
  const [,directory,id,kind] = match;
  const bg = backgrounds[id];
  const original = bg ? 'app://data/item-art/' + (artAliases[id] || id) + '.webp' : '';
  return { id, bg, original, printed:directory === 'item-icons' && kind === '-grid' && id !== projectS2 };
}

export function itemArt(id, { w, h } = {}, grid, icon) {
  const bg = Object.hasOwn(backgrounds, id) && backgrounds[id];
  const base = bg && 'app://data/item-art/' + (artAliases[id] || id) + '.webp';
  const useIcon = !w || w * h === 1;
  const sources = [...new Set([base, useIcon && icon, grid, icon].filter(Boolean))];
  const labeled = id !== projectS2 && grid !== icon ? grid : '';
  return { bg, special: specialSlots.has(id), sources, labeled };
}

export function carryArt(id, name) {
  const path = 'app://data/item-icons/' + encodeURIComponent(id);
  const { bg, special, sources, labeled } = itemArt(id, {}, path + '-grid.webp', path + '-icon.webp');
  const frame = document.createElement('span');
  frame.className = 'carry-art';
  if (bg) frame.dataset.itemBg = bg;
  if (special) frame.dataset.special = '1';
  const img = document.createElement('img');
  img.alt = name;
  const next = () => {
    const src = sources.shift();
    if (!src) img.onerror = null;
    frame.classList.toggle('has-print', !src || src === labeled);
    img.src = src || 'app://renderer/common/item-placeholder.svg';
  };
  img.onerror = next;
  next();
  frame.append(img);
  return frame;
}
