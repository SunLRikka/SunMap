import { isRoutePoint } from './route-planner-contract.js';
import { customsCameraPassage } from './customs-camera-route.js';

// 中心区「塔科夫屠夫」：地面恰好叠在容器上。只用往返定位均能核实的银行楼梯和车库通道。
// 这里只记通行节点，不记录玩家轨迹。其他建筑、车库另一端及手选入口不套用这段路线。
const bankStairs = { x:50.52, y:24.93, z:150.19 };
const garageStairs = { x:49.64, y:15.81, z:151.50 };
const hall = { x:54.43, y:15.73, z:147.29 };
const corner = { x:73.10, y:15.45, z:138.57 };
const nearStairs = p => Math.hypot(p.x-bankStairs.x, p.z-bankStairs.z) < 4;
const inHall = p => p.y >= 14 && p.y <= 17.5 && p.x >= 68 && p.x <= 86 && p.z >= 90 && p.z <= 137;
const atGarageDoor = p => p.y >= 14 && p.y <= 17.5 && p.x >= 47 && p.x < 68 && p.z >= 140 && p.z <= 154;
const onStreet = p => p.y >= 23 && p.y <= 26 && Math.hypot(p.x-bankStairs.x, p.z-bankStairs.z) <= 90;
const inStairwell = p => nearStairs(p) && p.y > 17.5 && p.y < 23;

export function floorPassage(mapId, from, to) {
  if (from.entrancePoint || to.entrancePoint) return null;
  if (mapId === '56f40101d2720b2a4d8b45d6') return customsCameraPassage(from, to);
  if (mapId !== '653e6760052c01c1c805532f') return null;
  if (inHall(to) && (onStreet(from) || inStairwell(from))) {
    const here = nearStairs(from);
    return { label: here ? '沿楼梯下到车库' : '先到银行楼梯下车库',
      via: [...(here ? [] : [bankStairs]), garageStairs, hall, corner] };
  }
  if (inHall(to) && atGarageDoor(from)) {
    return { label:'沿车库通道前进', via:from.x < 53 ? [hall, corner] : [corner] };
  }
  if (onStreet(to) && (inHall(from) || inStairwell(from) || atGarageDoor(from))) {
    const here = nearStairs(from);
    return { label: here ? '沿楼梯上到地面' : '从车库楼梯上地面',
      via: here ? [bankStairs] : [...(inHall(from) ? [corner, hall] : []), garageStairs, bankStairs] };
  }
  return null;
}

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
  if (entrancePoint && door.source==='auto-lock' && door.locked===false && door.keyId)
    entrancePoint.carriedKey=door.keyId;
  return {...coords(p), ...(entrancePoint && {entrancePoint}), ...(p.passage && {passage:p.passage})};
}

export function viaEntrances(from,to) {
  const chain=[from,coords(from.entrancePoint),...(to.passage?.via || []),coords(to.entrancePoint),to].filter(Boolean);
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
  return entrancePoint ? {...stop,entrancePoint,passage:undefined} : stop;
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
