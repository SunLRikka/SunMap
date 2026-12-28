// 不展开实例，直接使用上游每实例 3×4 矩阵。相机和 SVG 叠层共用 atlas-math 的正交投影。
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec2 uv;
layout(location=2) in vec4 row0;
layout(location=3) in vec4 row1;
layout(location=4) in vec4 row2;
uniform vec3 center;
uniform vec2 right, down, extent, pitch;
uniform float ppm;
out vec3 world;
out vec2 texUV;
void main(){
  vec4 p = vec4(position,1.);
  world = vec3(dot(row0,p),dot(row1,p),dot(row2,p));
  vec3 d = world - center;
  float horizontal = dot(d.xz,down);
  float y = horizontal*pitch.x - d.y*ppm*pitch.y;
  float depth = -(horizontal/ppm*pitch.y + d.y*pitch.x);
  gl_Position = vec4(vec2(dot(d.xz,right),-y)*2./extent,depth/6000.,1.);
  texUV = uv;
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 world;
in vec2 texUV;
uniform vec3 tint;
uniform vec4 uvTransform;
uniform float ceiling, alphaCut;
uniform bool picking, textured;
uniform sampler2D surface;
out vec4 outColor;
void main(){
  // 游戏 x/z 投影翻转了屏幕纵轴。朝上的平地法线必须指向 +Y。
  vec3 n = normalize(cross(dFdy(world),dFdx(world)));
  if (world.y > ceiling) discard;
  vec4 texel = textured ? texture(surface,texUV*uvTransform.xy+uvTransform.zw) : vec4(tint,1.);
  if (texel.a < alphaCut) discard;
  if (picking) {
    float h = floor((world.y+1024.)*32.);
    outColor = vec4(floor(h/256.)/255.,mod(h,256.)/255.,0.,1.);
    return;
  }
  // 两面可见的树冠按朝光侧着色，地面保留背光坡面。正交相机不加远景灰雾。
  float sun = dot(n,normalize(vec3(.48,.82,-.38)));
  float light = .54 + .43 * (alphaCut > 0. ? abs(sun) : max(0.,sun)) + .12*abs(n.y);
  vec3 rgb = textured ? texel.rgb * tint : tint;
  outColor = vec4(clamp(rgb * light,0.,1.),1.);
}`;
export function checkedMesh(m, bytes) {
  const valid = (start, size, unit) => Number.isSafeInteger(start) && start >= 0 && start % unit === 0 &&
    Number.isSafeInteger(size) && size > 0 && start + size <= bytes;
  const width = m.indexComponentType === 'uint16' ? 2 : 4;
  if (![m.indices, m.vertices, m.instances].every(Number.isSafeInteger) ||
      !valid(m.positionOffset,m.vertices*12,4) || !valid(m.uvOffset,m.vertices*8,4) ||
      !valid(m.indexOffset,m.indices*width,width) || !valid(m.matrixOffset,m.instances*48,4)) throw Error('模型缓冲区越界');
  return width;
}

// WebGL 的元素索引需要独立缓冲。把复制和检查留给 Worker，避免阻塞视角移动。
export function packIndices(meshes, buffer) {
  let size = 0;
  for (const m of meshes) {
    m.width = checkedMesh(m, buffer.byteLength);
    m.start = size;
    size += Math.ceil(m.indices * m.width / 4) * 4;
  }
  if (size > buffer.byteLength * 2) throw Error('无效索引');
  const bytes = new Uint8Array(size);
  for (const m of meshes) {
    bytes.set(new Uint8Array(buffer, m.indexOffset, m.indices * m.width), m.start);
  }
  return bytes;
}

export function surfaceStyle(m) {
  const leaves = /speedtree|foliage/i.test(m?.shader) || /leaves|bush|pine_atlas|grass_dry/i.test(m?.tex);
  const clipped = leaves || m?.role === 'cutout';
  const alpha = clipped ? Math.min(.85, Math.max(.12, m?.cut ?? .35)) : 0;
  // SpeedTree 的树冠纹理依赖材质色，忽略绿色乘色会让林地偏红。
  const color = [0,1,2].map(i => Math.min(1.1, Math.max(.4, m?.color?.[i] ?? 1)));
  return { alpha, color, tint: swatch(m) };
}

function swatch(m) {
  const key = m?.tex || '';
  if (/forest|ground|grass|tree|bush|leaves|moss|terrain|pine|spruce|birch/i.test(key)) return [.36,.46,.32];
  if (/sand|soil|wood|bark|brick|earth|dirt/i.test(key)) return [.63,.51,.37];
  if (/water|lake/i.test(key)) return [.26,.49,.59];
  if (/asphalt|road|rubber/i.test(key)) return [.36,.39,.42];
  if (/roof|rust|red/i.test(key)) return [.63,.4,.32];
  if (/metal|pipe|glass|steel/i.test(key)) return [.42,.52,.57];
  return [.67,.67,.62].map((v,i) => v * (m?.color?.[i] || 1));
}
export function createModel(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'low-power' });
  if (!gl) throw Error('WebGL 2 不可用，请开启硬件加速');
  const program = gl.createProgram();
  function compile(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const reason = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error(reason);
    }
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  try {
    compile(gl.VERTEX_SHADER,vertex); compile(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  } catch (error) {
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }
  gl.useProgram(program);
  const uniform = Object.fromEntries('center right down extent pitch ppm ceiling tint alphaCut textured uvTransform picking'.split(' ').map(n=>[n,gl.getUniformLocation(program,n)]));
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.DITHER);
  const parts = new Map(), textures = new Map();
  let dead = false;
  function drop(key) {
    const entry = parts.get(key);
    if (!entry) return;
    for (const group of entry.groups) gl.deleteVertexArray(group.vao);
    gl.deleteBuffer(entry.vertices);
    gl.deleteBuffer(entry.indices);
    parts.delete(key);
  }
  async function upload(key, payload, materials, idle) {
    const { meshes, buffer } = payload;
    const bytes = payload.indexBytes;
    const entry = { vertices: gl.createBuffer(), indices: gl.createBuffer(), groups: [], ready: false };
    parts.set(key,entry);
    let since = performance.now();
    async function send(target, handle, src) {
      if (dead || !parts.has(key)) return;
      gl.bindVertexArray(null);
      gl.bindBuffer(target,handle);
      gl.bufferData(target,src.byteLength,gl.STATIC_DRAW);
      const step = 2 * 1024 * 1024;
      for (let start=0; start<src.byteLength; start+=step) {
        if (performance.now()-since >= 4) { await idle(); since=performance.now(); }
        if (dead || !parts.has(key)) return;
        gl.bindVertexArray(null);
        gl.bindBuffer(target,handle);
        gl.bufferSubData(target,start,src.subarray(start,start+step));
      }
    }
    await send(gl.ARRAY_BUFFER,entry.vertices,new Uint8Array(buffer));
    await send(gl.ELEMENT_ARRAY_BUFFER,entry.indices,bytes);
    for (let i=0;i<meshes.length;i++) {
      if (performance.now()-since >= 4) { await idle(); since=performance.now(); }
      if (dead || !parts.has(key)) return;
      const m = meshes[i], mat = materials[payload.materials[i]];
      if (mat?.role === 'decal') continue;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,entry.vertices);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,entry.indices);
      const attr = (loc, count, stride, start) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc,count,gl.FLOAT,false,stride,start);
        if (stride) gl.vertexAttribDivisor(loc,1);
      };
      attr(0,3,0,m.positionOffset); attr(1,2,0,m.uvOffset);
      for (let j=0;j<3;j++) attr(2+j,4,48,m.matrixOffset+16*j);
      entry.groups.push({ vao, mat, box:m.box, ...surfaceStyle(mat), count:m.indices, offset:m.start, type:m.width===2?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT, instances:m.instances });
    }
    if (dead) return;
    if (gl.getError() !== gl.NO_ERROR) throw Error("模型上传失败，请检查可用显存");
    entry.ready = true;
    gl.bindVertexArray(null);
  }
  function texture(file, bitmap) {
    if (dead) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.getError() !== gl.NO_ERROR) {
      gl.deleteTexture(tex);
      throw Error('贴图上传失败，请检查可用显存');
    }
    textures.set(file,tex);
  }
  function draw(f, ceiling, pick = null) {
    if (dead || !f || !canvas.width || !canvas.height) return;
    const { at, width, height, right, down, cp, sp, elevation, ppm } = f;
    gl.viewport(0,0,canvas.width,canvas.height);
    if (pick) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(pick.x,pick.y,1,1);
      gl.clearColor(0,0,0,1);
    } else gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(uniform.center,at.x,elevation,at.z);
    gl.uniform2fv(uniform.right,right); gl.uniform2fv(uniform.down,down);
    gl.uniform2f(uniform.extent,width,height);
    gl.uniform2f(uniform.pitch,cp,sp);
    gl.uniform1f(uniform.ppm,ppm);
    gl.uniform1f(uniform.ceiling,ceiling);
    gl.uniform1i(uniform.picking,!!pick);
    for (const part of parts.values()) {
      if (!part.ready) continue;
      for (const g of part.groups) {
        const b = g.box;
        if (b[1]>ceiling) continue;
        const x = (b[0]+b[3])/2-at.x, y = (b[1]+b[4])/2-elevation, z = (b[2]+b[5])/2-at.z;
        const rx = (b[3]-b[0])/2, ry = (b[4]-b[1])/2, rz = (b[5]-b[2])/2;
        if (Math.abs(right[0]*x+right[1]*z) > width/2+Math.abs(right[0])*rx+Math.abs(right[1])*rz ||
          Math.abs((down[0]*x+down[1]*z)*cp-y*ppm*sp) > height/2+(Math.abs(down[0])*rx+Math.abs(down[1])*rz)*cp+ry*ppm*sp) continue;
        const tex = textures.get(g.mat?.file);
        gl.uniform1i(uniform.textured,!!tex);
        gl.uniform1f(uniform.alphaCut, g.alpha);
        gl.uniform3fv(uniform.tint, tex ? g.color : g.tint);
        if (tex) {
          gl.bindTexture(gl.TEXTURE_2D,tex);
          gl.uniform4fv(uniform.uvTransform,g.mat.uv || [1,1,0,0]);
        }
        gl.bindVertexArray(g.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,g.count,g.type,g.offset,g.instances);
      }
    }
    gl.bindVertexArray(null);
    if (pick) {
      const pixel = new Uint8Array(4);
      gl.readPixels(pick.x,pick.y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      gl.disable(gl.SCISSOR_TEST);
      const value = pixel[0]*256+pixel[1];
      return value ? value/32 - 1024 : elevation;
    }
  }
  return { parts, drop, upload, texture, draw, destroy() {
    dead = true;
    for (const key of parts.keys()) drop(key);
    for (const t of textures.values()) gl.deleteTexture(t);
    textures.clear();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.useProgram(null);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } };
}
