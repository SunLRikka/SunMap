// 只在规划线程解码。每条扫描行可叠多层，按本段两端高度选层，保留楼板之间的空隙。
export function decodeWalkRows(buffer) {
  const raw = new Int16Array(buffer);
  const n = (raw.length-2)/5;
  if (raw[0]!==0x5355 || raw[1]!==40 || !Number.isInteger(n) || n<=0) throw Error('通行面数据无效');
  let x=0,z=0,y=0;
  for (let i=2; i<n+2; i++) {
    z += raw[i];
    x += raw[n+i];
    y += raw[3*n+i];
    if ((i>2 && raw[i]<0) || raw[2*n+i]<0 || Math.max(Math.abs(x),Math.abs(z),Math.abs(y))>32767) throw Error('通行面数据越界');
    raw[i]=z;
    raw[n+i]=x;
    raw[3*n+i]=y;
  }
  return {raw,n,step:raw[1]/100};
}

export async function loadWalkRows(key) {
  if (!/^[a-z][a-z-]+$/.test(key || '')) return null;
  const response = await fetch('app://data/navigation/'+key+'.gz');
  if (!response.ok) return null;
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return decodeWalkRows(await new Response(stream).arrayBuffer());
}

export function accessEdges(detail, names) {
  const result = [];
  for (const d of detail?.freeDoors || []) {
    if (d.edge) result.push({edge:d.edge, y:d.y, id:d.id, name:names?.[d.id] || d.room});
  }
  for (const l of detail?.locks || []) {
    if (l.abstractDoor?.edge) result.push({edge:l.abstractDoor.edge, ...l.position, key:l.key?.id, name:l.key?.name});
  }
  return result;
}

function nearestRow(raw, n, z) {
  let a=2,b=n+2;
  while (a<b) {
    const mid=(a+b)>>1;
    if (raw[mid]<z) a=mid+1;
    else b=mid;
  }
  return a;
}

export function floorGrid(rows, a, b) {
  if (!rows || !Number.isFinite(a.y) || !Number.isFinite(b.y) || Math.abs(a.y-b.y)>2.4) return null;
  const {raw,n,step}=rows;
  // 截取当前路段及周边通道，避免每次更新玩家位置都解开整张地图的所有楼层。
  const margin=40;
  const x0=Math.floor((Math.min(a.x,b.x)-margin)/step), z0=Math.floor((Math.min(a.z,b.z)-margin)/step);
  const w=Math.ceil((Math.max(a.x,b.x)+margin)/step)-x0+1;
  const h=Math.ceil((Math.max(a.z,b.z)+margin)/step)-z0+1;
  if (!(w*h<=1200000)) return null;
  const floor=new Int16Array(w*h).fill(-32768);
  const target=50*(a.y+b.y);
  let nearA=false,nearB=false;
  const ax=a.x/step,bx=b.x/step,az=a.z/step,bz=b.z/step;
  for (let i=nearestRow(raw,n,z0); i<n+2 && raw[i]<z0+h; i++) {
    const z=raw[i],start=raw[n+i],count=raw[2*n+i],y=raw[3*n+i],dy=raw[4*n+i];
    const lo=Math.max(x0,start),hi=Math.min(x0+w-1,start+count);
    if (hi<lo) continue;
    const slope=count ? dy/count : 0;
    for (let x=lo;x<=hi;x++) {
      const v=Math.round(y+(x-start)*slope);
      // 任务点常挂在台面或货架，允许落脚面低于标记，不可吸到头顶楼板。
      if (v<target-220 || v>target+130) continue;
      const k=(z-z0)*w+x-x0;
      if (Math.abs(v-target)<Math.abs(floor[k]-target)) floor[k]=v;
      if (!nearA && (x-ax)**2+(z-az)**2<=25 && Math.abs(v-a.y*100)<185) nearA=true;
      if (!nearB && (x-bx)**2+(z-bz)**2<=25 && Math.abs(v-b.y*100)<185) nearB=true;
    }
  }
  if (!nearA || !nearB) return null;
  return {w,h,x:x0*step,z:z0*step,step,floor,walls:new Uint8Array(w*h),indoor:true};
}

// 锁门没有携带钥匙的证据就按不通处理。危险区和跨层不能因门被抹掉。
export function restrictLocks(grid, edges, allowed) {
  for (const d of edges) {
    if (!d.key || allowed.some(p=>p.carriedKey===d.key && Math.hypot(p.x-d.x,p.z-d.z)<.05 && Math.abs(p.y-d.y)<.1)) continue;
    const [[x,z],[u,v]]=d.edge;
    const size=Math.ceil(Math.hypot(u-x,v-z)*3/grid.step);
    for (let i=0;i<=size;i++) {
      const a=Math.round((x+(u-x)*i/size-grid.x)/grid.step);
      const b=Math.round((z+(v-z)*i/size-grid.z)/grid.step);
      if (a<0 || a>=grid.w || b<0 || b>=grid.h) continue;
      const k=b*grid.w+a;
      if (Math.abs(grid.floor[k]/100-d.y)<1.8) grid.walls[k]|=1;
    }
  }
}

// 只有路线横穿有限长门洞才提示。沿门外走、穿过楼上的同坐标和靠近铰链都不算开门。
export function crossedDoors(path, doors) {
  const result=[], seen=new Set();
  if (!path?.length || !doors?.length) return result;
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z;
    if (!Number.isFinite(a.y) || !Number.isFinite(b.y)) continue;
    for (const d of doors) {
      if (!d.id || seen.has(d.id) || Math.abs(a.y-d.y)>1.8 || Math.abs(b.y-d.y)>1.8) continue;
      const [[x,z],[u,v]]=d.edge;
      if (Math.max(x,u)<Math.min(a.x,b.x) || Math.min(x,u)>Math.max(a.x,b.x) ||
          Math.max(z,v)<Math.min(a.z,b.z) || Math.min(z,v)>Math.max(a.z,b.z)) continue;
      const det=dx*(v-z)-dz*(u-x);
      if (Math.abs(det)<1e-6) continue;
      const t=((x-a.x)*(v-z)-(z-a.z)*(u-x))/det;
      const s=((x-a.x)*dz-(z-a.z)*dx)/det;
      if (t<=0 || t>1 || s<=0 || s>=1) continue;
      if (t===1) {
        const c=path[i+1];
        if (!c || ((c.x-b.x)*(v-z)-(c.z-b.z)*(u-x))*det<=0) continue;
      }
      seen.add(d.id);
      result.push({id:d.id,x:a.x+dx*t,z:a.z+dz*t,y:d.y,name:d.name || '未命名'});
    }
  }
  return result;
}
