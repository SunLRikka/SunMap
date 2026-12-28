import { atlasClient } from './atlas-client.js';
import { cameraFrame, layerName } from './atlas-math.js';

// 用上游 registration 的 Unity 边界配准正射图。只解码可见瓦片，底下保留本地地图作离线兜底。
export function mountSatellite(view, map, fail, refreshFloors) {
  const client = atlasClient(map);
  const root = 'images/' + (map === 'factory' ? 'factory-floors/' : 'map-floors/'+map+'/');
  const canvas = document.createElement('canvas');
  canvas.className = 'atlas-canvas';
  view.el.insertBefore(canvas,view.overlay);
  const ctx = canvas.getContext('2d');
  const cache = new Map(), missing = new Set();
  let reg, tiles, frame, floor, overview, waiting = false, dead = false, timer, serial = 0, last;
  function draw() {
    if (dead || !frame || !reg) return;
    ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if (!overview) return;
    const { width,height,at,right,down } = frame;
    const x = reg.xmin-at.x, z = reg.zmax-at.z;
    const ratio = canvas.width/width;
    ctx.setTransform(right[0]*ratio,down[0]*ratio,-right[1]*ratio,-down[1]*ratio,
      (width/2+x*right[0]+z*right[1])*ratio,(height/2+x*down[0]+z*down[1])*ratio);
    ctx.drawImage(overview,0,0,reg.xmax-reg.xmin,reg.zmax-reg.zmin);
    for (const item of [...cache.values()].sort((a,b)=>a.density-b.density)) {
      const { bitmap,x,y,w,h } = item, pad = tiles.gutter;
      ctx.drawImage(bitmap,pad,pad,bitmap.width-2*pad,bitmap.height-2*pad,x,y,w,h);
    }
  }
  function visible() {
    const { width,height,ppm,at } = frame;
    if (!tiles?.tiles?.[floor] || ppm * devicePixelRatio < (tiles.overviewDensity || 1)) return [];
    const list = [];
    for (const { density,span } of tiles.levels) {
      for (const coord of tiles.tiles[floor][density] || []) {
        const [x,y] = coord.split('-').map(n => +n*span);
        const w = Math.min(span, reg.xmax-reg.xmin-x), h = Math.min(span,reg.zmax-reg.zmin-y);
        const dx = reg.xmin+x+w/2-at.x, dz = reg.zmax-y-h/2-at.z;
        const sx = Math.abs(dx*frame.right[0]+dz*frame.right[1]);
        const sy = Math.abs(dx*frame.down[0]+dz*frame.down[1]);
        if (sx > width/2+span*ppm*.75 || sy > height/2+span*ppm*.75) continue;
        const path = root+'tiles/'+floor+'/'+density+'/'+coord+'.webp';
        if (!missing.has(path)) list.push({path,x,y,w,h,density,distance:sx+sy});
      }
      if (density >= ppm*devicePixelRatio) break;
    }
    return list.sort((a,b)=>b.density-a.density || a.distance-b.distance).slice(0,10);
  }
  async function populate() {
    if (!reg || waiting || dead || !frame || !floor) return;
    waiting = true;
    const token = serial;
    try {
      if (!overview) {
        const {bitmap} = await client.read('image',{path:root+floor+'.webp'});
        if (token !== serial || dead) { bitmap.close(); return; }
        overview = bitmap; canvas.dataset.ready = '1'; draw();
      }
      const want = visible();
      for (const [key, item] of cache) if (!want.some(p => p.path === key)) { item.bitmap.close(); cache.delete(key); }
      for (const item of want) {
        if (cache.has(item.path)) continue;
        if (dead || token !== serial) break;
        try {
          const {bitmap} = await client.read('image',{path:item.path});
          if (dead || token !== serial) { bitmap.close(); break; }
          cache.set(item.path,{ ...item, bitmap });
          canvas.dataset.density = String(item.density);
          draw();
        } catch { missing.add(item.path); break; }
      }
    } catch (err) { if (!dead && token === serial) fail(err); }
    finally { waiting = false; if (!dead && token !== serial) schedule(); }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(populate,180); }
  function clear() {
    overview?.close(); overview = null; delete canvas.dataset.ready; delete canvas.dataset.density;
    for (const item of cache.values()) item.bitmap.close();
    cache.clear();
  }
  function update(rect,name) {
    if (dead || !reg || !rect.width || !rect.height) return;
    const next = layerName(reg.floors, name, map);
    const key = [next,rect.width,rect.height,...Object.values(view.view)].join('|');
    if (key === last) return;
    if (next !== floor) clear();
    last = key; floor = next; serial++;
    canvas.hidden = !next;
    if (!next) { clearTimeout(timer); return; }
    frame = cameraFrame(view.view,view.proj,rect.width,rect.height);
    const dpr = Math.min(2,devicePixelRatio,3000/rect.width);
    canvas.width = Math.round(rect.width*dpr); canvas.height = Math.round(rect.height*dpr);
    draw(); schedule();
  }
  client.read('json',{path:root+'registration.json'}).then(({data})=>{
    if (dead) return;
    reg = data;
    view.setAtlasFloors(key => layerName(reg.floors, key, map));
    refreshFloors();
    view.invalidate();
    client.read('json',{path:root+'tiles.json'}).then(({data})=>{ if (!dead) { tiles=data; schedule(); } }).catch(()=>{});
  }).catch(err=>{ if (!dead) fail(err); });
  return { update, pan(dx,dy) { canvas.style.transform = dx || dy ? 'translate3d('+dx+'px,'+dy+'px,0)' : ''; },
    close() { dead = true; client.close(); clearTimeout(timer); clear(); canvas.remove(); } };
}
