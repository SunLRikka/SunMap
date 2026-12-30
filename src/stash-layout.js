'use strict';

const { createSettingsWriter } = require('./settings-writer');
const { readJsonObject } = require('./json-file');
const { tagText } = require('./stash-shot-tags');
const containerSpecs = require('./stash-containers.json');
const path = require('node:path');

const LAYOUT_FILE = 'stash-layout.json';
const size = (n, max) => Number.isInteger(n) && n > 0 && n <= max;

function validSlot(s, v) {
  return s && typeof s.id === 'string' && size(s.w, v.cols) && size(s.h, v.rows) &&
    Number.isInteger(s.x) && Number.isInteger(s.y) && s.x >= 0 && s.y >= 0 &&
    s.x + s.w <= v.cols && s.y + s.h <= v.rows && size(s.count, Number.MAX_SAFE_INTEGER);
}

// 位置属于上一次确认的截图。手工加减和任务交付只改变账面数，不虚构新增格或指定消耗了哪一格。
function visibleLayout(layout, inventory) {
  if (!Array.isArray(layout?.views)) return null;
  const views = layout.views.filter(v => v && ['stash', 'container'].includes(v.kind) &&
    size(v.cols, 60) && size(v.rows, 1000) && Array.isArray(v.slots) && size(v.frame, 10000))
    .map(v => ({ ...v, slots: v.slots.filter(s => validSlot(s, v) && inventory[s.id]?.total > 0) }));
  return { time: layout.time, views, links: layout.links || {} };
}

// 自动关联只在确认新批次时运行一次。重新打开时沿用用户手工改过或主动解除的关联。
function tagLinks(views, original) {
  if (views.length !== original.length) return {};
  const slots = new Map(), containers = new Map(), links = {};
  const unique = (map, label, entry) => {
    const tag = tagText(label);
    if (tag) map.set(tag, map.has(tag) ? null : entry);
  };
  views.forEach((view, index) => {
    if (view.kind === 'container') unique(containers, view.tag, { index, id: view.containerId, ids: view.containerIds });
    if (view.kind === 'stash') {
      // 核对时不入账的另一只同标签箱子，仍然会使截图归属不明确。
      for (const slot of original[index].slots) unique(slots, slot?.tag, { index, slot });
    }
  });
  for (const [tag, container] of containers) {
    const candidate = slots.get(tag);
    if (!container || !candidate) continue;
    const { slot, index } = candidate;
    if (!views[index].slots.includes(slot) || slot.uncertain || slot.count !== 1 || (container.id && container.id !== slot.id)) continue;
    if (container.ids?.length && !container.ids.includes(slot.id)) continue;
    links[container.index] = [index, slot.x, slot.y].join(':');
  }
  return links;
}

function inferBoxes(layout, original, stock, items) {
  const { views, links } = layout;
  if (!items || views.length !== original.length) return;
  const used = new Set(Object.values(links)), boxes = [], claims = new Map();
  for (const [i, view] of original.entries()) {
    if (view.kind !== 'stash') continue;
    for (const slot of view.slots) {
      const spec = containerSpecs[slot.id], key = [i, slot.x, slot.y].join(':');
      if (spec && !used.has(key)) boxes.push({ spec, key, slot, i });
    }
  }
  for (const [i, view] of views.entries()) {
    if (view.kind !== 'container' || links[i] || !view.slots.length) continue;
    const fits = boxes.filter(({ slot, spec }) => {
      if (view.cols !== spec.cols || view.rows !== spec.rows) return false;
      if (view.containerId && view.containerId !== slot.id || view.containerIds?.length && !view.containerIds.includes(slot.id)) return false;
      // 有标签却未通过双向唯一校验时，尺寸猜测不能推翻冲突或重名证据。
      if (slot.tagConflict || (slot.tag && view.tag)) return false;
      // 尺寸相同的医疗箱、弹匣箱、物品箱不能靠格数硬配。
      return view.slots.every(s => spec.allow.includes(s.id) || (!spec.exclude.includes(s.id) &&
        items.get(s.id)?.types?.some(t => spec.types.includes(t))));
    });
    for (const box of fits) {
      const { slot, key } = box;
      const single = fits.length === 1 && stock[slot.id]?.total === 1 && views[box.i].slots.includes(slot) &&
        !slot.uncertain && slot.count === 1 && !claims.has(key);
      claims.set(key, single ? i : null);
    }
  }
  // 同一外箱有多个可能的弹窗，不能凭截图顺序任选第一个。
  for (const [key, i] of claims) if (i != null) links[i] = key;
}

function snapshotLayout(views, rows, time = Date.now(), items) {
  const stock = Object.fromEntries(rows.map(r => [r.itemId, r]));
  const layout = visibleLayout({ time, views }, stock);
  layout.links = tagLinks(layout.views, views);
  inferBoxes(layout, views, stock, items);
  for (const v of layout.views) {
    for (const s of v.slots) s.recorded = stock[s.id].total;
  }
  return layout;
}

// 位置独立存储，旧客户端仍能读原库存。只在打开仓库或确认识别时加载，不随地图状态广播。
function createStashLayouts(dir, log) {
  const file = path.join(dir, LAYOUT_FILE);
  let layouts;
  function load() {
    if (!layouts) {
      try { layouts = readJsonObject(file); }
      catch (error) {
        if (error.code !== 'ENOENT') log('[stash] 位置记录无法读取，保留库存数量');
        layouts = {};
      }
    }
    return layouts;
  }
  const writer = createSettingsWriter({ file, serialize: () => JSON.stringify(layouts), log });
  function set(mode, layout) {
    load()[mode] = layout;
    writer.request();
  }
  function link(mode, { time, view, slot }, isContainer) {
    const layout = load()[mode];
    if (!layout || time !== layout.time || !Number.isInteger(view) || layout.views[view]?.kind !== 'container')
      throw new Error('仓库位置已更新，请重新打开仓库');
    const links = { ...layout.links };
    if (slot === '') delete links[view];
    else {
      const [i, x, y] = String(slot).split(':').map(Number);
      const grid = layout.views[i];
      const box = grid?.kind === 'stash' && grid.slots.find(s => s.x === x && s.y === y);
      if (!box || !isContainer(box.id) || slot !== [i, x, y].join(':')) throw new Error('无法关联该容器');
      if (Object.entries(links).some(([key, id]) => Number(key) !== view && id === slot)) throw new Error('该位置已关联其他截图');
      links[view] = slot;
    }
    set(mode, { ...layout, links });
  }
  return { set, link, get: (mode, inventory) => visibleLayout(load()[mode], inventory), flush: writer.flush };
}

module.exports = { LAYOUT_FILE, createStashLayouts, snapshotLayout, visibleLayout };
