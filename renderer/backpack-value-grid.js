'use strict';

(() => {
  const marks = document.getElementById('marks');
  let revision = 0;
  let provisionalShown = false;
  function render(payload) {
    provisionalShown = payload?.phase === 'provisional';
    const fragment = document.createDocumentFragment();
    const { width, height } = payload?.imageSize || {};
    const offset = payload?.gridLayout?.offset || { x: 0, y: 0 };
    const dpr = window.devicePixelRatio || 1;
    const px = physical => `${physical / dpr}px`;
    if (payload?.status === 'inventory' && payload.display?.backpackGridEnabled !== false && width > 0 && height > 0) {
      const settings = payload.display || {};
      for (const row of payload.rows || []) {
        const { bounds, advice, itemId, conversionHint, insured } = row;
        if (!itemId || !bounds || advice !== 'low' || row.needsReview || (insured && settings.backpackIgnoreInsured)) continue;
        if (settings.profitableConversionHints !== false && conversionHint?.extraPerSlot > 0) continue;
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
        const mark = document.createElement('span');
        mark.className = 'drop-mark';
        mark.dataset.icon = settings.backpackDropIcon || 'drop';
        mark.dataset.position = settings.backpackDropPosition || 'bottom-left';
        mark.style.width = px(cell * (settings.backpackDropSize || 40) / 100);
        slot.append(mark);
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
      const image = document.createElement('img');
      image.src = `./mascots/${art}.png`;
      image.alt = '';
      badge.append(image);
      fragment.append(badge);
    }
    if (payload?.status === 'health' && payload.display?.mascotHealth && height > 0) {
      const stack = document.createElement('div');
      stack.className = 'health-toasts';
      const client = payload.gridLayout?.client;
      if (client) {
        const anchor = payload.gridLayout.healthAnchor || { left: 20, top: 24 };
        stack.style.left = anchor.left + 'px';
        stack.style.right = 'auto';
        stack.style.bottom = anchor.bottom == null ? 'auto' : (window.innerHeight - anchor.bottom) + 'px';
        if (anchor.top != null) stack.style.top = anchor.top + 'px';
        stack.style.maxWidth = px(client.width - 40 * dpr);
        stack.style.maxHeight = px(client.height - 48 * dpr);
      }
      for (const { art, label } of payload.alerts || []) {
        if (!/^[a-z-]+$/.test(art)) continue;
        const card = document.createElement('div');
        card.className = 'health-toast';
        const image = document.createElement('img');
        image.src = `./mascots/${art}.png`;
        image.alt = '';
        const caption = document.createElement('span');
        caption.textContent = label;
        card.append(image, caption);
        stack.append(card);
      }
      fragment.append(stack);
    } else if (payload?.display?.mascotTreasure) {
      for (const m of payload.treasure || []) sticker(m.art, m.left, m.top, m.size, m.below);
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
