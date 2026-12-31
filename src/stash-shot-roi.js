'use strict';

// The stash border is shaded by the UI lighting (especially on the right).
// Restrict the palette to the blue-gray divider, but allow its brightness to vary.
function divider(pixels, i) {
  const b = pixels[i], g = pixels[i + 1], r = pixels[i + 2];
  return r >= 65 && r <= 91 && g - r >= 3 && g - r <= 13 && b - g >= 0 && b - g <= 16;
}

// EFT inventory grid: thin gold modal frame, blue-gray slot dividers. NativeImage
// returns BGRA bytes. Colors are deliberately structural, not OCR header guesses.
function detectStashRegions({ width, height, pixels, roiMode = 'auto' }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 640 || height < 480 || !pixels || pixels.length !== width * height * 4) {
    throw new Error('无效仓库截图像素');
  }
  if (!['auto', 'container', 'stash'].includes(roiMode)) throw new Error('无效仓库识别区域');
  const scale = height / 1440;
  const near = (x, y, r, g, b, tolerance = 3) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = (y * width + x) * 4;
    return Math.abs(pixels[i + 2] - r) <= tolerance && Math.abs(pixels[i + 1] - g) <= tolerance && Math.abs(pixels[i] - b) <= tolerance;
  };
  const gold = (x, y) => near(x, y, 231, 201, 97, 6);
  // 游戏的截图通知是半透明黑底，透出的金边约为原亮度的 22%。
  const shadedGold = (x, y) => near(x, y, 50, 43, 21, 4);
  const blue = (x, y) => near(x, y, 73, 81, 84, 5);
  const frame = (x, y) => near(x, y, 88, 93, 96, 5);
  const runs = (y, predicate, start, end, min) => {
    const out = [];
    let x = start;
    while (x < end) {
      if (!predicate(x, y)) { x++; continue; }
      const left = x++;
      while (x < end && predicate(x, y)) x++;
      if (x - left >= min) out.push({ x: left, w: x - left, y });
    }
    return out;
  };
  const span = (from, to, predicate) => {
    let n = 0, hits = 0;
    for (let i = from; i < to; i += Math.max(1, Math.round(scale * 3))) { n++; if (predicate(i)) hits++; }
    return n ? hits / n : 0;
  };
  const containers = [];
  // 叠开的箱子向右下错位，前景窗口仍有金色顶边。截图提示可能压暗右下角，
  // 最后一层甚至只差一像素看不到金色底边。只在网格内框仍能闭合时接受这两种情况。
  for (let y = Math.round(height * .04); y < height * .75; y++) {
    for (const top of runs(y, gold, 0, width, 155 * scale)) {
      if (top.w > width * .8) continue;
      const bottomStart = Math.round(y + 100 * scale);
      const right = top.x + top.w - 1;
      for (let bottom = bottomStart; bottom <= height; bottom++) {
        const clipped = bottom === height;
        const last = clipped ? bottom - 1 : bottom;
        if (!gold(top.x, last)) continue;
        const dimmed = !gold(right, last);
        if (dimmed && (clipped || !shadedGold(right, last))) continue;
        if (!clipped && span(top.x, top.x + top.w, x => gold(x, bottom)) < .96) continue;
        if (span(y, bottom, yy => gold(top.x, yy)) < .88 || span(y, bottom, yy => gold(right, yy)) < .88) continue;
        const gridY = y + Math.round(35 * scale);
        const gridBottom = bottom - Math.round(6 * scale);
        let line = null;
        // 奇偶像素取整让灰框相对标题上下相差一像素。空格、愿望高亮会打断物品自己的蓝线。
        for (const yy of [gridY - 1, gridY]) {
          const border = runs(yy, frame, top.x, top.x + top.w, top.w * .9)[0];
          if (!border || !frame(border.x, yy + 1) || !frame(border.x + border.w - 1, yy + 1)) continue;
          line = { x: border.x + 1, y: yy + 1, w: border.w - 2 };
          break;
        }
        if (clipped || dimmed) {
          if (!line || span(line.x, line.x + line.w, x => frame(x, gridBottom - 1)) < .96) continue;
        } else if (!line) {
          for (let yy = gridY - Math.ceil(3 * scale); yy <= gridY + Math.ceil(3 * scale); yy++) {
            const candidate = runs(yy, blue, top.x, top.x + top.w, top.w * .85)[0];
            if (candidate && (!line || candidate.w > line.w)) line = candidate;
          }
        }
        if (!line) continue;
        const cols = Math.round(line.w / (84.16 * scale));
        const cell = line.w / cols;
        const rows = Math.round((gridBottom - line.y) / cell);
        if (cols < 2 || rows < 1 || Math.abs(cell - 84.16 * scale) > 3 * scale || Math.abs(gridBottom - line.y - rows * cell) > 5 * scale) continue;
        containers.push({ kind: 'container', x: line.x, y: line.y, w: line.w, h: Math.round(rows * cell), cols, rows, cell });
        break;
      }
    }
  }
  // A container obscures inventory behind it. In auto mode prefer its grid;
  // explicitly requesting stash on an obscured frame fails closed.
  if (containers.length && roiMode !== 'stash') return containers;
  if (roiMode === 'container') return [];
  const left = Math.round(width - 875 * scale), right = Math.min(width, Math.round(width - 9 * scale));
  if (left < width * .42 || containers.some(r => r.x + r.w > left)) return [];
  let floor = null;
  for (let y = Math.round(height * .85); y <= height * .91; y++) {
    for (const row of runs(y, frame, left, right, 830 * scale)) {
      if (row.w >= 835 * scale && row.w <= 865 * scale) floor = row;
    }
  }
  if (!floor) return [];
  const cell = 84 * scale;
  const x = floor.x, viewTop = Math.round(105 * scale), viewBottom = floor.y;
  const w = Math.round(cell * 10);
  if (viewBottom - viewTop < 8 * cell || span(viewTop, viewBottom, yy => blue(x, yy) || frame(x, yy)) < .3) return [];
  // Scrolling can stop between rows. Recover the lattice phase from repeated
  // horizontal blue-gray dividers instead of anchoring it to the viewport top.
  const scores = [];
  for (let yy = viewTop; yy < viewBottom - 2; yy++) {
    let hits = 0;
    for (let xx = x + 6; xx < x + w - 6; xx += 8) {
      if (divider(pixels, (yy * width + xx) * 4)) hits++;
    }
    scores.push(hits);
  }
  let phase = 0, best = -1;
  for (let offset = 0; offset < Math.round(cell); offset++) {
    let score = 0;
    for (let at = offset; at < scores.length; at += cell) {
      if (at >= 4 * scale && at < scores.length - 4 * scale) score += scores[Math.round(at)] || 0;
    }
    if (score > best) { best = score; phase = offset; }
  }
  // The two-pixel horizontal line starts at the first of two equal peaks.
  if (phase >= cell - 2 || phase <= 1) phase = 0;
  else if (scores[phase - 1] >= scores[phase] * .9) phase--;
  const y = viewTop + phase;
  const h = viewBottom - y;
  return [{ kind: 'stash', x, y, w, h, cols: 10, rows: Math.floor((h + 2 * scale) / cell), cell, viewTop, viewBottom }];
}

