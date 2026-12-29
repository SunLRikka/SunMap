import { isRoutePoint } from './route-planner-contract.js';

// 锚点是路段的途经点，不参与任务排序、编号或房间共享。
export function coords(p) {
  if (!isRoutePoint(p) || (p.y != null && !Number.isFinite(p.y))) return null;
  return Number.isFinite(p.y) ? {x:p.x,z:p.z,y:p.y} : {x:p.x,z:p.z};
}

export function routingPoint(p) {
  const entrancePoint=coords(p.entrancePoint);
  const door=p.entrancePoint;
  if (entrancePoint && door.portal && (door.source==='auto-spt-door' ||
      (door.source==='auto-lock' && door.locked===false))) entrancePoint.portal=door.portal;
  return {...coords(p), ...(entrancePoint && {entrancePoint})};
}

export function viaEntrances(from,to) {
  const chain=[from,coords(from.entrancePoint),coords(to.entrancePoint),to].filter(Boolean);
  return chain.filter((p,i)=>!i || p.x!==chain[i-1].x || p.z!==chain[i-1].z || p.y!==chain[i-1].y);
}

function key(stop) {
  const p=stop.original || stop;
  return 'sunmap:route-entrance:'+JSON.stringify([stop.spawnKey,p.x,p.y,p.z]);
}
export function localEntrance(stop,storage=globalThis) {
  if(!stop?.spawnKey) return null;
  try { return coords(JSON.parse(storage.localStorage.getItem(key(stop)))); }
  catch { return null; }
}
export function withEntrance(stop,storage=globalThis) {
  const entrancePoint=localEntrance(stop,storage);
  return entrancePoint ? {...stop,entrancePoint} : stop;
}

export function bindEntrancePicker(view,button,clear,next,refresh,notice) {
  let picking=null;
  function render() {
    const target=next();
    if (picking && target?.spawnKey!==picking.spawnKey) view.cancelRouteStartPick('target-change');
    const saved=localEntrance(target);
    button.textContent=picking?'点门口 · 取消选取':saved?'重选入口':'设置入口';
    clear.hidden=!saved || !!picking;
  }
  function save(target,point) {
    picking=null;
    if (!target || target.spawnKey!==next()?.spawnKey) return render();
    if (setEntrance(target,point)) {
      refresh();
      notice(point?'已记录本机入口 · 仅用于避障折线':'已清除本机入口');
    } else notice('入口保存失败');
    render();
  }
  button.onclick=()=>{
    if (picking) return view.cancelRouteStartPick('cancel');
    const target=next();
    if (!target) return;
    if (!view.beginRouteStartPick(point=>save(target,point),()=>{
      picking=null;
      render();
    },true)) return notice('请先退出绘图模式');
    picking=target;
    render();
    notice('请在地图上单击下一站的入口位置，Esc 取消');
  };
  clear.onclick=()=>save(next(),null);
  return render;
}
export function setEntrance(stop,point,storage=globalThis) {
  if(!stop?.spawnKey || !isRoutePoint(stop) || (point!==null && !coords(point))) return false;
  try {
    if(point===null) storage.localStorage.removeItem(key(stop));
    else storage.localStorage.setItem(key(stop),JSON.stringify(coords(point)));
    return true;
  } catch { return false; }
}
