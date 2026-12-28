import { atlasId } from './atlas-math.js';

// 3D 模式独立于已有的 2D 偏好。手动点过一次 3D 不会改变下次启动的默认值。
export function atlasMode(view, cfg, changed, refreshLegend, refreshFloors) {
  const controls = document.querySelector('#atlas-controls');
  const notice = document.querySelector('#atlas-notice');
  let mode, current, model, sequence = 0, pointsClient, noticeTimer;
  function warn(text) {
    notice.hidden = false;
    notice.textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 9000);
  }
  function leave(force = false) {
    sequence++;
    if (view.satellite) {
      view.satellite.close();
      view.satellite = null;
      view.setAtlasFloors();
      refreshFloors();
    }
    view.scene = null;
    if (force || !cfg().keep3D) { model?.close(); model = null; }
    else model?.park(true);
    view.svg.style.visibility = '';
    view.invalidate();
  }
  async function show(next, online = true) {
    leave();
    const id = atlasId(view.detail);
    const token = sequence;
    mode = next;
    notice.hidden = true;
    changed();
    if (!id) return;
    const failed = error => {
      if (token !== sequence) return;
      leave(true);
      mode = view.tiles ? 'tiles' : 'svg';
      warn('已回到本地底图 · ' + error.message);
      changed();
    };
    try {
      if (next === '3d') {
        if (model) model.park(false);
        else {
          const { mountScene } = await import('./atlas-scene.js');
          if (sequence !== token) return;
          model = mountScene(view,id,controls,err => {
            if (view.scene === model) {
              leave(true); mode = view.tiles ? 'tiles' : 'svg';
              warn('3D 未加载，已回到本地底图 · ' + err.message);
              changed();
            } else { model?.close(); model = null; }
          });
        }
        view.scene = model;
        model.configure(cfg());
        view.svg.style.visibility = 'hidden';
        view.invalidate();
      } else if (next === 'tiles' && online && cfg().atlasSatellite !== false) {
        const { mountSatellite } = await import('./atlas-satellite.js');
        if (sequence !== token) return;
        view.satellite = mountSatellite(view,id,failed,refreshFloors);
        view.invalidate();
      }
    } catch (err) { failed(err); }
  }
  function clearPoints() {
    pointsClient?.close(); pointsClient = null;
    if (view.atlasContainers?.length) {
      view.atlasContainers = []; view.markerCache = null; view.invalidate(); refreshLegend();
    }
  }
  async function points() {
    clearPoints();
    const detail = view.detail, id = atlasId(detail);
    if (!id || !cfg().atlasContainers) return;
    const { atlasClient } = await import('./atlas-client.js');
    if (detail !== view.detail || !cfg().atlasContainers || pointsClient) return;
    const client = pointsClient = atlasClient(id);
    try {
      const { data } = await client.read('containers');
      if (client !== pointsClient || detail !== view.detail) return;
      const known = (detail.lootContainers || []).map(c => c.position).filter(Boolean);
      view.atlasContainers = data.filter(p => !known.some(k =>
        Math.abs(k.x-p.x)<.75 && Math.abs(k.z-p.z)<.75 && Math.abs(k.y-p.y)<1));
      view.markerCache = null;
      view.invalidate(); refreshLegend();
    } catch (err) { if (client === pointsClient) warn('补充点位未加载 · ' + err.message); }
    finally { client.close(); if (pointsClient === client) pointsClient = null; }
  }
  window.addEventListener('keydown',e => {
    if (!view.scene || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        e.target.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return;
    if (e.code === 'KeyR') view.scene.reset();
  });
  window.addEventListener('pagehide', () => { leave(true); clearPoints(); });
  return {
    get mode() { return mode; }, show,
    prepare2D(next) {
      leave();
      mode = next;
      changed();
    },
    before(detail) {
      if (current !== detail.id) { leave(true); clearPoints(); }
    },
    loaded(detail) {
      const isNew = current !== detail.id;
      current = detail.id;
      const can3D = !!atlasId(detail);
      const target = can3D && (isNew ? cfg().default3D : mode === '3d') ? '3d'
        : view.tiles || (view.renderMode === 'tiles' && can3D && cfg().atlasSatellite !== false) ? 'tiles' : 'svg';
      // 只有本地瓦片的地图也可以离线打开，明确选择卫星图后才联网。
      void show(target, view.renderMode === 'tiles');
      if (isNew) void points();
    },
    settings(patch) {
      if ('keep3D' in patch && !patch.keep3D && !view.scene) { model?.close(); model = null; }
      if ('whole3D' in patch) model?.configure(cfg());
      if ('atlasSatellite' in patch && mode === 'tiles') void show(view.tiles || patch.atlasSatellite ? 'tiles' : 'svg');
      if ('atlasContainers' in patch) void points();
      if ('atlasSatellite' in patch) changed();
    },
  };
}
