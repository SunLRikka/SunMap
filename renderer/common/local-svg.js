import { floorAtPoint } from './floor-names.js';
import { worldSvgMatrix } from './lock-rooms.js';
import { cabins, railcars } from './customs-structures.js';

// 原图由抓取脚本维护。本地层按地图 ID 和世界坐标挂载，避免活动变体共用 key 时错画。
export const localMaps = {
  '56f40101d2720b2a4d8b45d6': { cabins, railcars },
};

export function localPlans(detail) {
  const groups = new Map();
  const plan = localMaps[detail.id];
  if (!plan) return groups;
  const group = name => {
    if (!groups.has(name)) groups.set(name, { railcars: [], cabins: [] });
    return groups.get(name);
  };
  group(detail.svgLayer).railcars = plan.railcars;
  for (const cabin of plan.cabins) {
    const [x, y, z] = cabin[1];
    const floor = floorAtPoint(detail.layers, x, z, y)?.svgLayer || detail.svgLayer;
    group(floor).cabins.push(cabin);
  }
  return groups;
}

export function appendLocalPlans(svg, detail, proj, bounds, offset) {
  const plans = localPlans(detail);
  if (!plans.size || svg.querySelector('[data-local-plan]')) return;
  const matrix = worldSvgMatrix(svg, proj, bounds, offset);
  if (!matrix) return;
  const create = name => svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name);
  const layers = new Set(Array.from(svg.children).filter(c => c.localName === 'g')
    .map(c => c.getAttribute('data-layer') || c.getAttribute('id')));
  // 顶层同名楼层沿用原图的显隐逻辑，避免继承底图子组的平移和缩放。
  for (const [floor, plan] of plans) {
    if (!layers.has(floor)) continue;
    const g = create('g');
    g.setAttribute('data-local-plan', detail.id);
    g.setAttribute('data-layer', floor);
    g.setAttribute('pointer-events', 'none');
    g.setAttribute('transform', 'matrix(' + matrix.join(' ') + ')');
    const path = (d, fill, stroke, thickness) => {
      const shape = create('path');
      shape.setAttribute('d', d);
      shape.setAttribute('fill', fill);
      shape.setAttribute('stroke', stroke);
      shape.setAttribute('stroke-width', thickness);
      shape.setAttribute('stroke-linejoin', 'round');
      g.appendChild(shape);
      return shape;
    };
    const polygon = ring => 'M' + ring.join('L') + 'Z';
    if (plan.railcars.length) {
      path(plan.railcars.map(([,ring]) => polygon(ring)).join(''), '#79544b', '#151e26', '.32')
        .setAttribute('data-railcars', plan.railcars.length);
    }
    for (const [id, , ring] of plan.cabins) {
      path(polygon(ring), '#70777f', '#10161c', '.24').setAttribute('data-cabin', id);
    }
    if (plan.cabins.length) path(plan.cabins.map(([, , , edge]) => 'M' + edge.join('L')).join(''), 'none', '#70777f', '.54');
    svg.appendChild(g);
  }
}
