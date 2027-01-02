// 只由已校验的低模三角形构建。厘米高程与阻挡位都是派生缓存，绝不作为实测坐标回写。
const missing = -32768;
export function createGround(bounds) {
  const [x,,z] = bounds.min, [x1,,z1] = bounds.max;
  const span = Math.max(x1-x,z1-z);
  if (!(span > 0 && span <= 12000 && x1 > x && z1 > z)) throw Error('地形范围异常');
  const step = Math.max(span > 800 ? 1 : .5, span / 2048);
  const w = Math.ceil((x1-x)/step)+1, h = Math.ceil((z1-z)/step)+1;
  return { x,z,step,w,h, floor:new Int16Array(w*h).fill(missing), walls:new Uint8Array(w*h) };
}

export function rasterize(grid, buffer, meshes, materials, layerY = null) {
  const { w,h,step,floor,walls } = grid;
  for (let k=0; k<meshes.length; k++) {
    const m = meshes[k], mat = materials[k];
    if (!mat || mat.role === 'decal' || /foliage|speedtree|leaves|bush|grass|water|glass|roof|ceiling/i.test(mat.shader+' '+mat.tex)) continue;
    const ground = mat.shader === 'terrain';
    const xyz = new Float32Array(buffer,m.positionOffset,m.vertices*3);
    const idx = new (m.width===2 ? Uint16Array : Uint32Array)(buffer,m.indexOffset,m.indices);
    const matrices = new Float32Array(buffer,m.matrixOffset,m.instances*12);
    const boxes = new Float32Array(buffer,m.boundsOffset,m.instances*6);
    const pts = new Float32Array(xyz.length);
    for (let a=0,b=0;a<matrices.length;a+=12,b+=6) {
      if (!ground && Math.max(boxes[b+3]-boxes[b],boxes[b+5]-boxes[b+2]) < step) continue;
      for (let i=0;i<xyz.length;i+=3) {
        const x=xyz[i], y=xyz[i+1], z=xyz[i+2];
        for (let j=0;j<3;j++) {
          const n=a+j*4;
          pts[i+j]=x*matrices[n]+y*matrices[n+1]+z*matrices[n+2]+matrices[n+3];
        }
        pts[i]=(pts[i]-grid.x)/step;
        pts[i+2]=(pts[i+2]-grid.z)/step;
      }
      for (let i=0;i+2<idx.length;i+=3) {
        const p=idx[i]*3,q=idx[i+1]*3,r=idx[i+2]*3;
        const x=pts[p],y=pts[p+1],z=pts[p+2];
        const dx=pts[q]-x, dy=pts[q+1]-y, dz=pts[q+2]-z;
        const ex=pts[r]-x, ey=pts[r+1]-y, ez=pts[r+2]-z;
        if (layerY != null && (y+Math.max(0,dy,ey)<layerY-.8 || y+Math.min(0,dy,ey)>layerY+2)) continue;
        const det=dx*ez-ex*dz;
        // 近垂直面不会覆盖栅格中心。按最长投影边采样，墙和悬崖也要参与避障。
        if (!ground && Math.max(0,dy,ey)-Math.min(0,dy,ey)>1.25 &&
            Math.abs(det)*step < .3*Math.hypot(dy*ez-ey*dz,dx*ey-ex*dy)) {
          const n=Math.min(4096,Math.ceil(Math.max(Math.abs(dx),Math.abs(ex),Math.abs(dz),Math.abs(ez))*1.5));
          for (let t=0;t<n;t++) {
            const u=Math.round(x+dx*t/n), v=Math.round(z+dz*t/n);
            const s=Math.round(x+ex*t/n), l=Math.round(z+ez*t/n);
            if(u>=0 && v>=0 && u<w && v<h) walls[v*w+u]|=1;
            if(s>=0 && l>=0 && s<w && l<h) walls[l*w+s]|=1;
          }
        }
        if (Math.abs(det) < (ground ? .0001 : .02)) continue;
        const left=Math.max(0,Math.ceil(x+Math.min(0,dx,ex))), right=Math.min(w-1,Math.floor(x+Math.max(0,dx,ex)));
        const top=Math.max(0,Math.ceil(z+Math.min(0,dz,ez))), bottom=Math.min(h-1,Math.floor(z+Math.max(0,dz,ez)));
        for(let v=top;v<=bottom;v++) for(let u=left;u<=right;u++) {
          const l=((u-x)*ez-(v-z)*ex)/det, m=((v-z)*dx-(u-x)*dz)/det;
          if(l < -1e-5 || m < -1e-5 || l+m>1.00001) continue;
          const j=v*w+u, value=Math.round((y+l*dy+m*ey)*100);
          if (layerY != null && Math.abs(value-layerY*100)>35) continue;
          if (value<=missing || value>32767) continue;
          // 场景地表优先；室内仅保留下层表面，避免把屋顶当道路。
          if (floor[j]===missing || (ground ? !(walls[j]&2) || value>floor[j] : !(walls[j]&2) && value<floor[j])) {
            floor[j]=value;
          }
          if (ground) walls[j]|=2;
        }
      }
    }
  }
}

export function cell(g,x,z) {
  const u=Math.round((x-g.x)/g.step), v=Math.round((z-g.z)/g.step);
  return u>=0 && u<g.w && v>=0 && v<g.h ? v*g.w+u : -1;
}

export function groundHeight(g,x,z,hint) {
  if (!g) return hint;
  const i=cell(g,x,z);
  if (i<0 || g.floor[i]===missing) return hint;
  const y=g.floor[i]/100;
  // 明确位于其他楼层的任务点保留原高度。
  return !(g.walls[i]&2) && Number.isFinite(hint) && Math.abs(hint-y)>2.5 ? hint : y;
}

export function drape(g, outline, y) {
  if (!g) return outline;
  const points=[];
  for (let i=0;i<outline.length;i++) {
    const [x,z]=outline[i], [a,b]=outline[(i+1)%outline.length];
    const n=Math.min(256, Math.max(1, Math.ceil(Math.hypot(a-x,b-z)/Math.max(1,g.step))));
    for(let j=0;j<n;j++) {
      const u=x+(a-x)*j/n, v=z+(b-z)*j/n;
      points.push([u,v,groundHeight(g,u,v,y)]);
    }
  }
  return points;
}

export function encodeGround(g) {
  const header = new Float64Array([1,g.x,g.z,g.step,g.w,g.h]);
  return new Blob([header,g.floor,g.walls]);
}
export async function decodeGround(blob, verify) {
  if (!blob || blob.size < 48 || blob.size > 48 + 2049*2049*3) return null;
  const buf=await blob.arrayBuffer(), [version,x,z,step,w,h]=new Float64Array(buf,0,6);
  if (version!==1 || ![x,z,step].every(Number.isFinite) || !(step>0) ||
      ![w,h].every(v=>Number.isInteger(v) && v>0 && v<=2049) || 48+w*h*3!==buf.byteLength) return null;
  if (verify && !await verify(buf)) return null;
  return {x,z,step,w,h,floor:new Int16Array(buf,48,w*h),walls:new Uint8Array(buf,48+2*w*h,w*h)};
}

// 派生地形同时取决于几何、材质分类和栅格化方式。调整 rasterize 时同步更新版本。
export async function groundSource(manifest, digest) {
  return 'v1/' + await digest(new TextEncoder().encode(JSON.stringify(manifest)));
}

export async function restoreGround(meta, blob, source, digest) {
  if (!source || meta?.source !== source || !meta.checksum || meta.size !== blob?.size) return null;
  return decodeGround(blob, async bytes => await digest(bytes) === meta.checksum);
}
