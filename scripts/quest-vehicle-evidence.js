'use strict';
// 几何来自与客户端同版的低模区块，SHA 不一致时停止，避免把旧包围盒套在新街区。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createGround, rasterize, cell } = require('../renderer/common/atlas-ground');
const { terrainLeg } = require('../renderer/common/atlas-route');

function requiredSectors(manifest,scenes) {
  const roots=scenes.filter(g=>g.car);
  return manifest.sectors.filter(s=>s.materialIds.some(i=>/med_gazel_kuzov/i.test(manifest.materials[i].tex)) ||
    roots.some(({point:p})=>p.x>=s.bounds.min[0]-10 && p.x<=s.bounds.max[0]+10 &&
      p.z>=s.bounds.min[2]-10 && p.z<=s.bounds.max[2]+10));
}

function vehicles(dir, scenes) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  const grid = createGround(manifest.bounds);
  const bodies = [];
  const levels=scenes.filter(r=>r.car).map(({point:p})=>{
    const x=grid.x+Math.round((p.x-grid.x)/grid.step)*grid.step;
    const z=grid.z+Math.round((p.z-grid.z)/grid.step)*grid.step;
    return {p,grid:{x:x-9,z:z-9,step:1,w:19,h:19,floor:new Int16Array(361).fill(-32768),walls:new Uint8Array(361)}};
  });
  const car = i => /med_gazel_kuzov/i.test(manifest.materials[i].tex);
  for (const s of requiredSectors(manifest,scenes)) {
    const file = path.join(dir,s.id);
    const { meshes, sha256 } = JSON.parse(fs.readFileSync(file+'.json'));
    const data = fs.readFileSync(file+'.bin');
    assert.equal(sha256,s.sha256);
    assert.equal(createHash('sha256').update(data).digest('hex'),sha256);
    const buffer = data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
    for (const m of meshes) {
      m.width = m.indexComponentType === 'uint16' ? 2 : 4;
      if (!car(m.material)) continue;
      for (let i=0;i<m.instances;i++) {
        const box = [...new Float32Array(buffer,m.boundsOffset+24*i,6)];
        const mat = new Float32Array(buffer,m.matrixOffset+48*i,12);
        const axes = [0,1,2].map(j => [mat[j],mat[j+4],mat[j+8]]).filter(v => Math.abs(v[1]) < .25);
        if (axes.length !== 2 || box[4]-box[1] < 1) continue;
        const xyz = new Float32Array(buffer,m.positionOffset,m.vertices*3);
        const frame = axes.map(([a,,b]) => {
          const norm=Math.hypot(a,b), x=a/norm,z=b/norm;
          let min=Infinity,max=-Infinity;
          for(let j=0;j<xyz.length;j+=3) {
            const f = k => mat[k]*xyz[j]+mat[k+1]*xyz[j+1]+mat[k+2]*xyz[j+2]+mat[k+3];
            const v=x*f(0)+z*f(8);
            min=Math.min(min,v); max=Math.max(max,v);
          }
          return {x,z,mid:(min+max)/2,r:(max-min)/2};
        }).sort((a,b)=>a.r-b.r);
        if (frame[1].r<2 || frame[0].r<.75) continue;
        const cx=frame.reduce((v,u)=>v+u.mid*u.x,0),cz=frame.reduce((v,u)=>v+u.mid*u.z,0);
        const roots=scenes.filter(g=>g.car && Math.hypot(g.point.x-cx,g.point.z-cz)<2 && Math.abs(g.point.y-box[1])<1);
        if (roots.length!==1) continue;
        bodies.push({sector:s.id,sha256,box,frame,root:roots[0],center:{x:cx,y:(box[1]+box[4])/2,z:cz}});
      }
    }
    // 地下车库会遮掉游乐场的地表。只采车辆同层的三角形，保留真实地面和该层障碍物。
    for(const {p,grid:layer} of levels) {
      if(p.x<s.bounds.min[0]-10 || p.z<s.bounds.min[2]-10 || p.x>s.bounds.max[0]+10 || p.z>s.bounds.max[2]+10) continue;
      const selected=[];
      for(const m of meshes) {
        const boxes=new Float32Array(buffer,m.boundsOffset,m.instances*6);
        for(let i=0;i<m.instances;i++) {
          const [x,y,z,x1,y1,z1]=boxes.subarray(i*6,i*6+6);
          if(x>p.x+10 || x1<p.x-10 || z>p.z+10 || z1<p.z-10 || y>p.y+2 || y1<p.y-.8) continue;
          selected.push({...m,instances:1,boundsOffset:m.boundsOffset+i*24,matrixOffset:m.matrixOffset+i*48});
        }
      }
      rasterize(layer,buffer,selected,selected.map(m=>{
        const mat=manifest.materials[m.material];
        return {...mat,shader:mat.sh};
      }),p.y);
    }
  }
  return bodies.map(({frame,root,center,...source})=>{
    const grid=levels.find(l=>l.p===root.point).grid;
    const [side,length]=frame;
    const near=[];
    const walkable=(x,z)=>{
      const i=cell(grid,x,z);
      return i>=0 && !(grid.walls[i]&5) && Math.abs(grid.floor[i]/100-root.point.y)<.8;
    };
    const origin=cell(grid,center.x,center.z);
    // 从车辆两侧选取同高网格，要求可沿车外方向走离且连通到足够大的道路分量。
    for (let u=-4;u<=4;u++) for (let v=-4;v<=4;v++) {
      const i=origin+grid.w*v+u;
      const x=grid.x+(i%grid.w)*grid.step, z=grid.z+Math.floor(i/grid.w)*grid.step;
      const dx=x-center.x,dz=z-center.z;
      const across=dx*side.x+dz*side.z, along=dx*length.x+dz*length.z;
      const gap=Math.abs(across)-side.r;
      if (gap<.4 || gap>1.9 || Math.abs(along)>length.r-.35 || !walkable(x,z)) continue;
      const step=n=>({x:x+n*side.x*Math.sign(across),z:z+n*side.z*Math.sign(across)});
      const p={x,y:grid.floor[i]/100,z};
      if(![1,2].every(n=>walkable(step(n).x,step(n).z)) || !terrainLeg(grid,p,step(2))) continue;
      if(grid.islands.sizes[grid.islands.labels[i]]<25) continue;
      near.push({p,score:Math.hypot(gap,along)});
    }
    near.sort((a,b)=>a.score-b.score);
    return {center,approach:near[0]?.p,source:{...source,level:root.level,gameObject:root.gameObject,
      car:root.point,axis:[length.x,length.z],halfSize:[side.r,length.r]}};
  });
}
module.exports={vehicles,requiredSectors};
