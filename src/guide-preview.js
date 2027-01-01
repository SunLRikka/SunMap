'use strict';

const { defaultPos, clampToWorkArea, clampMiniSize } = require('./mini-geometry');
const { stripRetiredSettings } = require('./settings-migration');

// 显示器原点和工作区均来自 Electron 的 DIP 坐标系。跨 DPI 屏幕不能再乘像素倍率。
function radarTarget(cfg, screen, liveBounds) {
  const fixed = screen.getAllDisplays().find(d => String(d.id) === String(cfg.miniDisplayId));
  const saved = liveBounds || cfg.miniPos;
  const valid = Number.isFinite(saved?.x) && Number.isFinite(saved?.y);
  const previous = valid && screen.getDisplayMatching({ x: saved.x, y: saved.y, width: cfg.miniSize, height: cfg.miniSize });
  const display = fixed || previous || screen.getPrimaryDisplay();
  const area = display.bounds || display.workArea;
  const size = clampMiniSize(cfg.miniSize);
  const pos = previous && previous.id === display.id
    ? clampToWorkArea(saved.x, saved.y, size, display.workArea) : defaultPos(size, display.workArea);
  return { area, work: display.workArea, pos, id: display.id };
}

function radarPatch(result, target) {
  if (!result) return null;
  const source = stripRetiredSettings(result);
  const patch = Object.fromEntries(Object.entries(source).filter(([key]) => /^miniGuide(Size|Position|X|Y)B?$/.test(key)));
  if (Number.isFinite(result.miniPos?.x) && Number.isFinite(result.miniPos?.y)) {
    patch.miniSize = clampMiniSize(result.miniSize);
    patch.miniPos = clampToWorkArea(result.miniPos.x, result.miniPos.y, patch.miniSize, target.work);
  }
  return patch;
}

// 独立的编辑层只接收示例和几何设置。取消、主窗关闭、渲染崩溃都必须恢复原雷达。
function registerGuidePreview({ ipcMain, BrowserWindow, screen, preload, owner, radar, read, activeB, restore }) {
  let pending;
  ipcMain.handle('guide:preview-data', event => pending?.win.webContents === event.sender ? pending.data : null);
  ipcMain.on('guide:finish-preview', (event, result) => {
    if (!pending || event.senderFrame !== event.sender.mainFrame) return;
    if (pending.win.webContents === event.sender) pending.result = radarPatch(result, pending.target);
    else if (pending.sender !== event.sender || result) return;
    pending.win.destroy();
  });
  ipcMain.handle('guide:preview', async event => {
    if (pending || event.sender !== owner()?.webContents || event.senderFrame !== event.sender.mainFrame) return null;
    const parent = owner();
    const mini = radar();
    const cfg = read();
    const target = radarTarget(cfg, screen, mini?.getBounds());
    const data = { target, activeB: activeB(), config: Object.fromEntries(Object.entries(cfg)
      .filter(([key]) => /^mini(Guide|Size$|Shape$|Opacity$|DefaultZoom$)/.test(key))) };
    const win = new BrowserWindow({ ...target.area, frame: false, show: false, transparent: true,
      backgroundColor: '#00000000', resizable: false, movable: false, maximizable: false, minimizable: false,
      roundedCorners: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false } });
    const active = pending = { win, sender: event.sender, data, target };
    const close = () => { if (!win.isDestroyed()) win.destroy(); };
    const closed = new Promise(resolve => win.once('closed', resolve));
    try {
      parent.once('closed', close);
      event.sender.once('did-start-loading', close);
      event.sender.once('render-process-gone', close);
      screen.on('display-removed', close);
      screen.on('display-metrics-changed', close);
      win.webContents.once('render-process-gone', close);
      win.webContents.on('before-input-event', (e, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape') { e.preventDefault(); close(); }
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      await win.loadURL('app://renderer/guide-preview.html');
      if (!win.isDestroyed()) {
        if (mini && !mini.isDestroyed()) { mini.setOpacity(0); mini.guideCard?.update(); }
        win.setBounds(target.area, false);
        win.show();
      }
      await closed;
      return active.result || null;
    } finally {
      close();
      pending = null;
      parent.removeListener('closed', close);
      event.sender.removeListener('did-start-loading', close);
      event.sender.removeListener('render-process-gone', close);
      screen.removeListener('display-removed', close);
      screen.removeListener('display-metrics-changed', close);
      if (mini && !mini.isDestroyed()) restore();
    }
  });
}

module.exports = { registerGuidePreview, radarTarget, radarPatch };
