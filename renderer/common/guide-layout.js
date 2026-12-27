// 预览和实际雷达共用，按屏幕逻辑像素计算。独立图片窗可以跨出雷达，不能跨出当前显示器。
(() => {
  const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)));
  function radarGuideRect(radar, area, config, image = true) {
    const requested = radar.width * (config.miniGuideSize ?? 180) / 100;
    const width = clamp(image ? requested : Math.min(300, requested), 1,
      Math.min(area.width, image ? (area.height - 8) * 16 / 9 + 8 : area.width));
    const height = Math.min(area.height, (image ? Math.round((width - 8) * 9 / 16) + 8 : 94) + (width < 120 ? 92 : 0));
    const position = config.miniGuidePosition;
    // 小图贴内沿。放大超过雷达后，选定方向上的边缘向外延伸，避免左右含义反转。
    const anchor = (start, size, span, before, after) => {
      const d = Math.abs(span - size) / 2;
      return start + (span - size) / 2 + (position === before ? -d : position === after ? d : 0);
    };
    return { width, height,
      x: clamp(anchor(radar.x, width, radar.width, 'left', 'right') + (config.miniGuideX || 0), area.x, area.x + area.width - width),
      y: clamp(anchor(radar.y, height, radar.height, 'top', 'bottom') + (config.miniGuideY || 0), area.y, area.y + area.height - height) };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { radarGuideRect };
  else globalThis.radarGuideRect = radarGuideRect;
})();