// Locate each fully enclosed item in the grid by testing the divider on the
// shared edges. The game draws this divider between adjacent occupied slots;
// it is absent inside a multi-slot item. Empty/unproven cells stay unmatched.
function detectStashSlots(image, region, { taggedContainers = false } = {}) {
  const { width, height, pixels } = image;
  const { x, y, cell, cols, strictEdges } = region;
  // 滚动停在格线前几像素时，完整箱名和标签仍在。只给仓库标签识别器提供候选，
  // 不放宽普通物品、背包估价或容器内物品的底边要求。
  const lastRow = Math.ceil((region.viewBottom - y) / cell);
  const missing = Math.round(y + lastRow * cell) - region.viewBottom;
  const nearBottom = taggedContainers && region.kind === 'stash' && !strictEdges && missing > 0 && missing <= cell * .08;
  const rows = nearBottom ? lastRow : region.rows;
  const color = (xx, yy) => {
    const pos = (yy * width + xx) * 4;
    if (xx < 0 || yy < 0 || xx >= width || yy >= height) return false;
    return divider(pixels, pos);
  };
  const edge = (c, r, vertical) => {
    const fixed = Math.round((vertical ? x : y) + (vertical ? c : r) * cell);
    const start = (vertical ? y : x) + (vertical ? r : c) * cell;
    const margin = Math.max(3, Math.round(cell * .07));
    const error = Math.max(2, Math.round(cell * .035));
    let total = 0, hits = 0;
    // A divider should form a straight line. Scattered item-art pixels can
    // satisfy the legacy any-offset rule even across the middle of a bottle.
    // 防撕布的蓝灰斜纹符合分隔线色域，胸挂里横跨两格的布料不能被纹理拦腰截断。
    const rig = region.kind === 'rig' || region.container === 'rig';
    const requireStraight = rig || region.kind === 'stash' || (vertical && region.kind === 'container');
    const straightSamples = requireStraight ? Array(2 * error + 1).fill(0) : null;
    for (let p = Math.round(start + margin); p < start + cell - margin; p += 2) {
      total++;
      let pixelHit = false;
      for (let d = -error; d <= error; d++) {
        if (!(vertical ? color(fixed + d, p) : color(p, fixed + d))) continue;
        pixelHit = true;
        if (!straightSamples) break;
        straightSamples[d + error]++;
      }
      if (pixelHit) hits++;
    }
    // Vertical fabric texture can sit on one x for about two thirds of
    // the row. A storage column rail is visible for nearly the full row.
    const straightCoverage = vertical || rig ? .75 : .50;
    return hits / total >= .60 && (!straightSamples || Math.max(...straightSamples) / total >= straightCoverage);
  };
  // A label can belong to an item only when the surrounding rectangle is
  // bounded by observed dividers (outer image edges and cropped rows excluded).
  const seen = new Set(), out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (seen.has(r * cols + c) || !edge(c, r, false) || ((strictEdges || c > 0) && !edge(c, r, true))) continue;
    let right = c + 1;
    while (right < cols && !edge(right, r, true)) right++;
    let bottom = r + 1;
    while (bottom < rows && !edge(c, bottom, false)) bottom++;
    const clipped = nearBottom && bottom === rows;
    if (clipped && (right - c < 2 || bottom - r < 2)) continue;
    if (!clipped && (strictEdges || region.kind === 'stash') && bottom === rows && !edge(c, bottom, false)) continue;
    let valid = true;
    for (let rr = r; rr < bottom; rr++) {
      if ((strictEdges || c > 0) && !edge(c, rr, true)) valid = false;
      if ((strictEdges || right < cols) && !edge(right, rr, true)) valid = false;
      for (let cc = c; cc < right; cc++) {
        if (seen.has(rr * cols + cc) || (rr > r && edge(cc, rr, false)) || (cc > c && edge(cc, rr, true))) valid = false;
      }
    }
    for (let cc = c; cc < right; cc++) {
      if (!edge(cc, r, false) || (!clipped && (strictEdges || bottom < rows || region.kind === 'stash') && !edge(cc, bottom, false))) valid = false;
    }
    if (!valid) continue;
    for (let rr = r; rr < bottom; rr++) for (let cc = c; cc < right; cc++) seen.add(rr * cols + cc);
    const left = Math.round(x + c * cell), top = Math.round(y + r * cell);
    // The viewport frame can impersonate an item separator at a clipped edge.
    // Never pass a rectangle extending beyond the visible stash to label OCR.
    const base = clipped ? region.viewBottom : Math.round(y + bottom * cell);
    if (region.kind === 'stash' && (top < (region.viewTop ?? y) || base > (region.viewBottom ?? y + region.h))) continue;
    out.push({ x: left, y: top, w: Math.round(x + right * cell) - left, h: base - top, cols: right - c, rows: bottom - r,
      ...(clipped ? { needsContainerTag: true } : {}) });
  }
  return out;
}
// FIR is a small ring with a tick that extends through its upper-right edge.
// A shape comparison rejects durability digits, shields and bright item art.
// Intensities are normalized locally, so a white or gold badge (also dimmed
// in locked slots) can match; the two color channels handle gold on dark art.
const FIR_SHAPE = [
  '000000111100000000', '000012465531001210', '000245555555324520',
  '001455322346557620', '013742000014787410', '025521200015775100',
  '026434521247765100', '027335753476665100', '026323777773455100',
  '026521367641464100', '014631134312552000', '012654222335641000',
  '001366544567420000', '000124677653100000', '000011222221000000',
  '000000000000000000',
];
const firTemplate = FIR_SHAPE.join('').split('').map(Number);
const firMean = firTemplate.reduce((sum, n) => sum + n, 0) / firTemplate.length;
const firCentered = firTemplate.map(n => n - firMean);
const firEnergy = firCentered.reduce((sum, n) => sum + n * n, 0);

