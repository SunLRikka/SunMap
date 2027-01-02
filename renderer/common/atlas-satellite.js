import { atlasClient } from './atlas-client.js';
import { cameraFrame, layerName } from './atlas-math.js';

// 只在可靠的楼层映射上使用本地卫星瓦片，不能让透明区域露出下方的抽象建筑。
const dark = '#141e25';
function reportMissing(path, error) {
  globalThis.api?.logToApp?.('[satellite] 缺失瓦片 ' + path + ' · ' + error.message);
}
export function mountSatellite(view, map, fail, refreshFloors) {
  const client = atlasClient(map);
  const root = 'images/' + (map === 'factory' ? 'factory-floors/' : 'map-floors/'+map+'/');
  const canvas = document.createElement('canvas');
  canvas.className = 'atlas-canvas';
  view.el.insertBefore(canvas,view.overlay);
  const ctx = canvas.getContext('2d');
  const cache = new Map(), missing = new Map(), unavailable = new Set();
  let reg, tiles, frame, floor, overview, loading, dead = false, timer, serial = 0, last, redraw, fallback;
  function cancelDraw() {
    if (redraw != null) cancelAnimationFrame(redraw);
    clearTimeout(fallback);
    redraw = fallback = null;
  }
  function queueDraw() {
    if (redraw != null) return;
    // 一批本地瓦片可能在同一帧解完，整幅底图只重画一次。窗口被遮挡时 rAF 可能暂停。
    const paint = () => { cancelDraw(); draw(); };
    redraw = requestAnimationFrame(paint);
    fallback = setTimeout(paint,50);
  }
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
    const w = reg.xmax-reg.xmin, h = reg.zmax-reg.zmin;
    ctx.fillStyle = dark;
    ctx.fillRect(0,0,w,h);
    ctx.drawImage(overview,0,0,w,h);
    for (const item of [...cache.values()].sort((a,b)=>a.density-b.density)) {
      const { bitmap,x,y,w,h } = item, pad = tiles.gutter;
      ctx.drawImage(bitmap,pad,pad,bitmap.width-2*pad,bitmap.height-2*pad,x,y,w,h);
    }
    for (const tile of missing.values()) ctx.fillRect(tile.x,tile.y,tile.w,tile.h);
    // 只柔化影像本身的外沿，不让标记和路线随之变淡。
    ctx.globalCompositeOperation = 'destination-out';
    for (const [x,y] of [[w,0],[0,h]]) {
      const fade = ctx.createLinearGradient(0,0,x,y);
      fade.addColorStop(0,'black'); fade.addColorStop(.025,'transparent');
      fade.addColorStop(.975,'transparent'); fade.addColorStop(1,'black');
      ctx.fillStyle = fade;
      ctx.fillRect(0,0,w,h);
    }
    ctx.globalCompositeOperation = 'source-over';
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
    if (!reg || loading || dead || !frame || !floor) return;
    const job = loading = {};
    const current = () => !dead && loading === job;
    let token;
    try {
      if (!overview) {
        const {bitmap} = await client.read('image',{path:root+floor+'.webp'});
        // 同一楼层的缩放和平移只改变所需细节，整层预览仍可用。
        if (!current()) { bitmap.close(); return; }
        overview = bitmap; canvas.dataset.ready = '1'; draw();
      }
      token = serial;
      const want = visible();
      for (const [key, item] of cache) if (!want.some(p => p.path === key)) { item.bitmap.close(); cache.delete(key); }
      const queue = want.values();
      async function loadTile() {
        for (const item of queue) {
          if (cache.has(item.path)) continue;
          if (!current() || token !== serial) return;
          try {
            const {bitmap} = await client.read('image',{path:item.path});
            if (!current() || token !== serial) { bitmap.close(); return; }
            cache.set(item.path,{ ...item, bitmap });
            canvas.dataset.density = String(item.density);
          } catch (error) {
            if (!current() || token !== serial) return;
            missing.set(item.path,item);
            reportMissing(item.path,error);
          }
          queueDraw();
        }
      }
      await Promise.all(Array.from({length:Math.min(3,want.length)},loadTile));
    } catch (err) {
      if (current()) {
        reportMissing(root+floor+'.webp',err);
        fail(err);
      }
    }
    finally {
      if (current()) {
        loading = null;
        if (token !== serial) schedule();
      }
    }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(populate,overview ? 120 : 0); }
  function clear() {
    loading = null;
    cancelDraw();
    overview?.close(); overview = null; delete canvas.dataset.ready; delete canvas.dataset.density;
    for (const item of cache.values()) item.bitmap.close();
    cache.clear(); missing.clear();
  }
  function update(rect,name) {
    if (dead || !reg || !rect.width || !rect.height) return;
    const next = view.atlasLevels?.active ?? layerName(reg.floors, name, map);
    const key = [next,name,rect.width,rect.height,...Object.values(view.view)].join('|');
    if (key === last) return;
    if (next !== floor) clear();
    last = key; floor = next; serial++;
    canvas.dataset.floor = next || '';
    canvas.hidden = !next;
    view.svg.style.visibility = !next && view.tiles ? '' : 'hidden';
    if (!next) {
      clearTimeout(timer);
      if (!view.tiles && !unavailable.has(name)) {
        unavailable.add(name);
        reportMissing(root + name, Error('没有对应卫星楼层'));
      }
      return;
    }
    frame = cameraFrame(view.view,view.proj,rect.width,rect.height);
    const dpr = Math.min(2,devicePixelRatio,3000/rect.width);
    // 即使赋相同值，canvas 也会清空并重建绘制缓冲区。
    const width = Math.round(rect.width*dpr), height = Math.round(rect.height*dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    cancelDraw();
    draw(); schedule();
  }
  client.read('json',{path:root+'registration.json'}).then(({data})=>{
    if (dead) return;
    reg = data;
    if (!view.atlasLevels) view.setAtlasFloors(key => layerName(reg.floors, key, map));
    refreshFloors();
    view.invalidate();
    client.read('json',{path:root+'tiles.json'}).then(({data})=>{ if (!dead) { tiles=data; schedule(); } }).catch(err=>{ if (!dead) reportMissing(root+'tiles.json',err); });
  }).catch(err=>{ if (!dead) { reportMissing(root+'registration.json',err); fail(err); } });
  return { update, pan(dx,dy) { canvas.style.transform = dx || dy ? 'translate3d('+dx+'px,'+dy+'px,0)' : ''; },
    close() { dead = true; client.close(); clearTimeout(timer); clear(); canvas.remove(); } };
}
