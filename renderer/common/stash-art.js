const placeholder = 'app://renderer/common/item-placeholder.svg';
const localImage = file => typeof file === 'string' && /^[\w-]+\.webp$/.test(file)
  ? 'app://data/item-icons/' + file : '';

export function stashArtHtml(item, slot) {
  // 旧库存可能只保留了物品 ID。格子图按实际占格导出，4×4 垃圾箱用小图会从 64px 放大。
  const id = /^[a-f0-9]{24}$/i.test(item?.id) ? item.id : '';
  const grid = localImage(item?.grid ?? (id && id + '-grid.webp'));
  const icon = localImage(item?.icon ?? (id && id + '-icon.webp'));
  const fallback = grid && icon && grid !== icon ? ' data-icon="' + icon + '"' : '';
  const axis = Math.sign(slot?.w - slot?.h) || 0;
  return '<span class="stash-art"><img class="thumb" alt="" loading="lazy" decoding="async" data-axis="' +
    axis + '"' + fallback + ' src="' + (grid || icon || placeholder) + '"></span>';
}

export function wireStashArt(root) {
  for (const img of root.querySelectorAll('.stash-art img')) {
    if (img.dataset.wired) continue;
    img.dataset.wired = '1';
    // 武器改装后占格可能与资料库不同，实际图片和截图格子一横一竖时才需要旋转。
    const orient = () => img.classList.toggle('rotated',
      (img.naturalWidth - img.naturalHeight) * Number(img.dataset.axis) < 0);
    const fallback = () => {
      if (img.getAttribute('src') === placeholder) return;
      img.src = img.dataset.icon || placeholder;
      delete img.dataset.icon;
    };
    img.addEventListener('load', orient);
    img.addEventListener('error', fallback);
    if (img.complete) img.naturalWidth ? orient() : fallback();
  }
}
