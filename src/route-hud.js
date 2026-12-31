'use strict';

const { routeHudLayout } = require('../renderer/common/route-hud-layout');

const clean = s => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 180) : '';
function normalizeRouteHud(cfg) {
  cfg.routeHudEnabled = cfg.routeHudEnabled === true;
  for (const [key, min, max, initial] of [['routeHudScale',60,200,100],['routeHudX',0,100,50],['routeHudY',0,100,50]]) {
    cfg[key] = Number.isFinite(cfg[key]) ? Math.max(min, Math.min(max, cfg[key])) : initial;
  }
}

// 只在当前战局有下一站时追踪前台。窗口穿透鼠标，拖动与缩放都在设置画布上操作。
function createRouteHud({ context, foreground, clientArea, makeWindow, log, schedule = setTimeout, cancel = clearTimeout, now = Date.now }) {
  let next = null, win = null, ready = false, timer = null, running = false;
  let area = null, areaAt = -Infinity, lastBounds = '', sent = '';
  function close() {
    cancel(timer);
    timer = null;
    if (win && !win.isDestroyed()) win.destroy();
    win = area = null;
    ready = false;
    sent = lastBounds = '';
  }
  function valid() {
    const { mapId, settings, active } = context();
    return next && next.mapId === mapId && settings?.routeHudEnabled && active;
  }
  function update(rect) {
    const cfg = context().settings;
    const { x,y,width,height } = routeHudLayout(cfg,rect.width,rect.height);
    const bounds = { x:rect.x+x, y:rect.y+y, width, height };
    if (!win || win.isDestroyed()) {
      const current = win = makeWindow(bounds);
      ready = false;
      lastBounds = sent = '';
      win.setIgnoreMouseEvents(true);
      win.setAlwaysOnTop(true,'screen-saver');
      win.webContents.once('did-finish-load', () => {
        if (win === current) { ready = true; sync(); }
      });
      win.loadURL('app://renderer/route-hud.html').catch(() => {
        if (win === current) { close(); next = null; log?.('路线提示加载失败'); }
      });
    }
    if (!ready) return;
    const key = JSON.stringify(bounds);
    if (key !== lastBounds) { win.setBounds(bounds); lastBounds = key; }
    const data = JSON.stringify(next);
    if (sent !== data) { win.webContents.send('route:hud-text', next); sent = data; }
    if (!win.isVisible()) win.showInactive();
  }
  async function tick() {
    timer = null;
    if (running || !valid()) return;
    running = true;
    const current = next;
    try {
      if (!await foreground()) {
        if (win && !win.isDestroyed() && win.isVisible()) win.hide();
        area = null;
        return;
      }
      if (!valid() || current !== next) return;
      // 只读取游戏客户区几何。慢查询期间切图、取消或失焦，不能重新显示旧目标。
      if (!area || now() - areaAt > 2500) {
        const measured = await clientArea();
        if (current !== next || !valid()) return;
        if (!measured || !await foreground()) {
          if (win && !win.isDestroyed()) win.hide();
          area = null;
          return;
        }
        area = measured;
        areaAt = now();
      }
      if (current === next && valid()) update(area);
    } catch {
      if (win && !win.isDestroyed()) win.hide();
      area = null;
    } finally {
      running = false;
      if (valid()) {
        timer = schedule(tick, current === next ? 200 : 0);
        timer?.unref?.();
      } else close();
    }
  }
  function sync() {
    if (!valid()) { close(); return; }
    if (running) return;
    cancel(timer);
    void tick();
  }
  function set(data) {
    if (data == null) { next = null; close(); return true; }
    if (!data.mapId || data.mapId !== context().mapId || !clean(data.title)) return false;
    next = { mapId:data.mapId, title:clean(data.title), detail:clean(data.detail) };
    sync();
    return true;
  }
  return { set, sync };
}
module.exports = { createRouteHud, normalizeRouteHud };
