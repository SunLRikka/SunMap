import { atlasClient } from './atlas-client.js';
import { cameraFrame, clamp } from './atlas-math.js';
import { loadBatch, sceneSectors } from './atlas-load.js';
import { createModel } from './atlas-gl.js';

const delay = ms => new Promise(r => setTimeout(r, ms));
export function mountScene(view, id, controls, fail) {
  const canvas = document.createElement('canvas');
  canvas.className = 'atlas-canvas';
  view.el.insertBefore(canvas, view.overlay);
  let model, client;
  try {
    model = createModel(canvas);
    client = atlasClient(id);
  } catch (error) {
    model?.destroy();
    canvas.remove();
    throw error;
  }
  const controller = new AbortController();
  const { signal } = controller;
  const bar = controls.querySelector('progress'), retry = controls.querySelector('[data-retry]');
  canvas.classList.add('atlas-model');
  const status = controls.querySelector('output'), height = controls.querySelector('input');
  const camera = { yaw: 0, pitch: .55, elevation: 0 };
  let groundElevation = 0, frame, catalog, raf, dead = false;
  let ready = false, ceiling = 9999, cacheHits = 0, lastFrame, lastFloor;
  const idle = () => delay(0);
  function paint() {
    if (!dead && ready && frame) model.draw(frame, ceiling);
  }
  function repaint() {
    if (!raf && !dead && ready) raf = requestAnimationFrame(() => { raf = 0; paint(); });
  }
  function progress(title) {
    return ({done, total, failed, error, finished}) => {
      // 几何体通常占据主要下载量。材质开始时不让总进度倒退到零。
      const fraction = total ? done / total : 1;
      bar.max = 1;
      bar.value = title === '清单' ? 0 : title === '地形' ? .75 * fraction : .75 + .25 * fraction;
      retry.hidden = !(finished && failed);
      status.textContent = '正在加载 3D ' + title + ' ' + done + '/' + total +
        (failed ? ' · 缺失 ' + failed + ' · ' + error : '');
      if (title === '地形') {
        canvas.dataset.total = String(total);
        canvas.dataset.loaded = String(done);
        canvas.dataset.cached = String(cacheHits);
      }
    };
  }
  const batch = (title, items, load, concurrency) => loadBatch(items, {
    signal, load, concurrency, progress: progress(title),
  });
  const manifest = batch('清单', [id], async () => {
    const {data} = await client.read('manifest');
    if (dead) return;
    const sectors = sceneSectors(data);
    height.min = Math.floor(Math.max(-160, data.bounds.min[1]));
    height.max = Math.ceil(data.bounds.max[1])+1;
    height.value = height.max; height.oninput();
    catalog = data;
    terrain = batch('地形', sectors, async sector => {
      const block = await client.read('sector', {sector});
      if (dead) return;
      try {
        await model.upload(sector.id, block, data.materials, idle);
        if (block.local) cacheHits++;
      } catch (error) {
        model.drop(sector.id);
        throw error;
      }
    });
  });
  let terrain, textures, loading = false;
  async function start() {
    if (dead || loading || ready) return;
    loading = true;
    retry.hidden = true;
    try {
      if (!catalog && !await manifest()) return;
      if (!textures) {
        if (!await terrain()) return;
        // 材质以文件去重，只取场景实际使用的漫反射贴图。林地的树冠、地形不能因面数排名被丢弃。
        const files = new Map();
        for (const part of model.parts.values()) for (const {mat} of part.groups) {
          if (mat?.file && mat.hash) files.set(mat.file, mat.hash);
        }
        const root = 'data/model-quality/' + id + '/';
        textures = batch('材质', files, async ([file, hash]) => {
          const {bitmap} = await client.read('image', {path: root + file, hash});
          try { if (!dead) model.texture(file, bitmap); }
          finally { bitmap.close(); }
        }, 6);
      }
      if (!await textures() || dead) return;
      client.close();
      ready = true;
      paint();
      canvas.dataset.ready = '1';
      bar.hidden = true;
      controls.classList.remove('loading');
      status.textContent = 'Tarkov Loot Map · ' + model.parts.size + ' 区块 · 本地 ' + cacheHits;
    } catch (error) { if (!dead) fail(error); }
    finally { loading = false; }
  }
  function reset() {
    camera.yaw = 0; camera.pitch = .55;
    height.value = height.max;
    height.oninput();
    view.invalidate();
  }
  controls.querySelector('[data-reset]').onclick = reset;
  retry.onclick = start;
  height.oninput = () => {
    ceiling = +height.value >= +height.max ? 9999 : +height.value;
    controls.querySelector('[data-ceiling]').textContent = ceiling === 9999 ? '完整' : ceiling + ' m';
    repaint();
  };
  const scene = {
    canvas, camera, get frame() { return frame; },
    update(rect, floor) {
      if (!rect.width || !rect.height || dead) return;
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
      paint();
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
      canvas.style.transform = dx || dy ? 'translate3d('+dx+'px,'+dy+'px,0)' : '';
    },
    rotate(dx,dy) {
      camera.yaw += dx*.006;
      camera.pitch = clamp(camera.pitch+dy*.005,0,1.35);
      view.invalidate();
    },
    reset,
    close() {
      if (dead) return;
      dead = true;
      controller.abort();
      cancelAnimationFrame(raf);
      client.close();
      controls.querySelector('[data-reset]').onclick = retry.onclick = height.oninput = null;
      model.destroy();
      canvas.width = canvas.height = 0;
      canvas.remove();
      controls.hidden = true;
      controls.classList.remove('loading');
      catalog = terrain = textures = frame = null;
    },
  };
  canvas.addEventListener('webglcontextlost', () => { if (!dead) fail(Error('GPU 上下文已释放')); });
  controls.hidden = false;
  controls.classList.add('loading');
  bar.hidden = false;
  void start();
  return scene;
}
