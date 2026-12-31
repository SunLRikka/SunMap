'use strict';

const { readDigits } = require('./health-digits');

// 左下角和水分、能量共用一排。只取数字的中性亮字和黄/红字，暗色占位零不参与分字。
function inkBox(frame, left, top, right, bottom, threshold = 110, limit = false) {
  const { width, pixels, scale } = frame;
  const x0 = Math.round(left * scale), x1 = Math.round(right * scale);
  const y0 = Math.round(top * scale), y1 = Math.round(bottom * scale);
  let l = x1, r = x0, t = y1, btm = y0, warm = 0, count = 0;
  const rows = [];
  for (let y = y0; y < y1; y++) {
    const row = new Uint8Array(x1 - x0);
    rows.push(row);
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      const b = pixels[i], g = pixels[i + 1], r0 = pixels[i + 2];
      const color = !limit && r0 >= threshold && r0 - b >= 44 && r0 - g >= 16;
      const min = Math.min(r0,g,b);
      if (!color && (min < threshold || Math.max(r0,g,b) - min > 48)) continue;
      if (color) warm++;
      count++;
      row[x - x0] = (color ? r0 : min) - 38;
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      btm = y;
    }
  }
  if (!count) return null;
  return { x:l/scale, end:(r+1)/scale, center:(t+btm+1)/2/scale, count, warm,
    rows:rows.slice(t-y0,btm+1-y0).map(row => row.subarray(l-x0,r+1-x0)) };
}

function readLimit(frame) {
  const box = inkBox(frame,126.5,903,164,919,70,true);
  if (!box || Math.abs(box.x-127)>3 || Math.abs(box.center-911)>4) return null;
  const {rows} = box, h = rows.length;
  if (h/frame.scale < 7 || h/frame.scale > 14) return null;
  const full = readDigits(rows,'max');
  if (full) return full.max;
  // 血量模块为水和能量设置了 80 的下限。承重可以更低，先确认斜线再单独读右边的数。
  const slash = Math.round(.74*h);
  const matches = rows.filter((row,y) => {
    const x = Math.round((1-y/(h-1))*(slash-1));
    return row[x] || row[x-1] || row[x+1];
  });
  if (matches.length < .75*h) return null;
  const value = readDigits(rows.map(row => row.subarray(slash)),'supply')?.current;
  return value >= 10 && value <= 200 ? value : null;
}

function digits(rows, start, end) {
  const left = start;
  while (start < end && !rows.some(row=>row[start])) start++;
  while (start < end && !rows.some(row=>row[end-1])) end--;
  const part = rows.map(row => row.subarray(start,end));
  // 缩放后同一行各个数字的抗锯齿边缘可能相差一像素。
  while (part.length && !part[0].some(Boolean)) part.shift();
  while (part.length && !part.at(-1).some(Boolean)) part.pop();
  const value = readDigits(part,'supply');
  if (value || left === start) return value;
  // 右边的 4 在整像素缩放时左端可能只余一条很短的横线，保留原字距复核一次。
  return readDigits(rows.map(row => row.subarray(left,end)),'supply');
}

function readKg(rows) {
  const h = rows.length, w = rows[0].length;
  // 小数点在 1080p 时只有约 3 像素，抗锯齿会使它紧贴 4 的横画。
  // 只看上方无笔画、底部有墨迹的列，不依赖字间存在完整的空列。
  const high = rows.slice(0,Math.round(h*.76));
  let dot = -1;
  for (let x = 0; x < w; x++) {
    if (!high.some(row=>row[x]) && rows.some(row=>row[x])) {
      if (dot < 0) dot = x;
      continue;
    }
    const start = dot;
    dot = -1;
    if (start < h*.3 || x-start > h*.25 || x-start < h*.05 || w-x < h*.3 || w-x > h*1.1) continue;
    const whole = digits(rows,0,start);
    const decimal = digits(rows,x,w);
    if (whole && decimal && decimal.current < 10) return (whole.current*10+decimal.current)/10;
  }
  return null;
}

// centerOcrFrame 只裁宽。按原图高度换算 1080p 坐标，避免把承重上限的小字再缩一遍。
function readBackpackWeight(frame) {
  const {width,height,pixels} = frame || {};
  if (!Number.isInteger(width) || !Number.isInteger(height) || height < 720 || width < height ||
      pixels?.length !== width*height*4) return null;
  const image = {width,pixels,scale:height/1080};
  let box, kg;
  // 暗红字缩放后斜线笔画可能断开，首次无法分字时才降低阈值复读。
  for (const threshold of [110,84]) {
    box = inkBox(image,59,888,126.5,924,threshold);
    if (!box || Math.abs(box.end-126)>4 || Math.abs(box.center-906)>4 ||
        Math.abs(box.rows.length/image.scale-22)>5) continue;
    if (box.warm > box.count*.2 && box.warm < box.count*.8) return null;
    kg = readKg(box.rows);
    if (kg != null) break;
  }
  if (kg == null || kg > 200) return null;
  const maxKg = readLimit(image);
  // 上限模糊时至少要能看到左侧同色的砝码，避免把其他页面上的价格当成负重。
  const overweight = box.warm > box.count/2;
  if (maxKg == null) {
    const icon = inkBox(image,34,890,59,922);
    if (!icon || icon.count < 80*image.scale**2 || (icon.warm>icon.count/2) !== overweight) return null;
  }
  return { kg, maxKg, overweight };
}

module.exports = { readBackpackWeight };
