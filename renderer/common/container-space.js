// 行情提供分仓尺寸，位置来自游戏界面。旧行情只有外部占格，不能拿它当成容量。
let catalog;
export function loadContainerLayouts() {
  return catalog ||= fetch('app://data/container-layouts.json').then(res => {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }).catch(() => {
    catalog = null;
    return {};
  });
}

export function weightText(value) {
  return Number.isFinite(value) && value >= 0 ? value + ' kg' : '—';
}

const signature = sizes => sizes.map(([w,h]) => w + 'x' + h).sort().join('/');
const validSize = n => Number.isInteger(n) && n > 0 && n <= 64;
export function containerInfo(item, data) {
  const key = data?.byId?.[item.id];
  let rects = data?.layouts?.[key];
  if (item.storage) {
    const { grids, capacity } = item.storage;
    // 游戏改版后旧排版可能仍有相同的总容量，逐仓校验后才可沿用坐标。
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096 ||
        !Array.isArray(grids) || !grids.length || grids.length > 100 ||
        !grids.every(g => Array.isArray(g) && validSize(g[0]) && validSize(g[1])) ||
        grids.reduce((sum,[w,h]) => sum + w*h, 0) !== capacity) return null;
    if (!rects || signature(rects.map(r => r.slice(2))) !== signature(grids)) {
      const pos = grids.length === 1 ? 0 : null;
      rects = grids.map(([w,h]) => [pos,pos,w,h]);
    }
  }
  if (!rects?.length) return null;
  const capacity = rects.reduce((sum,[,,w,h]) => sum + w*h, 0);
  return { capacity, rects, positioned:rects.every(([x,y]) => Number.isFinite(x) && Number.isFinite(y)) };
}

export function completeEquipment(dump, byId, data) {
  const gear = dump.gear ||= [];
  const seen = new Set(gear.map(row => row.id));
  for (const item of byId.values()) {
    if (item.storage || data.byId?.[item.id]) item.container = containerInfo(item, data);
    if (item.propsType === 'ItemPropertiesBackpack' && !seen.has(item.id)) {
      gear.push({ ...item, ...data.backpacks?.[item.id] });
      seen.add(item.id);
    }
  }
  for (const row of gear) {
    const item = byId.get(row.id);
    if (!item) continue;
    if (item.container) {
      row.container = item.container;
      row.w = item.w;
      row.h = item.h;
    } else delete row.container;
  }
}

// 格子宽度按游戏预制体的 63 单位绘制，保留各分仓之间的留白。
const CELL = 63;
function floorPlan(info) {
  let width = 0, height = 0;
  const groups = [];
  for (const [left,top,w,h] of info.rects) {
    const x = left ?? 0, y = top ?? (height ? height + 12 : 0);
    width = Math.max(width,x+w*CELL);
    height = Math.max(height,y+h*CELL);
    const cells = [];
    for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
      cells.push(`<rect x="${i*CELL}" y="${j*CELL}" width="${CELL}" height="${CELL}"/>`);
    }
    groups.push(`<g transform="translate(${x} ${y})" data-sun-tip="${w}×${h} · ${w*h} 格">
      ${cells.join('')}<rect class="compartment" width="${w*CELL}" height="${h*CELL}"/></g>`);
  }
  return `<svg viewBox="-3 -3 ${width+6} ${height+6}" role="img" aria-label="内部空间分区"
    style="width:${Math.ceil(width/CELL*48)+4}px">${groups.join('')}</svg>`;
}

export function showContainerLayout(item, info = item?.container) {
  if (!info || document.querySelector('.container-layout[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'container-layout';
  dialog.setAttribute('aria-label',item.name + ' 内部空间');
  const dimensions = new Map();
  for (const [,,w,h] of info.rects) {
    const key = w + '×' + h;
    dimensions.set(key, (dimensions.get(key) || 0) + 1);
  }
  const details = [info.capacity + ' 格',info.rects.length + ' 个分仓',
    item.w && item.h && '外部占格 ' + item.w + '×' + item.h,
    Number.isFinite(item.weight) && '空重 ' + weightText(item.weight)].filter(Boolean);
  dialog.innerHTML = `<header><strong></strong><button type="button" aria-label="关闭" data-sun-tip="关闭（Esc）">×</button></header>
    <div class="space-facts"></div><div class="space-plan">${floorPlan(info)}</div><footer></footer>`;
  const title = dialog.querySelector('strong');
  title.textContent = title.dataset.itemCopy = item.name;
  dialog.querySelector('.space-facts').textContent = details.join('　·　');
  dialog.querySelector('footer').textContent = (info.positioned ? '' : '仅示意分仓尺寸，位置待核实。') +
    [...dimensions].map(([size,count]) => size + ' 格 × ' + count).join('　');
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
