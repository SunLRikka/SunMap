'use strict';

const api = window.api;
const guidePanel = document.getElementById('mini-guide');
const guideImage = document.getElementById('mini-guide-image');
const guideControls = document.getElementById('mini-guide-controls');
const guideEmpty = document.getElementById('mini-guide-empty');
let activeGuide;
guideControls.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (button && !button.disabled && activeGuide) api.miniGuideCommand(button.dataset.command, activeGuide.spawnKey, activeGuide.epoch);
});
api.onMiniGuideCard(({ guide, config, size }) => {
  activeGuide = guide;
  guidePanel.hidden = false;
  guidePanel.dataset.position = config.miniGuidePosition;
  guidePanel.style.setProperty('--radar-unit', size / 100 + 'px');
  if (guideImage.getAttribute('src') !== guide.src) {
    guideImage.hidden = guideEmpty.hidden = true;
    if (!guide.src) {
      guideImage.removeAttribute('src');
    } else {
      guideImage.onload = guideImage.onerror = () => {
        if (guideImage.getAttribute('src') !== guide.src || !guideImage.complete) return;
        guideImage.hidden = !guideImage.naturalWidth;
        guideEmpty.hidden = !guideImage.hidden;
      };
      guideImage.src = guide.src;
    }
  }
  if (!guide.src) { guideImage.hidden = true; guideEmpty.hidden = false; }
  const label = document.getElementById('mini-guide-label');
  label.title = label.textContent = guide.label;
  document.getElementById('mini-guide-info').textContent = guide.meters + 'm ' + guide.index + '/' + guide.count;
  for (const button of guideControls.children) {
    button.hidden = config[button.dataset.setting] === false;
    button.disabled = button.dataset.command === 'guide-point' ? !guide.multiple :
      button.dataset.command !== 'guide-inspect' && guide.count < 2;
  }
  guideControls.hidden = !guideControls.querySelector('button:not([hidden])');
});

// 攻略图遮住圆盘时仍能按住图片拖动雷达。按钮只翻页、标记，不能触发拖动。
let dragging = false;
guidePanel.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest('button')) return;
  guidePanel.setPointerCapture(e.pointerId);
  dragging = true;
  api.miniDragStart();
});
for (const event of ['pointerup', 'pointercancel', 'blur', 'lostpointercapture']) {
  window.addEventListener(event, () => {
    if (dragging) api.miniDragEnd();
    dragging = false;
  });
}
