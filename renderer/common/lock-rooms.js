import { floorAtPoint } from './floor-names.js';

// 门轴是游戏里的交互坐标，门洞中心只用于抽象图。跳转、量距和联机继续用原坐标。
export function abstractLockPoint(marker) {
  return marker.abstractDoor ? { x: marker.abstractDoor.x, z: marker.abstractDoor.z, y: marker.y } : marker;
}

// 同一层的房间先画地面和墙，再统一留门洞。不能把后画房间的墙盖在前一扇门上。
export function lockPlans(detail) {
  const groups = new Map();
  const passages = (detail.roomPassages || []).map(room=>{
    const [x,y,z] = room.at;
    return {position:{x,y,z},abstractDoor:{rooms:[room]}};
  });
  for (const { position: p, abstractDoor: door } of [...detail.locks || [],...passages]) {
    if (!door) continue;
    const hit = floorAtPoint(detail.layers, p.x, p.z, p.y);
    const floor = hit?.svgLayer || hit?.name || detail.svgLayer;
    if (!floor) continue;
    if (!groups.has(floor)) groups.set(floor, { floors: [], openings: [] });
    const paths = groups.get(floor);
    for (const room of door.rooms) {
      paths.floors.push('M' + room.ring.join('L') + 'Z');
      for (const edge of room.openings) paths.openings.push('M' + edge.join('L'));
    }
    if (door.edge) paths.openings.push('M' + door.edge.join('L'));
  }
  return groups;
}

export function worldSvgMatrix(svg, proj, bounds, offset) {
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (box?.length !== 4 || !(bounds.width > 0 && bounds.height > 0)) return;
  const [left, top, width, height] = box;
  // 新描出的墙已在世界坐标中。储备站等旧图有整张底图的补偿，先抵消，避免再偏一次。
  const inSvg = (x, z) => {
    const p = proj.project(x, z);
    return [left + (p.x - bounds.minX - offset.dx) * width / bounds.width,
      top + (p.y - bounds.minY - offset.dy) * height / bounds.height];
  };
  const [ax, ay] = inSvg(0, 0), [bx, by] = inSvg(1, 0), [cx, cy] = inSvg(0, 1);
  return [bx - ax, by - ay, cx - ax, cy - ay, ax, ay];
}

export function appendLockPlans(svg, detail, proj, bounds, offset) {
  const matrix = worldSvgMatrix(svg, proj, bounds, offset);
  if (!matrix) return;
  const create = name => svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name);
  // #applyFloor 用顶层组判断该楼层是否已有底图。不能让补画的房间独自撑起空楼层。
  const layers = new Set(Array.from(svg.children).filter(el => el.localName === 'g')
    .map(el => el.getAttribute('data-layer') || el.getAttribute('id')));
  for (const [floor, paths] of lockPlans(detail)) {
    if (!layers.has(floor) || !(paths.floors.length || paths.openings.length)) continue;
    const group = create('g');
    group.setAttribute('data-layer', floor);
    group.setAttribute('data-lock-plan', '');
    group.setAttribute('pointer-events', 'none');
    group.setAttribute('transform', 'matrix(' + matrix.join(' ') + ')');
    const path = (segments, fill, stroke, thickness) => {
      if (!segments.length) return;
      const shape = create('path');
      shape.setAttribute('d', segments.join(''));
      shape.setAttribute('fill', fill);
      shape.setAttribute('stroke', stroke);
      shape.setAttribute('stroke-width', thickness);
      shape.setAttribute('stroke-linejoin', 'round');
      group.appendChild(shape);
    };
    path(paths.floors, '#70777f', '#10161c', '.24');
    path(paths.openings, 'none', '#70777f', '.54');
    svg.appendChild(group);
  }
}
