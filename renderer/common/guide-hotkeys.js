// 只在雷达提示可见时生效。主进程派发、冲突校验和设置键盘共用同一张表。
(() => {
  const keys = {
    '-': { command: 'guide-prev', label: '雷达刷点上一图' },
    '=': { command: 'guide-next', label: '雷达刷点下一图' },
    'Shift+=': { command: 'guide-point', label: '雷达切换刷点' },
    '\x60': { command: 'guide-inspect', label: '雷达标记已搜' },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = keys;
  else globalThis.SunMapGuideHotkeys = keys;
})();
