'use strict';

const { radarGuideRect, guidePreset, radarGuideOpacity } = require('../renderer/common/guide-layout');

// 雷达本身会被 Windows 裁成圆形，放大它还会改变位置记忆、鼠标命中和缩放中心。
// 图片用独立的无焦点子窗，只有附近确实有图时才创建，跟随原窗的移动、避让和穿透状态。
function attachRadarGuide(owner, { BrowserWindow, screen, preload, read, log, onGuideEnd }) {
  let child, ready = false, lastBounds, lastPayload, lastOpacity, lastIgnore;
  function update() {
    if (owner.isDestroyed()) return;
    const { state, settings, avoiding, onBar } = read();
    const cfg = guidePreset(settings, state.guidePresetB);
    const g = state.miniGuide;
    if (!g || state.guideHidden || !cfg?.miniSpawnGuide || !state.position || state.raidRole === 'scav' ||
        g.mapId !== state.mapId || g.epoch !== state.questEpoch || !owner.isVisible() ||
        avoiding === 'hide' || (cfg.miniClickThrough && onBar)) {
      if (child?.isVisible()) {
        // Windows 收起置顶子窗时可能让仍然可见的雷达落到游戏后面。只在实际收图时恢复一次。
        const reveal = !g && state.position && state.raidRole !== 'scav' && !avoiding &&
          !state.guideHidden && settings.miniVisible && settings.miniRadar !== false && owner.isVisible();
        child.hide();
        if (reveal && !owner.isDestroyed()) onGuideEnd?.(owner);
      }
      return;
    }
    const b = owner.getBounds();
    const display = screen.getDisplayMatching(b);
    const bounds = radarGuideRect(b, display.bounds || display.workArea, cfg, !!g.src);
    if (!child) {
      const win = new BrowserWindow({ ...bounds, parent: owner, frame: false, show: false,
        focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
        backgroundColor: '#0b151e', roundedCorners: false, minimizable: false, maximizable: false,
        webPreferences: { preload, contextIsolation: true, nodeIntegration: false } });
      child = win;
      win.setAlwaysOnTop(true, 'screen-saver');
      win.webContents.on('did-finish-load', () => { ready = true; lastPayload = null; update(); });
      win.on('closed', () => {
        child = null;
        ready = false;
        lastBounds = lastPayload = lastOpacity = lastIgnore = null;
      });
      win.loadURL('app://renderer/radar-guide.html').catch(e => {
        log('攻略图加载失败 ' + e.message);
        if (!win.isDestroyed()) win.destroy();
      });
    }
    if (!ready) return;
    const nextBounds = JSON.stringify(bounds);
    if (lastBounds !== nextBounds) {
      child.setBounds(bounds, false);
      lastBounds = nextBounds;
    }
    // 仅在避让或静默验收期间受主窗限制，平时攻略图可比雷达更清晰。
    const parentOpacity = owner.getOpacity();
    const opacity = Math.min(radarGuideOpacity(cfg), avoiding || parentOpacity === 0 ? parentOpacity : 1);
    if (lastOpacity !== opacity) child.setOpacity(lastOpacity = opacity);
    const ignore = !!(cfg.miniClickThrough || avoiding);
    if (lastIgnore !== ignore) child.setIgnoreMouseEvents(lastIgnore = ignore);
    const config = { miniGuidePosition: cfg.miniGuidePosition, miniGuidePrev: cfg.miniGuidePrev, miniGuideNext: cfg.miniGuideNext,
      miniGuidePoint: cfg.miniGuidePoint, miniGuideInspect: cfg.miniGuideInspect };
    const payload = { guide: g, config, size: b.width };
    const key = JSON.stringify(payload);
    if (lastPayload !== key) {
      child.webContents.send('mini:guide-card', payload);
      lastPayload = key;
    }
    if (!child.isVisible()) child.showInactive();
  }
  for (const event of ['show', 'hide', 'move', 'resize']) owner.on(event, update);
  owner.on('closed', () => { if (child && !child.isDestroyed()) child.destroy(); });
  return { update, owns: wc => !!child && child.webContents === wc };
}

module.exports = { attachRadarGuide };
