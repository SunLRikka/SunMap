'use strict';
const { validCondition, mergeCondition } = require('./stash-condition');

// Keep a small, local visual signature of each stash viewport. Matching the
// overlapping pixels (not just item names) distinguishes a repeated physical
// slot from a second copy of an identical item further down the stash.
// The vertical thumb is a solid blue-gray strip outside the 10-column grid.
// 位移还须经重叠纹理或带标签的同一格复核，不能单凭滑块推算库存。
function stashThumb(image, region, top, bottom) {
  const scale = region.cell / 84;
  const x = Math.round(region.x + region.w + 10 * scale);
  const side = Math.max(3, Math.round(6 * scale));
  if (x - side < 0 || x + side >= image.width) return null;
  const bright = (xx, yy) => {
    const i = (yy * image.width + xx) * 4;
    const [b, g, r] = image.pixels.subarray(i, i + 3);
    return r >= 140 && g >= r + 3 && b >= g && b - r <= 45;
  };
  const runs = [];
  let start = null;
  for (let y = top; y <= bottom; y++) {
    const hit = y < bottom && bright(x, y) && bright(x - 1, y) && bright(x + 1, y)
      && !bright(x - side, y) && !bright(x + side, y);
    if (hit && start === null) start = y;
    if (!hit && start !== null) {
      if (y - start >= region.cell) runs.push({ start: start - top, length: y - start });
      start = null;
    }
  }
  return runs.length === 1 && runs[0].length < (bottom - top) * .95 ? runs[0] : null;
}

function stashScrollEvidence(image, region) {
  if (region.kind !== 'stash') return null;
  const top = region.viewTop ?? region.y;
  const bottom = region.viewBottom ?? region.y + region.h;
  const xs = Array.from({ length: 30 }, (_, i) => Math.round(region.x + region.w * (i + .5) / 30));
  const rows = [];
  for (let y = top; y < bottom; y++) {
    const row = [];
    for (const x of xs) {
      const i = (y * image.width + x) * 4;
      row.push((image.pixels[i] + image.pixels[i + 1] + image.pixels[i + 2]) / 3 | 0);
    }
    rows.push(row);
  }
  return { x: region.x, w: region.w, top, phase: region.y - top, cell: region.cell, rows, thumb: stashThumb(image, region, top, bottom) };
}

function thumbDelta(a, b) {
  if (!a?.thumb || !b?.thumb || Math.abs(a.thumb.length - b.thumb.length) > 3 ||
      Math.abs(a.rows.length - b.rows.length) > 3 || a.x !== b.x || a.w !== b.w || Math.abs(a.cell - b.cell) > .5) return null;
  return b.thumb.start - a.thumb.start;
}

function learnThumbScale(a, b, shift) {
  const delta = thumbDelta(a, b);
  if (delta === null || Math.abs(delta) < a.cell / 4) return null;
  const ratio = shift / delta, approximate = a.rows.length / a.thumb.length;
  return ratio >= approximate * .85 && ratio <= approximate * 1.15 ? ratio : null;
}

// 只有两张图还未校准过滚动条时，同列、同种、同尺寸且两张截图中标签唯一的箱子可以消歧。
// 仍须同时满足滚动条位移、网格相位和重叠区像素，避免把另一只同名箱直接当成原箱。
function taggedShifts(before, after) {
  const unique = frame => {
    const map = new Map();
    for (const item of frame?.occurrences || []) if (item.tag) map.set(item.tag, map.has(item.tag) ? null : item);
    return map;
  };
  const shifts = [], next = unique(after);
  for (const [tag, a] of unique(before)) {
    const b = next.get(tag);
    if (!a || !b || a.itemId !== b.itemId || ['x','w','h'].some(k => Math.abs(a.box[k] - b.box[k]) > 4)) continue;
    shifts.push(a.box.y - before.scroll.top - b.box.y + after.scroll.top);
  }
  return shifts;
}

