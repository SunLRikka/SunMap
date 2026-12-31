'use strict';
window.api.onRouteHudText(({title, detail}) => {
  for (const [selector, value, size] of [['strong', title, 4.13], ['span', detail, 3.48]]) {
    const el = document.querySelector(selector);
    el.textContent = value;
    el.style.fontSize = '';
    if (el.scrollWidth > el.clientWidth) {
      el.style.fontSize = Math.max(2.95, size * el.clientWidth / el.scrollWidth - 0.03) + 'vw';
    }
  }
});
