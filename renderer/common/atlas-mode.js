import { checkAtlasSectors } from './atlas-offset.js';
import { atlasManager } from './atlas-manager.js';
import { mountScene } from './atlas-scene.js';
import { atlasId } from './atlas-math.js';
import { atlasLevels } from './atlas-floors.js';

// 3D 模式独立于已有的 2D 偏好。手动点过一次 3D 不会改变下次启动的默认值。
export function atlasMode(view, cfg, changed, refreshLegend, refreshFloors, maps) {
  const controls = document.querySelector('#atlas-controls');
  const notice = document.querySelector('#atlas-notice');
  let mode, current, sequence = 0, pointsClient, noticeTimer;
  function warn(text,action) {
    notice.onclick=action || null;
    notice.tabIndex=action ? 0 : -1;
    notice.setAttribute?.('role',action ? 'button' : 'status');
    notice.onkeydown=event=>{
      if (action && (event.key==='Enter' || event.key===' ')) { event.preventDefault(); action(); }
    };
    notice.hidden = false;
    notice.textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 9000);
  }
  const manager = maps && atlasManager(view,maps,warn,prepared=>show('3d',false,prepared));
  function leave() {
    manager?.cancelSwitch();
    sequence++;
    const hadLevels = !!view.atlasLevels;
    view.atlasLevels = null;
    if (view.satellite || hadLevels) {
      view.satellite?.close();
      view.satellite = null;
      view.setAtlasFloors();
      refreshFloors();
    }
    clearTimeout(noticeTimer);
    const scene = view.scene;
    view.scene = null;
    scene?.close();
    view.invalidate();
  }
  // 街区没有本地卫星瓦片。即使正在等动态导入、楼层缺图或网络失败，也不能透出 SVG。
  function select(next, remote = false) {
    mode = next;
    view.el.dataset.base = next;
    view.svg.style.visibility = next === '3d' || next === 'atlas2d' || (next === 'tiles' && (remote || !view.tiles)) ? 'hidden' : '';
    changed();
  }
  async function show(next, online = true, prepared = null) {
    if (next === '3d' && !prepared) return manager.request();
    const selected = view.atlasLevels?.selected;
    leave();
    const id = atlasId(view.detail);
    const token = sequence;
    const remote = next === 'atlas2d' || next === 'tiles' && id && online && cfg().atlasSatellite !== false;
    notice.hidden = true;
    select(next, remote);
    if (!id) return;
    const failed = error => {
      if (token !== sequence) return;
      leave();
      if (next === 'tiles') {
        select('tiles');
        warn((view.tiles ? '已使用本地卫星瓦片' : '卫星图未加载，点卫星图重试') + ' · ' + error.message);
      } else {
        select(view.tiles ? 'tiles' : 'svg');
        warn((next === 'atlas2d' ? '2D 分层图' : '3D') + '未加载 · ' + error.message);
      }
    };
    try {
      if (next === '3d' || next === 'atlas2d') {
        view.atlasLevels = atlasLevels(view, id, selected);
        refreshFloors();
      }
      if (next === '3d') {
        checkAtlasSectors(view.detail?.id, prepared.sectors);
        view.scene = mountScene(view,prepared,controls,failed);
        view.invalidate();
      } else if (remote) {
        const { mountSatellite } = await import('./atlas-satellite.js');
        if (sequence !== token) return;
        view.satellite = mountSatellite(view,id,failed,refreshFloors);
        view.invalidate();
      }
    } catch (err) { prepared?.dispose(); failed(err); }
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
  window.addEventListener('pagehide', () => { leave(); clearPoints(); });
  return {
    get mode() { return mode; }, show,
    prepare2D(next) {
      leave();
      select(next, next === 'tiles');
    },
    before(detail) {
      if (current !== detail.id) { leave(); clearPoints(); }
    },
    loaded(detail) {
      const isNew = current !== detail.id;
      current = detail.id;
      const can3D = !!atlasId(detail);
      const target = can3D && (isNew ? cfg().default3D : mode === '3d') ? '3d'
        : view.tiles || (view.renderMode === 'tiles' && can3D && cfg().atlasSatellite !== false) ? 'tiles' : 'svg';
      // 只有本地瓦片的地图也可以离线打开，明确选择卫星图后才联网。
      if (target === '3d' && !view.scene) {
        void show(view.tiles || view.renderMode === 'tiles' && cfg().atlasSatellite !== false ? 'tiles' : 'svg',view.renderMode === 'tiles');
        void manager.request(true);
      } else if (target !== '3d') void show(target, view.renderMode === 'tiles');
      manager?.paint();
      if (isNew) void points();
    },
    settings(patch) {
      if ('atlasSatellite' in patch && mode === 'tiles') void show(view.tiles || patch.atlasSatellite ? 'tiles' : 'svg');
      if ('atlasContainers' in patch) void points();
      if ('atlasSatellite' in patch) changed();
    },
  };
}
