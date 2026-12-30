// 用未避让时的位置判断。若读取已下移的 top，面板会在避让和复位之间反复跳动。
export function needsCarryClearance(card, top, obstacles) {
  return obstacles.some(box => box.width > 0 && box.height > 0 &&
    card.left < box.right && card.right > box.left && top < box.bottom && top + card.height > box.top);
}

export function bindCarryClearance(root, card, carry, route) {
  function sync() {
    if (carry.dataset.placement !== 'top' || carry.classList.contains('hidden') || card.classList.contains('hidden')) {
      card.removeAttribute('data-clear-carry');
      return;
    }
    const top = root.getBoundingClientRect().top + parseFloat(getComputedStyle(card).top);
    const obstacles = [carry.getBoundingClientRect()];
    if (!route.hidden) obstacles.push(route.getBoundingClientRect());
    card.toggleAttribute('data-clear-carry', !needsCarryClearance(card.getBoundingClientRect(), top, obstacles));
  }
  // 改 grid-area 会改变正在观察的卡片高度。等当前布局通知结束再写，合并同一轮的多次变更。
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; sync(); }, 0);
  }
  const resize = new ResizeObserver(schedule);
  const changes = new MutationObserver(schedule);
  for (const el of [root, card, carry, route, document.querySelector('#quest-panel'), document.querySelector('#legend-panel')]) {
    resize.observe(el);
    changes.observe(el, { attributes:true, attributeFilter:['class','hidden','data-placement'] });
  }
}
