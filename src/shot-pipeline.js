'use strict';

// SunMapWindowState 的 mouse 回报的是锁定态（GetCursorInfo 未显示指针）。
async function windowSnapshot(read) {
  const [foreground, locked] = await Promise.all(['foreground', 'mouse'].map(read));
  return { foreground, isCursorShowing: locked == null ? null : !locked };
}

async function dispatchShot(context, consumers, remove) {
  const { isInRaid, isCursorShowing, isAutoScreenshot, foreground, popup } = context;
  const targets = [];
  if (popup && !isAutoScreenshot) targets.push('popup');
  else if (isAutoScreenshot && !popup && isInRaid && context.hasPosition && foreground === true
      && isCursorShowing === true && consumers.refreshBackpack) targets.push('refreshBackpack');
  else if (!isInRaid && !isAutoScreenshot && foreground !== false) {
    if (consumers.handover) targets.push('handover');
    if (foreground === true && consumers.operations) targets.push('operations');
  } else if (isInRaid && foreground === true && !isAutoScreenshot) {
    if (isCursorShowing === true) targets.push('backpack');
    if (isCursorShowing === false) targets.push('hud', 'health');
  }
  if (isInRaid && !popup && context.hasPosition && foreground === true && isCursorShowing === false) {
    if (isAutoScreenshot && consumers.autoHealth) targets.push('autoHealth');
    if (consumers.notice) targets.push('notice');
  }
  const results = await Promise.allSettled(targets.map(key => Promise.resolve().then(() => consumers[key](context))));
  // 弹窗复制失败、局外普通截图和无坐标的未知文件都保留。
  if (popup ? results[0]?.value === true : isInRaid && context.hasPosition) await remove();
  return results;
}

function healthAnchor(mode, radar, bounds, client, scale) {
  const left = client.x / scale + 20, top = client.y / scale + 24;
  const right = left + client.width / scale - 40;
  const bottom = top + client.height / scale - 48;
  if (mode === 'bottom') return { left, bottom };
  if (mode === 'radar' && radar) {
    const x = radar.x - bounds.x, y = radar.y - bounds.y;
    if (y < bottom && y + radar.height > top && x < right && x + radar.width > left) {
      const side = x - 252 >= left ? x - 252 : x + radar.width + 12;
      if (side + 240 <= right) return { left: side, top: Math.max(top, Math.min(y, bottom - 380)), alignRight: side < x };
      if (y + radar.height + 392 <= bottom) return { left, top: y + radar.height + 12 };
      if (y - 392 >= top) return { left, bottom: y - 12 };
    }
  }
  return { left, top };
}

module.exports = { dispatchShot, windowSnapshot, healthAnchor };