function scrollShift(a, b, thumbScale = null, anchors = []) {
  if (!a || !b || a.w !== b.w || a.x !== b.x || Math.abs(a.cell - b.cell) > .5) return null;
  const minOverlap = Math.round(a.cell * .65);
  const candidates = [];
  // The lattice phase constrains possible vertical shifts to one per grid row.
  for (let k = -Math.ceil(b.rows.length / a.cell); k <= Math.ceil(a.rows.length / a.cell); k++) {
    const shift = Math.round(k * a.cell + a.phase - b.phase);
    for (let delta = -2; delta <= 2; delta++) {
      const d = shift + delta;
      const start = Math.max(0, -d), end = Math.min(b.rows.length, a.rows.length - d);
      if (end - start < minOverlap) continue;
      let error = 0, count = 0, contrast = 0;
      for (let y = start + 3; y < end - 3; y += 9) {
        const ar = a.rows[y + d], br = b.rows[y];
        for (let c = 0; c < ar.length; c++) {
          error += Math.abs(ar[c] - br[c]);
          contrast += Math.abs(ar[c] - ar[Math.max(0, c - 1)]);
          count++;
        }
      }
      if (count) candidates.push({ d, score: error / count, contrast: contrast / count });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const textured = candidates.filter(c => c.contrast >= 8);
  const best = textured[0];
  const alternative = best && textured.find(c => Math.abs(c.d - best.d) > 4);
  const delta = thumbDelta(a, b);
  const estimate = delta === null ? null : delta * a.rows.length / a.thumb.length;
  const plausible = d => estimate === null || Math.abs(d - estimate) <= Math.max(5, Math.abs(estimate) * .15);
  if (best && best.score <= 14 && plausible(best.d) && (!alternative || alternative.score - best.score >= 2.5)) return best.d;
  // A mostly empty overlap can lack contrast or repeat every grid row. A
  // calibrated thumb fixes the row ambiguity, while pixel agreement is still
  // required. Never infer a shift from an uncalibrated or resized scrollbar.
  if (delta === null) return null;
  if (!thumbScale) {
    const anchored = candidates.find(c => c.score <= 12 && plausible(c.d) && anchors.length &&
      anchors.every(shift => Math.abs(shift - c.d) <= 4));
    return anchored?.d ?? null;
  }
  const expected = delta * thumbScale;
  const tolerance = Math.min(a.cell / 4, Math.max(5, Math.abs(expected) * .012));
  const near = candidates.filter(c => Math.abs(c.d - expected) <= tolerance && c.score <= 12)
    .sort((a, b) => a.score - b.score || Math.abs(a.d - expected) - Math.abs(b.d - expected))[0];
  return near?.d ?? null;
}

/** Ordered per-image recognizeStashImage results -> compatible preview rows.
 * Old callers/results lacking occurrence/scroll evidence retain max-per-image.
 */
// 沿用计数时的滚动对齐和重叠判定，坐标原点为这一段截图中最上方的完整格。
function gridViews(part) {
  const views = [];
  const slot = (item, x, y, cell) => ({ id: item.itemId, x, y,
    w: item.box.cols || Math.round(item.box.w / cell), h: item.box.rows || Math.round(item.box.h / cell),
    count: item.count, fir: !!item.foundInRaid, uncertain: !!item.quantityUncertain, ...(item.tag ? { tag: item.tag } : {}),
    ...(item.count === 1 && validCondition(item.condition) ? { condition: item.condition } : {}) });
  if (part.kind === 'stash' && part.grids.length) {
    const { region, frame } = part.grids[0];
    const top = Math.min(...part.grids.map(g => g.top));
    const slots = [...part.slots.values()].map(s => ({ ...slot(s.item, s.x, Math.round((s.y - top) / region.cell), region.cell),
      ...(s.tagConflict ? { tagConflict: true } : {}) }));
    const rows = Math.max(...part.grids.map(g => Math.round((g.top - top) / region.cell) + g.region.rows), ...slots.map(s => s.y + s.h));
    const last = part.grids.at(-1).frame;
    views.push({ kind: 'stash', frame, last, cols: region.cols, rows, slots,
      ...(last - frame + 1 !== part.grids.length ? { frames: part.grids.map(g => g.frame) } : {}) });
  }
  for (const { region: r, frame, items } of part.grids) {
    if (r.kind !== 'container') continue;
    const slots = items.filter(({ box: b }) => b.x >= r.x && b.y >= r.y && b.x < r.x + r.w && b.y < r.y + r.h)
      .map(item => slot(item, Math.round((item.box.x - r.x) / r.cell), Math.round((item.box.y - r.y) / r.cell), r.cell));
    views.push({ kind: r.kind, frame, cols: r.cols, rows: r.rows, slots,
      ...(r.tag ? { tag: r.tag, containerId: r.containerId, containerIds: r.containerIds } : {}) });
  }
  return views;
}

// 同名同尺寸不等于同一箱。只有唯一的带标签外箱、兼容的箱型和一致的格位证据
// 才合并重复弹窗。没有这些证据时保留独立视图与原有的保守数量。
function confirmedContainers(views) {
  const outer = new Map(), groups = new Map(), duplicates = new Set(), totals = new Map();
  for (const view of views) {
    if (view.kind === 'stash') {
      for (const slot of view.slots) if (slot.tag) outer.set(slot.tag, outer.has(slot.tag) ? null : slot);
    } else if (view.tag) {
      if (!groups.has(view.tag)) groups.set(view.tag, []);
      groups.get(view.tag).push(view);
    }
  }
  const key = s => [s.x, s.y, s.w, s.h, s.id, s.count].join(':');
  for (const [tag, group] of groups) {
    const box = outer.get(tag), latest = group.at(-1);
    if (!box || box.uncertain || box.count !== 1 || !latest.slots.length) continue;
    const slots = new Map(latest.slots.map(s => [key(s), s]));
    if (!group.every(v => {
      if (v.cols !== latest.cols || v.rows !== latest.rows ||
         (v.containerId && v.containerId !== box.id) || (v.containerIds?.length && !v.containerIds.includes(box.id))) return false;
      // 上午和下午各拍一组时，大箱会多或少一两件。稀疏小箱须完全一致，
      // 其余只有九成以上同位置同物品同数量时才按后一张，避免把已转走的物品再加回去。
      const common = v.slots.filter(s => slots.has(key(s))).length;
      return common >= .9 * Math.max(v.slots.length, slots.size);
    })) continue;
    if (group.length > 1) {
      latest.frames = group.map(v => v.frame);
      for (const view of group.slice(0,-1)) {
        duplicates.add(view);
        for (const s of view.slots) {
          const target = slots.get(key(s));
          if (!target) continue;
          if (s.fir) target.fir = true;
          if (s.condition) target.condition = mergeCondition(target.condition, s.condition);
        }
      }
    }
    // 不同的已确认外箱可以各放一份同种物品，按箱相加。未定位的帧仅提供总数下界。
    for (const s of slots.values()) {
      if (s.condition === null) delete s.condition;
      const entry = totals.get(s.id) || { count: 0, fir: 0 };
      entry.count += s.count;
      if (s.fir) entry.fir += s.count;
      totals.set(s.id, entry);
    }
  }
  return { views: views.filter(v => !duplicates.has(v)), totals,
    repeated: new Set([...duplicates].map(v => v.frame)) };
}

function mergeStashResults(results) {
  const matched = new Map(), unresolved = [], components = [];
  let stashPart = null, previous = null, offset = 0, thumbScale = null;
  function add(map, occurrence) {
    const row = map.get(occurrence.itemId) || { ...occurrence, count: 0, foundInRaidCount: 0, labels: [] };
    row.count += occurrence.count;
    if (occurrence.stackCount != null) row.stackCount = row.count;
    row.foundInRaidCount += occurrence.foundInRaid === true ? occurrence.count : (occurrence.foundInRaidCount || 0);
    row.labels.push(...(occurrence.labels || []));
    if (occurrence.quantityUncertain) row.quantityUncertain = true;
    delete row.box;
    delete row.foundInRaid;
    delete row.tag;
    delete row.condition;
    map.set(row.itemId, row);
  }
  function alignedBox(box, scroll, offset) {
    return { x: box.x - scroll.x, y: box.y - scroll.top + offset, w: box.w, h: box.h };
  }
  function coveredPartial(review, full) {
    // Require the same recognized item, an adjacent aligned screenshot and a
    // strictly smaller rectangle entirely within the complete physical slot.
    if (review.frame === full.frame || Math.abs(review.frame - full.frame) !== 1 ||
        review.note.partialIds.length !== 1 || review.note.partialIds[0] !== full.itemId) return false;
    const a = review.box, b = full.box, tolerance = 4;
    return a.x >= b.x - tolerance && a.y >= b.y - tolerance &&
      a.x + a.w <= b.x + b.w + tolerance && a.y + a.h <= b.y + b.h + tolerance &&
      (a.w < b.w - tolerance || a.h < b.h - tolerance);
  }
  // 仓库滚动图中间可能穿插容器截图。仅用能对齐的完整格消除底边提示，不跨组累加数量。
  function coveredBottom(result, note, shifts) {
    const a = note.box, evidence = new Set();
    for (const other of results) {
      if (other === result || !other.scroll || other.regions?.[0]?.kind !== 'stash') continue;
      for (const { itemId, box: b } of other.occurrences || []) {
        if (Math.abs(a.x - b.x) > 4 || Math.abs(a.w - b.w) > 4 || b.h <= a.h + 4) continue;
        if (!shifts.has(other)) shifts.set(other, scrollShift(result.scroll, other.scroll));
        const shift = shifts.get(other);
        if (shift !== null && Math.abs(a.y - result.scroll.top - shift - b.y + other.scroll.top) <= 4) evidence.add(itemId);
      }
    }
    return evidence.size === 1 && note.partialIds.includes([...evidence][0]);
  }
  for (const [frame, result] of results.entries()) {
    // 打开箱子再回到仓库，滚动位置和之前的仓库视口仍可比较，弹窗不应截断这段证据。
    const visualShift = scrollShift(previous?.scroll, result.scroll, null,
      previous && result.scroll ? taggedShifts(previous, result) : []);
    const shift = visualShift ?? (thumbScale ? scrollShift(previous?.scroll, result.scroll, thumbScale) : null);
    let component = stashPart;
    if (shift === null || !component) {
      component = { grids: [], rows: new Map(), slots: new Map(), partialReviews: [], fullBoxes: [], kind: result.regions?.[0]?.kind };
      components.push(component);
      if (result.scroll) {
        stashPart = component;
        offset = 0;
        thumbScale = null;
      }
    } else {
      offset += shift;
      if (visualShift !== null) {
        if (thumbDelta(previous.scroll, result.scroll) === null) thumbScale = null;
        const learned = learnThumbScale(previous.scroll, result.scroll, visualShift);
        if (learned !== null) thumbScale = learned;
      }
    }
    for (const region of result.regions || []) {
      component.grids.push({ region, frame: frame + 1, top: offset + (result.scroll?.phase || 0), items: result.occurrences || [] });
    }
    const shifts = new Map();
    for (const note of result.unresolved || []) {
      if (result.scroll && note.clippedBottom && coveredBottom(result, note, shifts)) continue;
      if (result.scroll && note.reason === '占格不符' && note.box && note.partialIds?.length === 1) {
        component.partialReviews.push({ note, frame, box: alignedBox(note.box, result.scroll, offset) });
      } else unresolved.push(note);
    }
    if (Array.isArray(result.occurrences) && result.scroll) {
      for (const item of result.occurrences) {
        component.fullBoxes.push({ frame, itemId: item.itemId, box: alignedBox(item.box, result.scroll, offset) });
        const x = Math.round((item.box.x - result.scroll.x) / result.scroll.cell);
        const y = (item.box.y - result.scroll.top) + offset;
        const prior = [...component.slots.values()].find(slot => slot.x === x && Math.abs(slot.y - y) <= 4);
        if (!prior) {
          component.slots.set(`${x}:${y}`, { x, y, item });
          add(component.rows, item);
        } else if (prior.item.itemId !== item.itemId) {
          unresolved.push({ text: item.name, reason: '滚动重叠物品不一致，请核对', box: item.box });
        } else if (item.foundInRaid && !prior.item.foundInRaid) {
          // A badge visible in either overlapping observation confirms the same physical slot.
          component.rows.get(item.itemId).foundInRaidCount += prior.item.count;
          prior.item = { ...prior.item, foundInRaid: true };
        }
        // 同一物理格的多张截图只算一处。标签或物品名冲突时整格留给手动关联。
        if (prior && !prior.tagConflict) {
          prior.tagConflict = prior.item.itemId !== item.itemId || !!(item.tag && prior.item.tag && item.tag !== prior.item.tag);
          prior.item = { ...prior.item, tag: prior.tagConflict ? undefined : prior.item.tag || item.tag,
            condition: prior.tagConflict ? null : mergeCondition(prior.item.condition, item.condition) };
        }
      }
    } else {
      for (const row of result.matched || []) component.rows.set(row.itemId, { ...row, labels: [...(row.labels || [])] });
    }
    if (result.scroll) previous = result;
  }
  const { views, totals, repeated } = confirmedContainers(components.flatMap(gridViews));
  // 未确认是否同箱时，每种物品仍取各张截图中能确认的最大数量。
  const stash = new Map(), containers = new Map();
  for (const part of components) {
    if (part.kind === 'container' && part.grids.length === 1 && repeated.has(part.grids[0].frame)) continue;
    for (const review of part.partialReviews) {
      if (!part.fullBoxes.some(full => coveredPartial(review, full))) unresolved.push(review.note);
    }
    const target = part.kind === 'container' ? containers : stash;
    for (const row of part.rows.values()) {
      const existing = target.get(row.itemId);
      if (!existing) target.set(row.itemId, { ...row, foundInRaidCount: row.foundInRaidCount || 0 });
      else {
        // Without alignment we can establish only the independent maxima of
        // all items and confirmed FIR items across views.
        const foundInRaidCount = Math.max(existing.foundInRaidCount || 0, row.foundInRaidCount || 0);
        target.set(row.itemId, { ...(row.count > existing.count ? row : existing), foundInRaidCount });
      }
    }
  }
  for (const [id, total] of totals) {
    const row = containers.get(id);
    if (!row) continue;
    row.count = Math.max(row.count, total.count);
    if (row.stackCount != null) row.stackCount = row.count;
    row.foundInRaidCount = Math.max(row.foundInRaidCount, total.fir);
  }
  for (const rows of [stash, containers]) for (const row of rows.values()) add(matched, row);
  return { matched: [...matched.values()], unresolved, views };
}

module.exports = { stashScrollEvidence, scrollShift, mergeStashResults };
