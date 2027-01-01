export function ringDistances(step, max) {
  const limit = (value, fallback, min, cap) => Number.isFinite(value) && value > 0 ? Math.max(min,Math.min(cap,Math.round(value))) : fallback;
  step = limit(step,50,10,1000);
  max = limit(max,800,10,3000);
  const list = [];
  for (let r=step;r<max;r+=step) list.push(r);
  list.push(max);
  return list;
}
export function syncRangeRings(view, config) {
  const key = config?.rangeRings === true ? [config.rangeStep,config.rangeMax].join('/') : '';
  if (view.rangeKey === key) return;
  view.rangeKey = key;
  view.ranges = key ? ringDistances(config.rangeStep,config.rangeMax) : null;
  view.invalidate();
}

export function drawRings(svg, player, distances, screen, id = 'range-rings', viewport = null) {
  const ns = 'http://www.w3.org/2000/svg';
  svg.querySelector('#' + id)?.remove();
  if (!player || !distances?.length || ![player.x,player.z].every(Number.isFinite)) return;
  const origin = screen(player.x,player.z);
  const east = screen(player.x+1,player.z), north = screen(player.x,player.z+1);
  const a = east.x-origin.x, b = east.y-origin.y, c = north.x-origin.x, d = north.y-origin.y;
  const scale = Math.hypot(a,c);
  if (!Number.isFinite(scale) || !scale) return;
  const group = document.createElementNS(ns,'g');
  group.id = id; group.setAttribute('class', 'range-rings'); group.setAttribute('pointer-events','none');
  const matrix = 'matrix('+[a,b,c,d,origin.x,origin.y].join(' ')+')';
  // 雷达通常只有 55 米半径。用视口四角到玩家的世界距离剔除整圈都在画布外的远环。
  const det = a*d-b*c;
  if (viewport && det) {
    const far = Math.max(...[0,viewport.width].flatMap(x=>[0,viewport.height].map(y=>{
      const dx=x-origin.x, dy=y-origin.y;
      return Math.hypot(d*dx-c*dy,a*dy-b*dx)/Math.abs(det);
    })));
    distances = distances.filter(r=>r<=far+1);
  }
  let previous = -100;
  for (const r of distances) {
    const circle = document.createElementNS(ns,'circle');
    circle.setAttribute('transform',matrix); circle.setAttribute('r',r);
    circle.setAttribute('vector-effect','non-scaling-stroke');
    if (r % 100 === 0 || r === distances.at(-1)) circle.classList.add('major');
    group.appendChild(circle);
    if (r*scale-previous < 44 && r !== distances.at(-1)) continue;
    if (r !== distances.at(-1) && (distances.at(-1)-r)*scale < 44) continue;
    previous = r*scale;
    const label = document.createElementNS(ns,'text');
    label.setAttribute('x',origin.x+previous); label.setAttribute('y',origin.y+(a*b+c*d)*r/scale-4);
    label.textContent = r+'m'; group.appendChild(label);
  }
  svg.insertBefore(group,svg.firstChild);
}
export function batchScales(current, items, factor) {
  const next = { ...current };
  for (const { id } of items) {
    if (id === 'player' || id.startsWith('peer:pos:')) continue;
    if (factor === 1) delete next[id];
    else next[id] = factor;
  }
  return next;
}
