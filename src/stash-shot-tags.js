'use strict';

const { isStashContainer } = require('./stash-shot-needs');

// 标签中的 +、空格和大小写都可能用来区分两个箱子，不能套用物品搜索的折叠规则。
function tagText(value) {
  if (typeof value !== 'string' || value.length > 64 || /[\p{C}\uFFFD]/u.test(value)) return '';
  const text = value.trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : '';
}

// 仅在标签锚点有亮字时追加一次定位 OCR，避免每个物品都重读一遍。
function hasInk({ width, pixels }, x, y, scale) {
  let hits = 0;
  for (let yy = y; yy < y + 17 * scale; yy++) for (let xx = x; xx < x + 20 * scale; xx++) {
    const i = (yy * width + xx) * 4;
    if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 135) hits++;
  }
  return hits >= Math.max(3, 10 * scale * scale);
}

// 仓库格内左标签、右物品名。容器弹窗相反，且需要让开左边放大镜和右侧按钮。
// 只认左右均有独立定位的高置信文本，拒绝截断、粘连及第三行干扰。
async function readContainerTag(image, rect, cell, itemsFor, ocrBox) {
  const modal = rect.kind === 'container';
  const scale = cell / 84, px = n => Math.round(n * scale);
  const x = rect.x + (modal ? px(31) : 0), y = rect.y - (modal ? px(33) : 0);
  const w = rect.w - (modal ? px(91) : 0), h = px(modal ? 31 : 24);
  if (w < px(72) || y < 0 || !hasInk(image, modal ? x + w - px(42) : x + px(3), y + px(modal ? 4 : 1), scale)) return;
  const lines = await ocrBox({ x, y, w, h }, true);
  if (!Array.isArray(lines) || lines.length !== 2) return;
  const parts = [];
  for (const line of lines) {
    if (!Number.isFinite(line?.confidence) || line.confidence < .95 || !Array.isArray(line.box) || line.box.length !== 4) return;
    if (!line.box.every(p => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]) && p[1] >= y && p[1] <= y + h) ||
        !tagText(line.text)) return;
    const xs = line.box.map(p => p[0]);
    parts.push({ text: line.text.trim(), left: Math.min(...xs) - x, right: Math.max(...xs) - x });
  }
  const [a, b] = parts.sort((a, b) => a.left - b.left);
  if (a.left < 0 || a.left > px(18) || b.right > w || b.right < w - px(modal ? 28 : 10) ||
      b.left - a.right < px(4) || a.right <= a.left || b.right <= b.left) return;
  const [name, tag] = modal ? [a.text, b.text] : [b.text, a.text];
  const items = itemsFor(name);
  if (items.length !== 1 || !isStashContainer(items[0])) return;
  const item = items[0];
  if (!modal && !((item.w === rect.cols && item.h === rect.rows) || (item.h === rect.cols && item.w === rect.rows))) return;
  return { tag, containerId: item.id, name };
}

module.exports = { readContainerTag, tagText };
