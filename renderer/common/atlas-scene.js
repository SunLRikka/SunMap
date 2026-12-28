import { atlasClient } from './atlas-client.js';
import { cameraFrame, clamp, sectorPlan } from './atlas-math.js';
import { createModel } from './atlas-gl.js';

const delay = ms => new Promise(r => setTimeout(r, ms));
export function mountScene(view, id, controls, fail) {
  const canvas = document.createElement('canvas');
  canvas.className = 'atlas-canvas';
  view.el.insertBefore(canvas, view.overlay);
  let model;
  try { model = createModel(canvas); } catch (error) { canvas.remove(); throw error; }
  const client = atlasClient(id);
  // 远处尚未加载或已逐出的区域用配准过的正射概览承接，避免整图缩小时只剩中间几个模型。
  const ground = document.createElement('canvas');
  ground.className = 'atlas-canvas atlas-ground';
  view.el.insertBefore(ground, canvas);
  let overview, registration;
  async function backdrop() {
    const path = 'images/' + (id === 'factory' ? 'factory-floors/' : 'map-floors/'+id+'/');
    try {
      registration = (await client.read('json',{path:path+'registration.json'})).data;
      if (dead) return;
      const {bitmap} = await client.read('image',{path:path+'first.webp'});
      if (dead) { bitmap.close(); return; }
      overview = bitmap;
      paintGround();
    } catch { /* 缺少概览时可独立操作模型 */ }
  }
  function paintGround(dx = 0, dy = 0) {
    if (!overview || !frame || parked || dead) return;
    const {xmin,zmax,xmax,zmin} = registration;
    const {at,right,down,cp,width,height} = frame;
    const x = xmin-at.x, z = zmax-at.z;
    const ctx = ground.getContext('2d');
    if (ground.width !== Math.round(width) || ground.height !== Math.round(height)) {
      ground.width = Math.round(width); ground.height = Math.round(height);
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,width,height);
    ctx.setTransform(right[0],down[0]*cp,-right[1],-down[1]*cp,
      dx+width/2+x*right[0]+z*right[1],dy+height/2+(x*down[0]+z*down[1])*cp);
    ctx.drawImage(overview,0,0,xmax-xmin,zmax-zmin);
  }
  const status = controls.querySelector('output'), height = controls.querySelector('input');
  const camera = { yaw: 0, pitch: .55, elevation: 0 };
  let groundElevation = 0, frame, catalog, timer, raf, moving = 0, whole = false, dead = false, parked = false;
  let wanted = [], busy = false, ready = false, ceiling = 9999, cacheHits = 0;
  let lastFrame, lastFloor, interrupted = false;
  const failed = new Set(), skins = new Set();
  const later = () => {
    clearTimeout(timer);
    if (!dead && !parked && catalog && !interrupted) timer = setTimeout(plan, 165);
  };
  let resume, paused;
  const idle = async () => {
    await delay(8);
    while (!dead && (parked || performance.now() < moving)) await (paused || delay(60));
    // 关闭时清单、待载区块和 GPU 句柄由 close 清空，等待中的协程也正常结束。
  };
  const message = text => { if (!dead && !parked) status.textContent = text; };
  function paint() {
    if (dead || parked || !ready || !frame) return;
    model.draw(frame, ceiling);
  }
  function repaint() {
    if (!raf && !dead && !parked) raf = requestAnimationFrame(() => { raf = 0; paint(); });
  }
  function plan() {
    if (!frame || parked || dead || !catalog || interrupted) return;
    const sectors = catalog.sectors;
    wanted = sectors ? sectorPlan(sectors,frame,whole) : [{ id: '', stats: catalog.stats }];
    if (!whole && sectors) wanted = wanted.slice(0, 16);
    const active = new Set(wanted.map(p => p.id));
    for (const key of model.parts.keys()) if (!active.has(key)) model.drop(key);
    repaint();
    void pump();
  }
  function summary() {
    const count = [...model.parts.values()].filter(p => p.ready).length;
    canvas.dataset.loaded = String(count);
    canvas.dataset.cached = String(cacheHits);
    message('Tarkov Loot Map · ' + count + '/' + wanted.length + ' 区块' +
      (failed.size ? ' · 部分缺失，点重试' : ''));
  }
  async function pump() {
    if (busy || dead || parked || interrupted) return;
    busy = true;
    try {
      while (!dead && !parked) {
        await idle();
        if (dead || parked) return;
        const next = wanted.find(p => !model.parts.has(p.id) && !failed.has(p.id));
        if (!next) break;
        try {
          message('加载模型 · ' + (model.parts.size+1) + '/' + wanted.length);
          const block = await client.read('sector', { sector: next }, n => message('读取区块 ' + (model.parts.size+1) + ' · ' + n + '%'));
          if (block.local) cacheHits++;
          await idle();
          if (!wanted.some(p => p.id === next.id)) continue;
          await model.upload(next.id,block,catalog.materials,idle);
          if (dead || !model.parts.has(next.id)) continue;
          ready = true; canvas.dataset.ready = '1';
          repaint();
          summary();
        } catch (err) {
          if (dead) return;
          model.drop(next.id);
          failed.add(next.id);
          if (!model.parts.size) { fail(err); return; }
          message('区块未载入 · ' + err.message);
          interrupted = true;
          break;
        }
      }
      if (!dead && !interrupted) summary();
    } finally { busy = false; }
    if (ready && !interrupted) void refine();
  }

  // 用实例覆盖的面数选常见表面。串行补材质，并限制纹理数量，避免数千次请求挤占下载。
  let refining = false;
  async function refine() {
    if (refining || dead || parked || skins.size >= 24) return;
    refining = true;
    try {
      const rank = new Map();
      for (const p of model.parts.values()) for (const g of p.groups) {
        if (g.mat?.file && g.mat.hash) rank.set(g.mat, (rank.get(g.mat)||0) + g.count*g.instances);
      }
      for (const [m] of [...rank].sort((a,b) => b[1]-a[1])) {
        if (busy || dead || parked || skins.size >= 24) break;
        if (skins.has(m.file)) continue;
        await idle();
        if (dead || parked || busy) break;
        skins.add(m.file);
        const path = 'data/atlas/' + (id === 'factory' ? '' : id + '/') + m.file;
        const { bitmap } = await client.read('image',{path,hash:m.hash});
        try { await idle(); if (!dead && bitmap.width <= 1024 && bitmap.height <= 1024) model.texture(m.file,bitmap); }
        finally { bitmap.close(); }
        if (skins.size % 4 === 0 || skins.size === rank.size) repaint();
        await delay(120);
      }
    } catch { /* 材质缺失保留按材质类别着色的模型 */ }
    finally { refining = false; }
  }
  function reset() {
    camera.yaw = 0; camera.pitch = .55;
    height.value = height.max;
    height.oninput();
    view.invalidate();
  }
  controls.querySelector('[data-reset]').onclick = reset;
  controls.querySelector('[data-retry]').onclick = () => {
    failed.clear(); interrupted = false; plan();
  };
  height.oninput = () => {
    ceiling = +height.value >= +height.max ? 9999 : +height.value;
    controls.querySelector('[data-ceiling]').textContent = ceiling === 9999 ? '完整' : ceiling + ' m';
    repaint();
  };
  const scene = {
    canvas, camera, get frame() { return frame; },
    configure(options) { whole = options.whole3D === true; later(); },
    update(rect, floor) {
      if (!rect.width || !rect.height || dead || parked) return;
      if (floor !== lastFloor || !frame) {
        lastFloor = floor;
        const ys = (view.detail.lootContainers || []).map(c => c.position?.y).filter(Number.isFinite).sort((a,b)=>a-b);
        groundElevation = ys[Math.floor(ys.length/2)] || 0;
      }
      camera.elevation = Number.isFinite(view.player?.y) ? view.player.y : groundElevation;
      const { width, height } = rect;
      frame = cameraFrame(view.view, view.proj, width, height, camera);
      const key = [width,height,frame.at.x,frame.at.z,frame.ppm,frame.elevation,...frame.right,frame.cp].join('/');
      if (lastFrame === key) return;
      lastFrame = key;
      const dpr = Math.min(1.5,devicePixelRatio,2048 / Math.max(width,height));
      const w = Math.round(width*dpr), h = Math.round(height*dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      // 视角和标记在同一帧绘制。资源到达的重绘仍合并到下一帧。
      cancelAnimationFrame(raf); raf = 0;
      paintGround(); paint(); later();
    },
    anchor(x,y) {
      return cameraFrame(view.view, view.proj, frame.width, frame.height, camera).pixel(x,y);
    },
    pixel(x,y,pick) {
      if (!frame) return null;
      if (pick && ready && frame.sp > 0) {
        const hit = model.draw(frame,ceiling,{ x: Math.floor(x/frame.width*canvas.width),
          y: canvas.height-1-Math.floor(y/frame.height*canvas.height) });
        paint();
        return frame.pixel(x,y,hit);
      }
      return this.anchor(x,y);
    },
    pan(dx,dy) {
      moving = performance.now()+170;
      // 拖动只移合成层，背景按新位置补齐边缘，避免跨区拖动露出黑边。
      canvas.style.transform = dx || dy ? 'translate3d('+dx+'px,'+dy+'px,0)' : '';
      paintGround(dx,dy);
    },
    zoom() { moving = performance.now()+170; },
    rotate(dx,dy) {
      moving = performance.now()+170;
      camera.yaw += dx*.006;
      camera.pitch = clamp(camera.pitch+dy*.005,0,1.35);
      view.invalidate();
    },
    reset,
    park(on) {
      if (on === parked) return;
      if (on) paused = new Promise(resolve => { resume = resolve; });
      else { resume(); paused = resume = null; }
      parked = on; ground.hidden = canvas.hidden = on; controls.hidden = on;
      if (on) { clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; }
      else { lastFrame = null; summary(); later(); }
    },
    close() {
      dead = true; resume?.();
      clearTimeout(timer); cancelAnimationFrame(raf);
      client.close();
      controls.querySelector('[data-reset]').onclick = controls.querySelector('[data-retry]').onclick = height.oninput = null;
      model.destroy(); canvas.remove(); ground.remove(); overview?.close(); controls.hidden = true;
      catalog = null; wanted = [];
    },
  };
  canvas.addEventListener('webglcontextlost', () => { if (!dead) fail(Error('GPU 上下文已释放')); });
  controls.hidden = false;
  message('正在读取模型清单…');
  void backdrop();
  client.read('manifest').then(({data}) => {
    if (dead) return;
    catalog = data;
    height.min = Math.floor(Math.max(-160, data.bounds.min[1]));
    height.max = Math.ceil(data.bounds.max[1])+1;
    height.value = height.max; height.oninput();
    plan();
  }).catch(err => { if (!dead) fail(err); });
  return scene;
}
