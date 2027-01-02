import { itemArt, isItemArtId } from './item-art.js';

const placeholder = 'app://renderer/common/item-placeholder.svg';
const localImage = file => typeof file === 'string' && /^[\w-]+\.webp$/.test(file)
  ? 'app://data/item-icons/' + file : '';

export function stashArtHtml(item, slot, openItem = false) {
  // 旧库存可能只保留了物品 ID。格子图按实际占格导出，4×4 垃圾箱用小图会从 64px 放大。
  const id = isItemArtId(item?.id) ? item.id : '';
  const grid = localImage(item?.grid ?? (id && id + '-grid.webp'));
  const icon = localImage(item?.icon ?? (id && id + '-icon.webp'));
  const { bg, special, sources, labeled } = itemArt(id, slot, grid, icon);
  const [src = placeholder, second, third] = sources;
  const fallback = (second ? ' data-icon="' + second + '"' : '') + (third ? ' data-last="' + third + '"' : '');
  const print = labeled ? ' data-print="' + labeled + '"' : '';
  const attrs = (id ? ' data-stash-id="' + id + '"' : '') + (bg ? ' data-item-bg="' + bg + '"' : '') + (special ? ' data-special="1"' : '');
  const axis = Math.sign(slot?.w - slot?.h) || 0;
  const detail = id && openItem ? ' data-item-detail="' + id + '"' : '';
  return '<span class="stash-art"' + attrs + detail + '><img class="thumb" alt="" loading="lazy" decoding="async" data-axis="' +
    axis + '"' + (id ? ' data-art-id="' + id + '"' : '') + fallback + print + (src === labeled ? ' data-has-print' : '') + ' src="' + src + '"></span>';
}

export function wireStashArt(root) {
  for (const img of root.querySelectorAll('.stash-art img')) {
    if (img.dataset.wired) continue;
    img.dataset.wired = '1';
    const orient = () => {
      const axis = Number(img.dataset.axis);
      // 项目 S2 的竖直卷筒居中放在横幅上。只裁掉这张图的侧边留白，
      // 以后补回常规格子图或加载占位图时仍按图片自身的方向处理。
      const roll = axis !== 0 && img.naturalWidth === 512 && img.naturalHeight === 350 &&
        /\/6aede7f52510c33996f99bd6-(?:grid|icon)\.webp$/.test(img.src);
      img.classList.toggle('stash-roll', roll);
      img.classList.toggle('rotated', (roll ? -1 : img.naturalWidth - img.naturalHeight) * axis < 0);
    };
    const fallback = () => {
      if (img.getAttribute('src') === placeholder) return;
      const src = img.dataset.icon || placeholder;
      if (src === img.dataset.print || src === placeholder) img.dataset.hasPrint = '';
      else delete img.dataset.hasPrint;
      img.src = src;
      if (img.dataset.last) img.dataset.icon = img.dataset.last;
      else delete img.dataset.icon;
      delete img.dataset.last;
    };
    img.addEventListener('load', orient);
    img.addEventListener('error', fallback);
    if (img.complete) img.naturalWidth ? orient() : fallback();
  }
}
