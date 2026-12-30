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
      img.src = img.dataset.icon || placeholder;
      delete img.dataset.icon;
    };
    img.addEventListener('load', orient);
    img.addEventListener('error', fallback);
    if (img.complete) img.naturalWidth ? orient() : fallback();
  }
}
