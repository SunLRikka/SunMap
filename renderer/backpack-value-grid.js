'use strict';

(() => {
  const marks = document.getElementById('marks');
  let revision = 0;
  let provisionalShown = false;
  function placeHealth(stack, count, { client, healthAnchor: anchor = { left: 20, top: 24 } }, dpr) {
    // 健康页最多 9 项，左上角最多 5 组伤情和 8 个效果。原先一列超高的项会被裁掉。
    const edge = anchor.alignRight ? anchor.left + 240 : anchor.left;
    const width = anchor.alignRight ? edge - client.x / dpr - 20 : (client.x + client.width) / dpr - 20 - edge;
    const height = anchor.bottom != null ? anchor.bottom - client.y / dpr - 24
      : (client.y + client.height) / dpr - 24 - anchor.top;
    let columns = 1, scale = 0;
    for (let n = 1; n <= count && scale < 1; n++) {
      // 卡片 240 × 56，间距 8。优先原尺寸，空间不足时先换列再缩小。
      const fit = Math.min(1, width / (248 * n - 8), height / (64 * Math.ceil(count / n) - 8));
      if (fit > scale) { columns = n; scale = fit; }
    }
    const span = columns * 248 - 8;
    if (columns > 1) {
      stack.style.display = 'grid';
      stack.style.gridTemplateColumns = `repeat(${columns}, 240px)`;
      stack.style.width = span + 'px';
    }
    stack.style.left = (anchor.alignRight ? edge - span * scale : edge) + 'px';
    stack.style.right = 'auto';
    stack.style.bottom = anchor.bottom == null ? 'auto' : (window.innerHeight - anchor.bottom) + 'px';
    if (anchor.top != null) stack.style.top = anchor.top + 'px';
    if (scale < 1) {
      stack.style.scale = String(scale);
      stack.style.transformOrigin = anchor.bottom == null ? 'top left' : 'bottom left';
    }
  }
  // 健康页的血条、人体轮廓和左上角状态栏都按 1080p 等比缩放。先在这个坐标系留白，
  // 最后再叠加超宽屏裁边、窗口偏移和系统 DPI，避免把图标或血量压在提示下面。
  function followHealth(alerts, { imageSize: { width, height }, status, loadAnchor }) {
    const unit = height / 1080;
    if (!(width >= height) || !unit) return null;
    const position = (left, top, w = 180) => ({
      left: Math.max(8, Math.min(width / unit - w - 8, left)) * unit,
      top: Math.max(8, Math.min(1016, top)) * unit, w, unit,
    });
    if (status === 'inventory') {
      const { x, y, w, h } = loadAnchor || {};
      if (![x,y,w,h].every(Number.isFinite) || w <= 0 || h <= 0 || x < 0 || y < 0 || x+w > width || y+h > height) return null;
      const below = (y + h) / unit + 12;
      return [position((x + w / 2) / unit - 120, below <= 1016 ? below : y / unit - 68, 240)];
    }
    if (alerts.some(a => !Number.isFinite(a.y) || (a.id && !Number.isFinite(a.x)))) return null;
    const seats = [];
    return alerts.map(({ id, x, y }) => {
      const cx = x / unit, cy = y / unit;
      if (!id) {
        // 左上角图标列最右约 174px。按真实槽位排，不把被筛掉的图标算作空白。
        const preferred = Math.max(8, cy - 28);
        let col = 0;
        while (seats[col] > preferred + 144) col++;
        const top = Math.max(preferred, seats[col] || 8);
        seats[col] = top + 64;
        return position(188 + col * 188, top);
      }
      // 角色面朝玩家。画面左边不够平放卡片，右臂移到上方，右腿移到下方。
      switch (id) {
        case 'rightArm': return position(cx - 156, cy - 120);
        case 'rightLeg': return position(cx - 200, cy + 62);
        case 'chest': return position(cx + 154, cy - 28);
        case 'stomach': return position(cx + 154, cy + 52);
        case 'water': return position(cx - 204, cy - 116);
        case 'energy': return position(cx + 16, cy - 116);
        case 'supplies': return position(cx - 90, cy + 52);
        default: return position(cx + 90, cy - 28);
      }
    });
  }
  function render(payload) {
    provisionalShown = payload?.phase === 'provisional';
    const fragment = document.createDocumentFragment();
    const { width, height } = payload?.imageSize || {};
    const offset = payload?.gridLayout?.offset || { x: 0, y: 0 };
    const dpr = window.devicePixelRatio || 1;
    const px = physical => `${physical / dpr}px`;
    if (payload?.status === 'inventory' && (payload.display?.backpackGridEnabled !== false || payload.display?.backpackShowPeerNeeds) && width > 0 && height > 0) {
      const settings = payload.display || {};
      for (const row of payload.rows || []) {
        const { bounds, advice, itemId, insured } = row;
        // 制作和交换收益仅供参考，不能让列表里的低单格价物品（如双氧水）漏掉格内标记。
        const lowNeed = advice === 'keep' && row.lowNeed === true;
        const peer = settings.backpackShowPeerNeeds && row.peerNeeds === true;
        const drop = settings.backpackGridEnabled !== false && (advice === 'low' || lowNeed) && !(insured && settings.backpackIgnoreInsured);
        if (!itemId || !bounds || (!drop && !peer) || row.needsReview) continue;
        const { x, y, w, h } = bounds;
        if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0
            || x + w > width || y + h > height) continue;
        const slot = document.createElement('span');
        slot.className = 'mark';
        slot.style.left = px(offset.x + x);
        slot.style.top = px(offset.y + y);
        slot.style.width = px(w);
        slot.style.height = px(h);
        // 多格物品按单格缩放，只给整件物品放一个标记。
        const cell = Math.min(w / (row.width || 1), h / (row.height || 1));
        if (drop) {
          const mark = document.createElement('span');
          mark.className = 'drop-mark';
          window.AquaDropMark.paint(mark, settings, lowNeed, cell / dpr);
          if (peer && mark.dataset.position === 'top-left') mark.dataset.position = 'bottom-right';
          slot.append(mark);
        }
        if (peer) {
          const badge = document.createElement('span');
          badge.className = 'peer-need';
          badge.style.width = px(cell * 0.34);
          slot.append(badge);
        }
        fragment.append(slot);
      }
    }
    function sticker(art, left, top, size, below) {
      if (!/^[a-z-]+$/.test(art)) return;
      const badge = document.createElement('div');
      badge.className = 'raid-mascot treasure' + (below ? ' below' : '');
      badge.style.left = px(offset.x + left);
      badge.style.top = px(offset.y + top);
      badge.style.width = px(size);
      badge.append(globalThis.SunMapPointer.pointerMascot(art));
      fragment.append(badge);
    }
    if (payload?.status === 'inventory' && payload.display?.mascotTreasure) {
      for (const m of payload.treasure || []) sticker(m.art, m.left, m.top, m.size, m.below);
    }
    const alerts = payload?.status === 'health' ? payload.alerts
      : payload?.status === 'inventory' && payload.loadAlert ? [payload.loadAlert] : null;
    if (alerts?.length && payload.display?.mascotHealth && height > 0) {
      const follow = payload.display.mascotHealthFollow && followHealth(alerts, payload);
      let stack;
      for (const [i, { art, label }] of alerts.entries()) {
        if (!stack || follow) {
          stack = document.createElement('div');
          stack.className = 'health-toasts';
          if (follow) {
            const { left, top, w, unit } = follow[i];
            stack.className += ' follow';
            Object.assign(stack.style, { left:px(offset.x + left), top:px(offset.y + top),
              width:w + 'px', scale:String(unit / dpr) });
          } else if (payload.gridLayout?.client) placeHealth(stack, alerts.length, payload.gridLayout, dpr);
          fragment.append(stack);
        }
        const card = document.createElement('div');
        card.className = 'health-toast';
        // 缺图时保留这条状态的原始文字，不能把其他伤情的图当作替代。
        if (typeof art === 'string' && /^[a-z-]+$/.test(art)) {
          const image = document.createElement('img');
          image.onerror = () => image.remove();
          image.src = `./mascots/${art}.png`;
          image.alt = '';
          card.append(image);
        }
        const caption = document.createElement('span');
        caption.textContent = label;
        card.append(caption);
        stack.append(card);
      }
    }
    marks.replaceChildren(fragment);
  }
  const unsubscribe = window.api?.onBackpackValue?.(payload => {
    const next = ++revision;
    if (provisionalShown && payload?.phase === 'final' && window.requestAnimationFrame) {
      const finish = () => {
        if (next !== revision) return;
        revision++;
        render(payload);
      };
      // A backgrounded overlay can stop receiving animation frames.
      const fallback = window.setTimeout(finish, 150);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        window.clearTimeout(fallback);
        finish();
      }));
    } else render(payload);
  });
  if (typeof unsubscribe === 'function') window.addEventListener('unload', unsubscribe, { once: true });
})();
