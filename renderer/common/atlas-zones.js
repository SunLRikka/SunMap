// 同一张地形遮罩先画低透明度 BOSS 范围，再画任务，防止两层互相清空。
export function bossGroundZone(area, color) {
  return {outline:area.map(p=>[p.x,p.z]),color,opacity:.055,border:.62,dashed:true};
}

export function drawZone(ctx,{x,z,step},{outline,color,opacity,border,dashed}) {
  ctx.beginPath();
  for(const [a,b] of outline) ctx.lineTo((a-x)/step+.5,(b-z)/step+.5);
  ctx.closePath();
  ctx.fillStyle=ctx.strokeStyle=color;
  ctx.globalAlpha=opacity;
  ctx.fill();
  ctx.setLineDash(dashed ? [Math.max(2,5/step),Math.max(2,4/step)] : []);
  ctx.globalAlpha=border ?? Math.min(.95,opacity*3);
  ctx.stroke();
}

export function zoneMask(gl,uniform) {
  let mask, heights, signature='[]';
  function bind(unit,tex,filter) {
    gl.activeTexture(unit);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  function update(grid,zones) {
    const key=JSON.stringify(zones);
    if(key===signature) return false;
    signature=key;
    gl.uniform1i(uniform.hasZones,!!zones.length);
    if(!zones.length) return true;
    const {x,z,w,h,step}=grid;
    const canvas=new OffscreenCanvas(w,h), ctx=canvas.getContext('2d');
    for(const zone of zones) drawZone(ctx,grid,zone);
    if(!heights) {
      heights=gl.createTexture();
      mask=gl.createTexture();
      bind(gl.TEXTURE2,heights,gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,w,h,0,gl.RED,gl.FLOAT,Float32Array.from(grid.floor,n=>n/100));
      gl.uniform1i(uniform.heights,2);
      gl.uniform1i(uniform.zones,1);
      gl.uniform4f(uniform.area,x-step/2,z-step/2,step*w,step*h);
    }
    bind(gl.TEXTURE1,mask,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.activeTexture(gl.TEXTURE0);
    return true;
  }
  return {update, close() { if(mask) { gl.deleteTexture(mask); gl.deleteTexture(heights); } }};
}
