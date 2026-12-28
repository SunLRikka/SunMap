// 视锥测试按包围盒在各轴上的投影半径保守剔除。跨区块的大模型不能只看区块中心。
export function visibleScale(f,b,ceiling) {
  if (b[1]>ceiling) return 0;
  const {at,elevation,ppm,right,down,cp,sp,width,height,focal}=f;
  const x=(b[0]+b[3])/2-at.x, y=(b[1]+b[4])/2-elevation, z=(b[2]+b[5])/2-at.z;
  const rx=(b[3]-b[0])/2, ry=(b[4]-b[1])/2, rz=(b[5]-b[2])/2;
  const h=down[0]*x+down[1]*z, rh=Math.abs(down[0])*rx+Math.abs(down[1])*rz;
  let extent=1, scale=ppm;
  if (focal) {
    const depth=-h*sp-y*cp, r=rh*sp+ry*Math.abs(cp);
    if(depth+r<f.near || depth-r>f.far) return 0;
    extent=(depth+r)/focal;
    scale=focal/Math.max(f.near,depth-r);
  }
  if (Math.abs(right[0]*x+right[1]*z)>width/2*extent+Math.abs(right[0])*rx+Math.abs(right[1])*rz ||
      Math.abs(h*cp-y*ppm*sp)>height/2*extent+rh*Math.abs(cp)+ry*ppm*sp) return 0;
  return scale;
}

// 远景移动时复用同一批顶点、矩阵、贴图，仅简化细碎植被的索引。地形与建筑不动，避免拼缝。
export function previewIndices(meshes, buffer, full, materials) {
  let size=full.byteLength;
  const extra=[];
  for (let i=0;i<meshes.length;i++) {
    const m=meshes[i],mat=materials[i];
    if(m.indices<240 || !/speedtree|foliage|leaves|bush|pine_atlas|grass/i.test(mat?.shader+' '+mat?.tex)) continue;
    const indices=new (m.width===2 ? Uint16Array:Uint32Array)(buffer,m.indexOffset,m.indices);
    const v=new Float32Array(buffer,m.positionOffset,m.vertices*3);
    const remap=new Uint32Array(m.vertices), cells=new Map();
    const scale=Math.max(1,m.span/16);
    for(let j=0;j<m.vertices;j++) {
      const key=Math.round(v[3*j]/scale)+4096*(Math.round(v[3*j+1]/scale)+4096*Math.round(v[3*j+2]/scale));
      if(!cells.has(key)) cells.set(key,j);
      remap[j]=cells.get(key);
    }
    const small=new indices.constructor(indices.length);
    let n=0;
    for(let k=0;k<indices.length;k+=3) {
      const a=remap[indices[k]],b=remap[indices[k+1]],c=remap[indices[k+2]];
      if(a===b || b===c || a===c) continue;
      small[n++]=a; small[n++]=b; small[n++]=c;
    }
    if (n>indices.length*.8) continue;
    m.previewStart=size;
    m.previewCount=n;
    extra.push([size,new Uint8Array(small.buffer,0,n*m.width)]);
    size+=Math.ceil(n*m.width/4)*4;
  }
  if(size===full.byteLength) return full;
  const result=new Uint8Array(size);
  result.set(full);
  for(const [offset,bytes] of extra) result.set(bytes,offset);
  return result;
}
