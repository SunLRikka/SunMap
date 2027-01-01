import { cell, createGround, groundHeight } from './atlas-ground.js';
import { coords, viaEntrances } from './route-entrance.js';
import { crossedDoors, floorGrid, restrictLocks } from './indoor-route.js';

// 进屋和离屋都经过入口。低模封住窄门时保留已求得的绕行段，整段标灰且不冒充已确认里程。
export function terrainRoute(grid,hazards,points,rows=null,doors=[]) {
  const stops=points.flatMap(p=>[p,coords(p.entrancePoint),...(p.passage?.via || [])].filter(Boolean));
  // 不在地形缓存里永久开洞，切换钥匙、入口或战局时重新求证。
  const base = grid && { ...grid, walls:grid.walls.slice(), islands:null };
  const g=routeGrid(base,hazards,stops);
  if (grid) for (const p of points) verifyDoorCell(g,p.entrancePoint);
  const allowed=points.map(p=>p.entrancePoint).filter(p=>p?.carriedKey && !p.locked);
  if (g && !g.flat) restrictLocks(g,doors,allowed);
  let sampled=false;
  function segment(a,b) {
    const local=floorGrid(rows,a,b);
    if (!local) return terrainLeg(g,a,b);
    sampled=true;
    routeGrid(local,hazards,[a,b]);
    restrictLocks(local,doors,allowed);
    // 有同层数据但两点不连通时保留灰线，不让地面投影穿过楼板或上锁房间。
    return terrainLeg(local,a,b);
  }
  const uncertain={};
  const legs=points.slice(1).map((to,i)=>{
    const chain=viaEntrances(points[i],to);
    // 海关厂房的折返梯每段只升约 1.35 米。单层栅格会把重叠的各段吸到同一层。
    if(to.passage?.source==='customs-camera') {
      uncertain[i]=chain;
      return null;
    }
    if(chain.length<=2) return segment(points[i],to);
    // 单层栅格无法证明上下楼可通行，保留实测转折点并标灰。
    let complete=!to.passage;
    const path=[chain[0]];
    for(let j=1;j<chain.length;j++) {
      const crossing=to.passage && Math.abs(chain[j-1].y-chain[j].y)>3;
      const pathPart=!crossing && segment(chain[j-1],chain[j]);
      if(pathPart) path.push(...pathPart.slice(1));
      else { complete=false; path.push(chain[j]); }
    }
    if(complete) return path;
    uncertain[i]=path;
    return null;
  });
  const crossings=legs.map(path=>crossedDoors(path,doors));
  return {terrain:!!grid || sampled,sampled,legs,uncertain,crossings};
}

// 低模可能把窄门封成一格墙。只放通有场景组件、同层且门两侧都有连续落脚面的这一格。
// 危险区、缺高程、厚墙和跨楼层仍保留灰线。正面方向来自 Unity 世界旋转。
export function verifyDoorCell(g, door) {
  const p=door?.portal;
  if (!g || g.flat || !Number.isFinite(p?.yaw) || !Number.isInteger(p.level) ||
      !Number.isInteger(p.componentId) || !Number.isFinite(door.y) || door.locked) return false;
  const i=cell(g,door.x,door.z);
  if (i<0 || (g.walls[i]&5)!==1 || g.floor[i]===-32768) return false;
  const alongX=Math.abs(Math.sin(p.yaw*Math.PI/180))>Math.SQRT1_2;
  if (alongX && (i%g.w===0 || i%g.w===g.w-1)) return false;
  const stride=alongX ? 1 : g.w;
  for (const n of [i-stride,i+stride]) {
    if (n<0 || n>=g.floor.length || g.floor[n]===-32768 || g.walls[n]&5 ||
        Math.abs(g.floor[n]-door.y*100)>125 || Math.abs(g.floor[n]-g.floor[i])>Math.max(45,g.step*85)) return false;
  }
  g.walls[i]&=~1;
  g.islands=null;
  return true;
}

// 栅格只用来连接已知目标，任务编号和原始坐标始终由调用方保管。
export function routeGrid(grid, hazards, points) {
  const polygons = (hazards || []).map(h => h.outline).filter(p => p?.length>=3);
  if (!grid) {
    if (!polygons.length) return null;
    const xs=points.map(p=>p.x), zs=points.map(p=>p.z);
    grid=createGround({min:[Math.min(...xs)-100,0,Math.min(...zs)-100],max:[Math.max(...xs)+100,0,Math.max(...zs)+100]});
    grid.floor.fill(0);
    grid.flat=true;
  }
  // 扫描线填充危险区；没有轮廓的点不能臆造危险半径。
  const {w,h,step,walls}=grid;
  for(const poly of polygons) {
    for(let v=0;v<h;v++) {
      const z=grid.z+v*step, xs=[];
      for(let i=0;i<poly.length;i++) {
        const a=poly[i],b=poly[(i+1)%poly.length];
        if((a.z>z)!==(b.z>z)) xs.push((a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z)-grid.x)/step);
      }
      xs.sort((a,b)=>a-b);
      for(let j=1;j<xs.length;j+=2) for(let u=Math.max(0,Math.ceil(xs[j-1]));u<=Math.min(w-1,xs[j]);u++) walls[v*w+u]|=4;
    }
  }
  return grid;
}

