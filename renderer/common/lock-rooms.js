import { floorAtPoint } from './floor-names.js';

// 门轴是游戏里的交互坐标，门洞中心只用于抽象图。跳转、量距和联机继续用原坐标。
export function abstractLockPoint(marker) {
  const edge = marker.doorSection?.gap || marker.doorSection?.edge || marker.door?.edge;
  if (edge) return { x:(edge[0][0]+edge[1][0])/2, z:(edge[0][1]+edge[1][1])/2, y:marker.y };
  return marker.abstractDoor ? { x: marker.abstractDoor.x, z: marker.abstractDoor.z, y: marker.y } : marker;
}

// 门扇、门洞有实际宽度才调整图标。先投影两端再取角度，兼容地图旋转和俯视方向。
export function doorIconLayout(marker, screen, scale, { abstract=true, zoom=0, uiScale=1 } = {}) {
  const edge = (abstract && marker.doorSection?.gap) || marker.doorSection?.edge || marker.door?.edge || marker.abstractDoor?.edge;
  if (!edge) return null;
  const [a,b] = edge.map(([x,z])=>screen(x,z));
  const dx=b.x-a.x, dy=b.y-a.y, width=Math.hypot(dx,dy);
  if (a.behind || b.behind || !Number.isFinite(width) || width<.01) return null;
  const angle = (Math.atan2(dy,dx)*180/Math.PI+270)%180-90;
  // lock.png 的可见宽度是 40/50，free-door.svg 描边后为 17.6/24，中心横向偏左 1 格。
  // 总览保留点击下限，近看时 2 倍图例的可见部分正好覆盖门洞。
  const free = marker.group === 'freeDoor';
  const minimum = 10 * uiScale * Math.max(0,Math.min(1,(60-zoom)/15));
  const size = Math.max(minimum, abstract ? width/2 : Math.min(64,width/2)) * scale / (free ? 17.6/24 : 40/50);
  return { size, transform:'rotate(' + angle + ')' + (free ? ' translate(' + size/24 + ' 0)' : '') };
}

// 同一层的房间先画地面和墙，再统一留门洞。不能把后画房间的墙盖在前一扇门上。
export function lockPlans(detail) {
  const groups = new Map();
  const passages = (detail.roomPassages || []).map(room=>{
    const [x,y,z] = room.at;
    return {position:{x,y,z},abstractDoor:{rooms:[room]}};
  });
  // 普通门只有核实过墙体和楼板时才补绘。没有墙的底图不能凭空留一截开口。
  const free = (detail.freeDoors || []).filter(p=>p.doorSection?.tower).map(p=>({position:p,doorSection:p.doorSection}));
  for (const { position: p, abstractDoor: door, doorSection } of [...detail.locks || [],...passages,...free]) {
    const edge = doorSection?.gap || doorSection?.edge || door?.edge;
    if (!edge && !door?.rooms?.length) continue;
    const hit = floorAtPoint(detail.layers, p.x, p.z, p.y);
    const floor = hit?.svgLayer || hit?.name || detail.svgLayer;
    if (!floor) continue;
    if (!groups.has(floor)) groups.set(floor, { floors: [], openings: [], towers:[] });
    const paths = groups.get(floor);
    if (doorSection?.tower) {
      paths.towers.push(doorSection.tower);
    }
    for (const room of door?.rooms || []) {
      paths.floors.push('M' + room.ring.join('L') + 'Z');
      for (const edge of room.openings) paths.openings.push('M' + edge.join('L'));
    }
    if (edge) paths.openings.push('M' + edge.join('L'));
  }
  return groups;
}

// 储备站旧底图上同一座岗哨的轮廓与场景错开了数米。只替换同层、尺寸和位置都唯一命中的旧轮廓。
function replaceTower(svg, tower, [a,b,c,d,e,f]) {
  const box = points => [0,1].map(i=>{
    const values = points.map(p=>p[i]), low = Math.min(...values), high = Math.max(...values);
    return { centre:(low+high)/2, span:high-low };
  });
  const target = box(tower.deck.flat().map(([x,z])=>[a*x+c*z+e,b*x+d*z+f]));
  const matches = Array.from(svg.querySelectorAll?.('#Second_Floor > path.reserve-floor-plan') || []).filter(path=>{
    if (!/^reserve-2nd-floor-(16|17|18|19|20)$/.test(path.getAttribute('id')) || path.getAttribute('transform')) return false;
    const points = Array.from(path.getAttribute('d').matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g), m=>[+m[1],+m[2]]);
    if (!points.length) return false;
    const old = box(points);
    return old.every((v,i)=>Math.abs(v.span-target[i].span)<2) &&
      Math.hypot(...old.map((v,i)=>v.centre-target[i].centre))<10;
  });
  if (matches.length === 1) matches[0].remove();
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
    for (const tower of paths.towers) {
      if (detail.key === 'reserve' && floor === 'Second_Floor') replaceTower(svg,tower,matrix);
      path(tower.deck.map(ring=>'M'+ring.join('L')+'Z'), '#70777f', 'none', '0');
      path(tower.walls.map(wall=>'M'+wall.join('L')), 'none', '#10161c', '.16');
    }
    path(paths.openings, 'none', '#70777f', '.54');
    svg.appendChild(group);
  }
}
