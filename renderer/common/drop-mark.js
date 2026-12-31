'use strict';

(() => {
  function tint(node, display) {
    const color = /^#[a-f0-9]{6}$/i.test(display?.backpackNeedColor) ? display.backpackNeedColor : '#ffd25d';
    const [r, g, b] = color.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    node.style.backgroundColor = color;
    node.style.color = r * 299 + g * 587 + b * 114 >= 140000 ? '#171717' : '#fff';
  }

  // 两种图案可能都选 ×。需求标记始终用圆形底，预览与局内格子共用同一套尺寸。
  function paint(node, display, need, cell) {
    const key = need ? 'backpackNeed' : 'backpackDrop';
    node.dataset.icon = display[key + 'Icon'] || (need ? 'cross' : 'drop');
    node.dataset.position = display[key + 'Position'] || 'bottom-left';
    if (need) {
      node.dataset.need = 'true';
      tint(node, display);
    }
    const size = display[key + 'Size'] || 40;
    node.style.width = cell == null ? size + '%' : cell * size / 100 + 'px';
    return size;
  }

  function symbol(display) {
    return display?.backpackNeedIcon === 'drop' ? '丢' : display?.backpackNeedIcon === 'down' ? '↓' : '×';
  }

  const api = { paint, symbol, tint };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.AquaDropMark = api;
})();