// 记录相通区域，防止把目标贴到孤立的箱顶、山壁或死角再耗尽整个搜索预算。
function islands(g) {
  if(g.islands) return g.islands;
  const {floor,walls,w,step}=g, n=floor.length;
  const labels=new Uint32Array(n), sizes=[0], queue=new Uint32Array(n);
  const climb=Math.max(45,step*85);
  for(let i=0;i<n;i++) {
    if(labels[i] || walls[i]&5 || floor[i]===-32768) continue;
    const id=sizes.length;
    let count=1;
    queue[0]=i;
    labels[i]=id;
    for(let j=0;j<count;j++) {
      const k=queue[j];
      for(let t=0;t<4;t++) {
        if((t===0 && k%w===0) || (t===1 && k%w===w-1)) continue;
        const l=k+(t===0?-1:t===1?1:t===2?-w:w);
        if(l<0 || l>=n || labels[l] || walls[l]&5 || floor[l]===-32768 || Math.abs(floor[k]-floor[l])>climb) continue;
        labels[l]=id;
        queue[count++]=l;
      }
    }
    sizes.push(count);
  }
  return g.islands={labels,sizes};
}

export function terrainLeg(g,a,b,limit=180000) {
  if (!g) return null;
  const {w,h,floor,walls,step}=g;
  const {labels,sizes}=islands(g);
  const valid=i=>i>=0 && i<w*h && floor[i]!==-32768 && !(walls[i]&5);
  // 任务常落在货架、箱子或门洞上。只在终点附近找同高度的落脚格，不跨越危险区。
  function approach(p) {
    const origin=cell(g,p.x,p.z);
    if (origin<0 || (walls[origin]&4)) return -1;
    if (valid(origin)) {
      if (!g.flat && Number.isFinite(p.y) && Math.abs(p.y-floor[origin]/100)>3) return -1;
      return origin;
    }
    const radius=Math.ceil((g.indoor ? 1.6 : 3)/step);
    let best=-1, distance=Infinity;
    for(let v=-radius;v<=radius;v++) for(let u=-radius;u<=radius;u++) {
      const k=origin+v*w+u, dist=u*u+v*v;
      if (dist>radius*radius || origin%w+u<0 || origin%w+u>=w || !valid(k)) continue;
      if (!g.flat && Number.isFinite(p.y) && Math.abs(p.y-floor[k]/100)>(g.indoor ? 1.85 : 3)) continue;
      const length=Math.max(Math.abs(u),Math.abs(v));
      let unsafe=false;
      for (let j=1;j<length;j++) {
        if (walls[origin+Math.round(v*j/length)*w+Math.round(u*j/length)]&(g.indoor ? 5 : 4)) { unsafe=true; break; }
      }
      if(unsafe) continue;
      const score=dist + (sizes[labels[k]]<25 ? radius*radius : 0);
      if(score<distance) { best=k; distance=score; }
    }
    return best;
  }
  const start=approach(a), end=approach(b);
  if (start<0 || end<0 || labels[start]!==labels[end]) return null;
  const pass=(i,j)=>valid(j) && Math.abs(floor[j]-floor[i])<=Math.max(45,step*85);
  const goalX=end%w, goalZ=Math.floor(end/w);
  // 路径只用于参考。加权启发式优先朝目标推进，封闭已展开的格，避免大图反复入队。
  const prev=new Map(), cost=new Map([[start,0]]), heap=[], closed=new Set();
  function push(i,d) {
    const score=d+1.4*Math.hypot(goalX-i%w,goalZ-Math.floor(i/w));
    let j=heap.length;
    while(j>0 && heap[(j-1)>>1].score>score) {
      heap[j]=heap[(j-1)>>1]; j=(j-1)>>1;
    }
    heap[j]={i,d,score};
  }
  function pop() {
    const result=heap[0], last=heap.pop();
    if (!heap.length) return result;
    let i=0;
    while(i*2+1<heap.length) {
      let j=i*2+1;
      if (j+1<heap.length && heap[j+1].score<heap[j].score) j++;
      if (heap[j].score>=last.score) break;
      heap[i]=heap[j]; i=j;
    }
    heap[i]=last;
    return result;
  }
  push(start,0);
  while(heap.length && limit-->0) {
    const {i,d}=pop();
    if(cost.get(i)!==d || closed.has(i)) continue;
    closed.add(i);
    if(i===end) {
      const nodes=[];
      for(let k=end;k!==start;k=prev.get(k)) nodes.push(k);
      const path=[a];
      if (cell(g,a.x,a.z)!==start) nodes.push(start);
      for(let n=nodes.length-1;n>=0;n--) {
        if (n===0 && end===cell(g,b.x,b.z)) break;
        const k=nodes[n];
        if (k-prev.get(k)===nodes[n-1]-k && (g.flat || n%4)) continue;
        const x=g.x+(k%w)*step,z=g.z+Math.floor(k/w)*step;
        path.push({x,z,y:g.flat ? undefined : groundHeight(g,x,z)});
      }
      path.push(b);
      return path;
    }
    for(let v=-1;v<=1;v++) for(let u=-1;u<=1;u++) {
      if ((!u && !v) || i%w+u<0 || i%w+u>=w) continue;
      const j=i+v*w+u;
      if (closed.has(j) || !pass(i,j) || (u && v && (!pass(i,i+u) || !pass(i,i+v*w)))) continue;
      const slope=Math.abs(floor[j]-floor[i])/(100*step);
      const next=d+(u && v ? Math.SQRT2 : 1)+2*slope*slope;
      if(next>=(cost.get(j)??Infinity)) continue;
      prev.set(j,i); cost.set(j,next); push(j,next);
    }
  }
  return null;
}
