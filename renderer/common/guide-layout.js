// 预览和实际雷达共用，按屏幕逻辑像素计算。独立图片窗可以跨出雷达，不能跨出当前显示器。
(() => {
  const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)));
  function radarGuideRect(radar, area, config, image = true) {
    const requested = radar.width * (config.miniGuideSize ?? 180) / 100;
    const width = clamp(image ? requested : Math.min(300, requested), 1, area.width);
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
  function guidePreset(config, useB) {
    if (!useB) return config;
    const current = { ...config };
    for (const prefix of ['miniGuide', 'nearbyGuide']) {
      for (const field of ['Position', 'X', 'Y', 'Size']) {
        const name = prefix + field;
        current[name] = config[name + 'B'] ?? config[name];
      }
    }
    return current;
  }

  // 拖动从实际显示的左上角开始。靠边夹紧时，不能把已被裁掉的偏移也算进下一次拖动。
  function guidePlacement(rect, anchor, prefix, useB) {
    const suffix = useB ? 'B' : '';
    return {
      [prefix + 'Position' + suffix]: 'center',
      [prefix + 'X' + suffix]: Math.round(rect.x) - Math.round(anchor.x + (anchor.width - rect.width) / 2),
      [prefix + 'Y' + suffix]: Math.round(rect.y) - Math.round(anchor.y + (anchor.height - rect.height) / 2),
    };
  }
  function radarGuideOpacity(config) {
    const n = config.miniGuideOpacity;
    return Number.isFinite(n) ? clamp(n, 20, 100) / 100 : .8;
  }
  const api = { radarGuideRect, guidePreset, guidePlacement, radarGuideOpacity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(globalThis, api);
})();