// 银色狗牌右下的金属亮边跨过了白色对勾。沿竖向去掉缓慢变化的背景后，
// 比较同一个圆环和对勾的边缘，避免把金属反光当作带勾的证据。
function badgeEdges(values) {
  const delta = 2 * FIR_SHAPE[0].length;
  return values.map((v, i) => i < delta || i >= values.length - delta ? 0 :
    v - (values[i - delta] + values[i + delta]) / 2);
}
const edgeTemplate = badgeEdges(firTemplate);
const edgeEnergy = edgeTemplate.reduce((sum, n) => sum + n * n, 0);

function detectFoundInRaid(image, slot, cell, dogtag = false) {
  const scale = cell / 84;
  const right = slot.x + slot.w, bottom = slot.y + slot.h;
  // Lattice estimates can differ from the rendered border by several pixels.
  const tolerance = Math.max(2, Math.ceil(3 * scale));
  // Items with a durability/capacity/uses counter reserve the bottom text
  // line, moving the same FIR badge up by 17 pixels at the 84px grid scale.
  // Both anchors retain the ring/tick shape check; digits and lock art alone
  // are not evidence of FIR.
  for (const lineOffset of [0, -17 * scale]) for (let dy = -tolerance; dy <= tolerance; dy++) for (let dx = -tolerance; dx <= tolerance; dx++) {
    const samples = [[], []];
    let inside = true;
    for (let y = 0; y < FIR_SHAPE.length; y++) for (let x = 0; x < FIR_SHAPE[0].length; x++) {
      const xx = Math.round(right + (x - 20) * scale + dx);
      const yy = Math.round(bottom + (y - 18) * scale + lineOffset + dy);
      if (xx < slot.x || yy < slot.y || xx >= right || yy >= bottom || xx >= image.width || yy >= image.height) {
        inside = false; continue;
      }
      const i = (yy * image.width + xx) * 4;
      const b = image.pixels[i], g = image.pixels[i + 1], r = image.pixels[i + 2];
      samples[0].push((r + g + b) / 3);
      samples[1].push((r + g) / 2 - b * .4);
    }
    if (!inside) continue;
    for (const values of samples) {
      const mean = values.reduce((sum, n) => sum + n, 0) / values.length;
      let dot = 0, energy = 0;
      for (let i = 0; i < values.length; i++) {
        const v = values[i] - mean;
        dot += v * firCentered[i]; energy += v * v;
      }
      if (Math.sqrt(energy / values.length) >= 12 && dot / Math.sqrt(energy * firEnergy) >= .78) return true;
      if (dogtag && lineOffset === 0 && dot / Math.sqrt(energy * firEnergy) >= .50) {
        const edges = badgeEdges(values);
        const contrast = edges.reduce((sum, v) => sum + v * v, 0);
        const match = edges.reduce((sum, v, i) => sum + v * edgeTemplate[i], 0);
        if (Math.sqrt(contrast / edges.length) >= 12 && match / Math.sqrt(contrast * edgeEnergy) >= .82) return true;
      }
    }
  }
  return false;
}

module.exports = { isStashDivider: divider, detectStashRegions, detectStashSlots, detectFoundInRaid };
