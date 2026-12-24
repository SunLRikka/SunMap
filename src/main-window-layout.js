'use strict';

// 保存普通窗口在所属屏幕内的相对位置。拔屏或改分辨率后，保证标题栏仍可拖动。
function restoreLayout(saved, displays, primary, { minWidth = 900, minHeight = 560 } = {}) {
  if (!saved || !['x', 'y', 'width', 'height'].every(k => Number.isSafeInteger(saved[k]))) return null;
  const display = displays.find(d => d.id === saved.displayId) || primary;
  const area = display.workArea;
  const width = Math.min(area.width, Math.max(minWidth, saved.width));
  const height = Math.min(area.height, Math.max(minHeight, saved.height));
  return { x: area.x + Math.max(0, Math.min(saved.x, area.width - width)),
    y: area.y + Math.max(0, Math.min(saved.y, area.height - height)), width, height };
}
function windowLimits(display, { minWidth = 900, minHeight = 560 } = {}) {
  return { minWidth: Math.min(minWidth, display.workArea.width),
    minHeight: Math.min(minHeight, display.workArea.height) };
}

function rememberLayout(win, screen, persist, limits) {
  // Electron 坐标已经是 DIP。拔屏或改缩放后只在普通窗口状态纠偏。
  let fitTimer;
  function fit() {
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const { minWidth, minHeight } = windowLimits(display, limits);
    const [w, h] = win.getMinimumSize();
    if (w !== minWidth || h !== minHeight) win.setMinimumSize(minWidth, minHeight);
    if (win.isMaximized()) return;
    const area = display.workArea;
    const next = restoreLayout({ ...bounds, x: bounds.x - area.x, y: bounds.y - area.y }, [], display, limits);
    if (next && Object.keys(next).some(k => next[k] !== bounds[k])) win.setBounds(next);
  }
  function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 150); }
  const events = ['display-removed', 'display-added', 'display-metrics-changed'];
  for (const name of events) screen.on?.(name, scheduleFit);
  for (const name of ['restore', 'unmaximize', 'leave-full-screen', 'moved']) win.on(name, scheduleFit);
  win.once('closed', () => {
    clearTimeout(timer);
    clearTimeout(fitTimer);
    for (const name of events) screen.removeListener?.(name, scheduleFit);
  });
  let timer;
  function save() {
    clearTimeout(timer);
    if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    const bounds = win.getNormalBounds();
    const display = screen.getDisplayMatching(win.getBounds());
    persist({ ...bounds, x: bounds.x - display.workArea.x, y: bounds.y - display.workArea.y,
      displayId: display.id, maximized: win.isMaximized() });
  }
  for (const name of ['resize', 'move', 'maximize', 'unmaximize']) {
    win.on(name, () => { clearTimeout(timer); timer = setTimeout(save, 350); });
  }
  win.on('close', save);
}
module.exports = { restoreLayout, rememberLayout, windowLimits };
