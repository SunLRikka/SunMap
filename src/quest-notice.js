'use strict';

// 游戏把任务提示从右下角向上堆叠。2560×1440 实图中金色对钩在距右边 644px 处，
// 普通截图保存、搜索经验和拾取经验都是绿色三角。只扫图标窄条，避免每张定位图都跑 OCR。
function questNoticeBoxes(pixels, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || height < 540 ||
      width < height || !pixels || pixels.length !== width * height * 4) return [];
  const scale = height / 1440;
  const left = width - Math.round(657 * scale), right = width - Math.round(630 * scale);
  const bands = [];
  let band;
  for (let y = height - Math.round(365 * scale); y < height; y++) {
    let count = 0;
    for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4;
      const b = pixels[i], g = pixels[i + 1], r = pixels[i + 2];
      if (r > 125 && g > 100 && r - g > 6 && r - g < 37 && g > b * 1.8) count++;
    }
    if (count < Math.max(1, Math.round(2 * scale))) continue;
    if (!band || y - band.last > Math.ceil(3 * scale)) {
      band = { start: y, last: y, count: 0 };
      bands.push(band);
    }
    band.last = y;
    band.count += count;
  }
  const boxes = [];
  for (const { start, last, count } of bands) {
    const span = (last - start + 1) / scale;
    if (span < 10 || span > 23 || count < 55 * scale * scale || count > 250 * scale * scale) continue;
    const w = Math.round(626 * scale), h = Math.round(34 * scale);
    const y = Math.round((start + last) / 2 - 16 * scale);
    if (y + h <= height) boxes.push({ x: width - w, y, w, h });
  }
  return boxes;
}

function parseQuestNotice(text) {
  const line = String(text ?? '').normalize('NFKC').replace(/\s+/g, '');
  const objective = /^次要任务已完成:(.+)$/.exec(line);
  const title = objective?.[1] || /^任务(.+)已达成要求$/.exec(line)?.[1];
  if (!title || title.length > 64 || !/[\p{L}\d]/u.test(title) || /已达成要求|任务已完成|任务失败/.test(title)) return null;
  return { kind: objective ? 'objective' : 'requirements', title };
}

async function recognizeQuestNotice({ pixels, width, height, read }) {
  const boxes = questNoticeBoxes(pixels, width, height);
  // 一帧出现两条提示时不能确定哪条属于当前点位。通知只包含任务名，不能推断子目标或物品。
  if (boxes.length !== 1) return null;
  return parseQuestNotice(await read(boxes[0]));
}

module.exports = { questNoticeBoxes, parseQuestNotice, recognizeQuestNotice };
