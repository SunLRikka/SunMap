'use strict';

const { loadAdvice, loadReminder, loadAnchor } = require('./backpack-load');

const { treasureMarks, createHealthCooldown } = require('./raid-mascots');
const { createHealthCycle } = require('./health-page');

const { centeredCanvas } = require('./ocr-frame');

const BACKPACK_HUD_MIN_WIDTH = 360;
const BACKPACK_HUD_MIN_HEIGHT = 180;

function savedBackpackHudBounds(bounds) {
  if (!bounds) return null;
  const { x, y, width, height } = bounds;
  if (![x, y, width, height].every(value => Number.isInteger(value) && Math.abs(value) <= 0x7fffffff)
      || width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

function backpackHudBounds(workArea, preferred = {}) {
  const { x, y, width, height } = preferred;
  const margin = 16;
  const restoredWidth = Math.min(workArea.width, Math.max(BACKPACK_HUD_MIN_WIDTH, width ?? 544));
  const restoredHeight = Math.min(workArea.height, Math.max(BACKPACK_HUD_MIN_HEIGHT, height ?? 335));
  const right = workArea.x + workArea.width - restoredWidth;
  const bottom = workArea.y + workArea.height - restoredHeight;
  return {
    width: restoredWidth, height: restoredHeight,
    x: Math.max(workArea.x, Math.min(right, x ?? right - margin)),
    y: Math.max(workArea.y, Math.min(bottom, y ?? bottom - margin)),
  };
}

function backpackGridLayout(client, original, display, origin) {
  if (!savedBackpackHudBounds(client) || client.width !== original.width || client.height !== original.height) return null;
  const { bounds, scaleFactor } = display;
  const x = client.x - origin.x, y = client.y - origin.y;
  // A single transparent window cannot follow two different monitor DPIs.
  if (x < -2 || y < -2 || x + client.width > bounds.width * scaleFactor + 2
      || y + client.height > bounds.height * scaleFactor + 2) return null;
  return { bounds, offset: { x: x + centeredCanvas(original.width, original.height).offsetX, y },
    client: { x, y, width: client.width, height: client.height } };
}

function backpackDismissKey(code, keys, settings, modified = false) {
  return code === keys.Escape || (keys.Tab != null && code === keys.Tab && !modified && settings.backpackCloseOnTab !== false);
}

function visibleInventory(payload, display) {
  if (!Array.isArray(payload.rows)) return payload;
  const ignored = new Set(Array.isArray(display?.backpackIgnored) ? display.backpackIgnored : []);
  // 忽略物品会扣除估价。类别只筛选列表，格子上的丢弃建议独立开关。
  const exceptions = new Set(display?.backpackFoodExceptions || []);
  const inventory = payload.rows.filter(row => !ignored.has(row.itemId)
    && (!row.food || display?.backpackKeepFood === false || exceptions.has(row.itemId))).map(row => {
    return row.insuredLow ? { ...row, advice: display?.backpackIgnoreInsured ? 'value' : 'low' } : row;
  });
  const rows = inventory.filter(row => display?.backpackFilters?.[row.advice] !== false);
  if (rows.length === payload.rows.length && rows.every((row, i) => row === payload.rows[i])) return payload;
  const totals = { knownValue: 0, pricedRows: 0, unresolvedRows: 0, keepRows: 0, lowRows: 0 };
  for (const row of rows) {
    if (Number.isFinite(row.totalPrice)) { totals.knownValue += row.totalPrice; totals.pricedRows++; }
    if (row.advice === 'review' || row.needsReview) totals.unresolvedRows++;
    if (row.advice === 'keep') totals.keepRows++;
    if (row.advice === 'low') totals.lowRows++;
  }
  const summary = inventory.length === rows.length ? {} : {
    inventoryRows: inventory.length,
    inventoryValue: inventory.reduce((sum, row) => sum + (Number.isFinite(row.totalPrice) ? row.totalPrice : 0), 0),
  };
  return { ...payload, rows, totals, ...summary };
}

function createBackpackHud({ createWindow, createGridWindow, eligible, pageUrl, gridUrl, channel, log, isGameForeground }) {
  const windows = new Map();
  let current = null;
  let provisional = null;
  let latestPricing;
  let revision = 0;
  let closedAt = -Infinity;
  let gridRevision = 0;
  let gridClearedAt = -Infinity;
  const cycle = createHealthCycle();
  const cooldown = createHealthCooldown(() => performance.now());
  let mascotTimer;
  let mascotUntil = 0;
  let treasureRaid;
  const markedItems = [];

  function destroy(kind) {
    const window = windows.get(kind);
    windows.delete(kind);
    if (!window) return;
    clearTimeout(window.focusTimer);
    if (!window.win.isDestroyed()) window.win.destroy();
  }

  function clearGrid() {
    clearTimeout(mascotTimer);
    mascotUntil = 0;
    gridRevision++;
    gridClearedAt = Date.now();
    destroy('grid');
  }

  function containsHudPoint(point) {
    const win = windows.get('hud')?.win;
    if (!win || win.isDestroyed() || !win.isVisible()) return false;
    const { x, y, width, height } = win.getBounds();
    return point.x >= x && point.y >= y && point.x < x + width && point.y < y + height;
  }

  function close({ invalidate = true, keepCycle = false, pressedAt } = {}) {
    if (pressedAt != null && current?.context?.fileCreatedAt > pressedAt) return;
    if (!keepCycle) cycle.reset();
    clearTimeout(mascotTimer);
    mascotUntil = 0;
    if (invalidate) {
      revision++;
      closedAt = pressedAt ?? Date.now();
      clearGrid();
    }
    current = null;
    provisional = null;
    for (const kind of windows.keys()) destroy(kind);
  }

  function send(window, kind) {
    if (windows.get(kind) !== window || window.win.isDestroyed() || !current || !eligible(current.context)) return;
    if (!window.shown && provisional?.context === current.context && provisional !== current
        && current.payload.phase === 'final') {
      window.win.webContents.send(channel, forDisplay(provisional.payload, kind));
    }
    // 窗口可显示时才扣冷却。全显时不消耗单项模式的轮换进度。
    if (kind === 'grid' && current.payload.status === 'health') {
      if (window.shown) return;
      const { healthTargets, alerts, display, ...payload } = current.payload;
      const available = cooldown.available(healthTargets || alerts || [], display);
      if (!available.length) return close({ invalidate: false, keepCycle: true });
      const shown = display.mascotHealthShowAll !== false ? available
        : healthTargets ? [cycle.next(available, current.context)] : available.slice(0, 6);
      window.win.webContents.send(channel, { ...payload, display, alerts: shown });
      window.shown = true;
      window.win.showInactive();
      cooldown.record(shown);
      if (current.context.isAutoScreenshot) log?.('自动定位已显示状态 · ' + shown.map(a => a.art).join(','));
      mascotTimer = setTimeout(() => close({ invalidate: false, keepCycle: true }), 5500);
      mascotTimer.unref?.();
      return;
    }
    window.win.webContents.send(channel, forDisplay(current.payload, kind));
    if (kind === 'grid' && current.newMarks?.length && current.payload.treasure?.length) {
      markedItems.push(...current.newMarks);
      current.shownMarks = [...(current.shownMarks || []), ...current.newMarks];
      current.newMarks = null;
    }
    if (!window.shown) {
      window.shown = true;
      window.win.showInactive();
    }
  }

  function forDisplay(payload, kind) {
    if (payload.status === 'handover') return payload;
    const { display } = current.payload;
    const result = display ? { ...payload, display } : payload;
    const visible = visibleInventory(result, kind === 'grid' ? { ...display, backpackFilters: {} } : display);
    if (kind === 'grid' && payload.loadAlert && !current.loadShown) {
      cooldown.record([payload.loadAlert]);
      current.loadShown = true;
    }
    if (kind !== 'hud' || !payload.load) return visible;
    return { ...visible, loadAdvice: loadAdvice(payload.load, payload.phase === 'provisional' ? [] : visible.rows) };
  }

  async function watchGridForeground(window) {
    const foreground = await isGameForeground();
    if (windows.get('grid') !== window) return;
    if (foreground === false) {
      clearGrid();
      return;
    }
    if (!window.ready) {
      window.ready = true;
      send(window, 'grid');
    }
    window.focusTimer = setTimeout(() => watchGridForeground(window), 100);
    window.focusTimer.unref();
  }

  function update(kind, enabled, create, url) {
    if (!enabled || !create) { destroy(kind); return; }
    const existing = windows.get(kind);
    if (existing) {
      if (existing.ready) send(existing, kind);
      return;
    }
    const win = create(current.payload, current.context);
    if (!win) return;
    const window = { win, ready: false, shown: false };
    windows.set(kind, window);
    win.setAlwaysOnTop(true, 'screen-saver');
    if (kind === 'grid') win.setIgnoreMouseEvents(true);
    win.once('closed', () => {
      if (windows.get(kind) !== window) return;
      if (kind === 'hud') close();
      else destroy(kind);
    });
    win.webContents.once('did-finish-load', () => {
      if (windows.get(kind) !== window) return;
      if (kind === 'grid' && isGameForeground) {
        void watchGridForeground(window);
        return;
      }
      window.ready = true;
      send(window, kind);
    });
    win.loadURL(url).catch(() => {
      if (windows.get(kind) !== window) return;
      log?.(kind === 'grid' ? '格子标记页面加载失败' : '浮窗页面加载失败');
      destroy(kind);
    });
  }

  function visibleWindow(kind) {
    const window = windows.get(kind);
    return window?.shown && !window.win.isDestroyed() && window.win.isVisible() ? window : null;
  }

  function canRefreshInventory(context) {
    const origin = current?.context;
    if (!context?.isAutoScreenshot || !context.hasPosition || context.popup || !context.isInRaid || !origin?.isInRaid ||
        !origin.session || !origin.startedAt || !origin.mode || !origin.map || !origin.directory ||
        origin.isAutoScreenshot || origin.handover || current.payload.status !== 'inventory' ||
        current.payload.phase !== 'final' || !eligible(origin) || origin.hudRevision !== revision ||
        origin.gridRevision !== gridRevision || !Number.isFinite(context.fileCreatedAt) ||
        !(context.fileCreatedAt > (current.refreshedAt ?? origin.fileCreatedAt))) return false;
    // 保留这次手动截图的身份。切局、换图、手动重拍、按 Tab 或滚轮清过格子后都不能接上旧结果。
    if (!['session','startedAt','mode','map','directory','hudRevision','gridRevision','shotRevision']
        .every(key => origin[key] === context[key])) return false;
    return !!(visibleWindow('hud') || (current.payload.display?.backpackGridEnabled && visibleWindow('grid')));
  }

  function refreshInventory({context, payload, valuation}) {
    if (payload?.status !== 'inventory' || payload.phase !== 'final' || !canRefreshInventory(context)) return false;
    const grid = visibleWindow('grid'), hud = visibleWindow('hud');
    const before = current.payload.gridLayout?.bounds, after = payload.gridLayout?.bounds;
    const display = current.payload.display;
    // 透明层绑在原来的显示器上。几何信息丢失或换屏时只能清掉旧标，不能从自动帧新建窗口。
    const sameScreen = before && after && ['x','y','width','height'].every(key => before[key] === after[key]);
    clearTimeout(mascotTimer);
    mascotUntil = 0;
    provisional = null;
    current = { context: current.context, refreshedAt: context.fileCreatedAt, valuation, payload: { ...payload, display } };
    if (grid && !display?.backpackGridEnabled) destroy('grid');
    else if (grid && !sameScreen) clearGrid();
    else if (grid) send(grid, 'grid');
    if (hud) send(hud, 'hud');
    return true;
  }

  function canShowAutoHealth(context, alerts, display) {
    return !current && context.isAutoScreenshot && context.healthOnly && context.hasPosition && context.isInRaid &&
      !context.popup && context.gridRevision === gridRevision && context.fileCreatedAt >= gridClearedAt &&
      (!alerts || cooldown.available(alerts, display).length > 0);
  }

  function show(result) {
    if (result.context?.isAutoScreenshot && (result.payload?.status !== 'health' ||
        !result.payload.alerts?.length || result.payload.healthTargets || !canShowAutoHealth(result.context))) return;
    // 按 Tab 前已拍、之后才触发文件监听的截图拿到的是新 revision，仍要按拍摄时间排除。
    if (result.context?.fileCreatedAt <= closedAt || !eligible(result.context)) return;
    const { payload } = result;
    if (payload.status === 'health' && (!payload.display?.mascotHealth ||
        !cooldown.available(payload.healthTargets || payload.alerts || [], payload.display).length)) return;
    if (current && current.context !== result.context) {
      destroy('grid');
      provisional = null;
    }
    if (!result.payload.healthTargets) cycle.reset();
    if (result.payload.phase === 'provisional') provisional = result;
    clearTimeout(mascotTimer);
    mascotUntil = 0;
    const warning = loadReminder(payload);
    if (warning && cooldown.available([warning], payload.display).length) {
      result = { ...result, loadAlert: warning };
    }
    if ((result.loadAlert || result.payload.display?.mascotTreasure) && result.payload.status !== 'health' && result.payload.phase !== 'provisional') {
      mascotUntil = Date.now() + 5500;
      mascotTimer = setTimeout(() => {
        if (current?.context !== result.context) return;
        mascotUntil = 0;
        refresh(current.payload.display);
      }, 5500);
      mascotTimer.unref?.();
    }
    current = result;
    refresh(result.payload.display);
  }

  function refresh(display = {}, pricing) {
    // 改价时这一张截图可能仍在识别。最终结果到达后也要按最新策略估算。
    if (pricing) latestPricing = pricing;
    if (!current) return;
    const input = current.valuation;
    if (!input || !latestPricing) return paint(display);
    const prior = input.pricing;
    const strategy = latestPricing.strategy ?? 'stable';
    const { preferManual, manual, estimatePrices, playerStatusByMode } = latestPricing;
    // 修改等级时背包可能仍在识别。最终估值也只读该截图所属模式的最新等级。
    const status = playerStatusByMode && Object.hasOwn(playerStatusByMode, input.mode)
      ? playerStatusByMode[input.mode] : prior?.status;
    const traders = Object.hasOwn(latestPricing, 'traders') ? latestPricing.traders : prior?.traders;
    const traderChanged = status !== prior?.status || traders !== prior?.traders;
    if (!pricing && !traderChanged && strategy === (prior?.strategy ?? 'stable') &&
        !!preferManual === !!prior?.preferManual && manual === prior?.manual) {
      return paint(display);
    }
    // 稳定估值也使用商人等级，不能沿用升级前的结果。个人资料只留在主进程。
    const next = { strategy, preferManual, manual, status, traders };
    if (strategy === 'stable' && !traderChanged) next.stable = prior?.stable;
    current = { ...current, valuation: { ...input, pricing: next } };
    paint(display, true);
    if (strategy === 'stable' && !next.stable && estimatePrices) {
      const ids = input.occurrences.map(row => row.item?.id).filter(Boolean);
      return fillStable(next, estimatePrices, input.mode, ids);
    }
  }

  async function fillStable(pricing, estimatePrices, mode, ids) {
    let stable;
    try { stable = await estimatePrices(mode, ids); }
    catch { return; } // 沿用首帧的同模式报价。
    // 保护开关的变化应继续生效，换截图、换策略或关闭后的旧答复不能再上屏。
    if (current?.valuation?.pricing !== pricing || !stable || !eligible(current.context)) return;
    pricing.stable = stable;
    paint(current.payload.display, true);
  }

  function paint(display = {}, reprice = false) {
    if (current.payload.status === 'handover') {
      destroy('grid');
      return update('hud', true, createWindow, pageUrl);
    }
    const { valuation } = current;
    if (valuation && (reprice || Object.keys(display).some(key =>
      /^(?:backpackProtect|protectFir|protectNonFir|backpackWarnLow|backpackValueThreshold|backpackIgnoreInsured)/.test(key)
      && display[key] !== valuation.policy?.[key]))) {
      const { valueBackpackRows } = require('./backpack-value');
      const next = valueBackpackRows({ ...valuation, policy: display, threshold: display.backpackValueThreshold,
        getNeeds: id => valuation.needsById.get(id) });
      next.rows = next.rows.map((row, i) => ({ ...row, purchaseQuotes: current.payload.rows[i].purchaseQuotes,
        conversionHint: current.payload.rows[i].conversionHint }));
      current = { ...current, valuation: { ...valuation, policy: display }, payload: { ...current.payload, ...next } };
    }
    current = { ...current, payload: { ...current.payload, ...(current.payload.display ? { display } : {}) } };
    // 滚动前已拍摄的图可能在文件监听节流或 OCR 队列里，不能恢复旧格子。
    const { gridRevision: capturedRevision = 0, fileCreatedAt = Infinity } = current.context;
    const gridValid = capturedRevision === gridRevision && fileCreatedAt >= gridClearedAt;
    const health = current.payload.status === 'health';
    const active = gridValid && Date.now() < mascotUntil;
    const {session,startedAt} = current.context;
    const raid = session && startedAt ? JSON.stringify([session,startedAt]) : null;
    if (raid && raid !== treasureRaid) { treasureRaid = raid; markedItems.length = 0; }
    // OCR 边框有数像素抖动。只在图层送达后记住，当前截图自身的重新计价仍保留提示。
    const matches = (m,p) => m.id === p.id && Math.abs(m.x-p.x)<.007 && Math.abs(m.y-p.y)<.007;
    const seen = pos => !!raid && markedItems.some(m => matches(m,pos) && !current.shownMarks?.includes(m));
    const selected = [];
    const treasure = active ? treasureMarks(forDisplay(current.payload), display,seen,selected) : [];
    current.newMarks = raid ? selected.filter(p=>!markedItems.some(m=>matches(m,p))) : null;
    if (treasure.length || current.payload.treasure) current.payload.treasure = treasure;
    if (current.loadAlert) {
      const show = active && display.mascotHealth && display.mascotHealthStatuses?.['page-burden'] !== false;
      current.payload.loadAlert = show ? current.loadAlert : null;
      current.payload.loadAnchor = show ? loadAnchor(current.payload.imageSize.height) : null;
    }
    const showGrid = health ? display.mascotHealth : display.backpackGridEnabled === true || treasure.length > 0 || !!current.payload.loadAlert;
    update('grid', gridValid && showGrid, createGridWindow, gridUrl);
    update('hud', !health && display.backpackHudEnabled !== false, createWindow, pageUrl);
  }

  function sentByHud(event) {
    const win = windows.get('hud')?.win;
    return win && event.sender === win.webContents && event.senderFrame === event.sender.mainFrame
      && event.senderFrame?.url === pageUrl;
  }
  function manualPriceTarget(event, itemId) {
    if (!sentByHud(event) || !itemId || !current?.payload.rows?.some(row => row.itemId === itemId)) return null;
    return { mode: current.context.mode, itemId };
  }
  function dismissFrom(event) {
    if (sentByHud(event)) close();
  }

  function closeIfIneligible() {
    if (current && !eligible(current.context)) close();
  }

  return { show, close, clearGrid, containsHudPoint, dismissFrom, sentByHud, manualPriceTarget, closeIfIneligible, refresh,
    canShowAutoHealth, canRefreshInventory, refreshInventory, revision: () => revision,
    gridRevision: () => gridRevision, isHudWindow: win => !!win && win === windows.get('hud')?.win };
}

module.exports = { visibleInventory,
  BACKPACK_HUD_MIN_WIDTH, BACKPACK_HUD_MIN_HEIGHT, backpackHudBounds, savedBackpackHudBounds,
  backpackGridLayout, backpackDismissKey, createBackpackHud,
};
