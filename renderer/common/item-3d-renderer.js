// 只接受本机转换器输出的静态三角网格和内嵌贴图。没有材质脚本或外部资源引用。
export function parseItemModel(bytes) {
  const fail = () => { throw Error('无效的物品模型'); };
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 16 * 1024 * 1024 || bytes.byteLength < 28 ||
      bytes.byteOffset % 4 || bytes.byteLength % 4) fail();
  const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const floats = new Float32Array(bytes.buffer, bytes.byteOffset, words.length);
  const [magic, imageCount, meshCount] = words;
  const bounds = floats.slice(3, 7);
  if (magic !== 0x44334d53 || !imageCount || imageCount > 12 || !meshCount || meshCount > 160 ||
      !bounds.every(Number.isFinite) || !(bounds[3] > 0 && bounds[3] < 100)) fail();
  const images = [], meshes = [];
  let offset = 7;
  for (let i = 0; i < imageCount; i++) {
    const length = words[offset++];
    const start = offset * 4;
    if (!length || start + length > bytes.length || bytes[start] !== 255 || bytes[start + 1] !== 216) fail();
    images.push(bytes.subarray(start, start + length));
    offset += Math.ceil(length / 4);
  }
  let zLength = 0, xLength = 0;
  for (let i = 0; i < meshCount; i++) {
    const count = words[offset++], groups = words[offset++];
    if (!count || !groups || groups > 64 || offset + count * 8 > words.length) fail();
    const vertices = floats.subarray(offset, offset += count * 8);
    if (!vertices.every(Number.isFinite)) fail();
    for (let n = 0; n < vertices.length; n += 8) {
      xLength = Math.max(xLength, Math.abs(vertices[n] - bounds[0]));
      zLength = Math.max(zLength, Math.abs(vertices[n + 2] - bounds[2]));
    }
    const batches = [];
    for (let j = 0; j < groups; j++) {
      const image = words[offset++], size = words[offset++];
      if (image >= imageCount || !size || size % 3 || offset + size > words.length) fail();
      const indices = words.subarray(offset, offset += size);
      if (indices.some(n => n >= count)) fail();
      batches.push({ image, indices });
    }
    meshes.push({ vertices, batches });
  }
  if (offset !== words.length) fail();
  return { images, meshes, bounds, yaw: zLength > xLength ? 1.22 : -.35 };
}

const vs = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform vec4 bounds;
uniform vec2 angles, zoom;
out vec3 n;
out vec2 coord;
void main() {
  vec2 c = cos(angles), s = sin(angles);
  mat3 rotation = mat3(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y)
                * mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
  vec3 p = rotation * ((position - bounds.xyz) / bounds.w);
  gl_Position = vec4(p.xy * zoom, p.z * .6, 1. + p.z * .22);
  coord = uv;
  n = rotation * normal;
}`;
const fs = `#version 300 es
precision highp float;
in vec3 n;
in vec2 coord;
uniform sampler2D albedo;
out vec4 color;
void main() {
  vec3 N = normalize(n);
  vec3 base = texture(albedo, coord).rgb;
  float light = max(0., dot(N, normalize(vec3(-.45, .8, -.62))));
  float rim = pow(1. - abs(N.z), 3.);
  color = vec4(base * (.72 + .62 * light) + vec3(.1, .13, .15) * rim, 1.);
}`;

export async function createItemRenderer(canvas, bytes) {
  const model = parseItemModel(bytes);
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw Error('WebGL 2 不可用');
  let disposed = false;
  const abort = new AbortController();
  const options = { signal: abort.signal };
  function dispose() {
    if (disposed) return;
    disposed = true;
    abort.abort();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  try {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('无法创建检视程序');
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform4fv(gl.getUniformLocation(program, 'bounds'), model.bounds);
    const angleLoc = gl.getUniformLocation(program, 'angles'), zoomLoc = gl.getUniformLocation(program, 'zoom');
    const textures = [];
    for (const image of model.images) {
      const bitmap = await createImageBitmap(new Blob([image], { type: 'image/jpeg' }));
      try {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bitmap);
        gl.generateMipmap(gl.TEXTURE_2D);
        textures.push(texture);
      } finally { bitmap.close(); }
    }
    const draws = [];
    for (const { vertices, batches } of model.meshes) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      for (const [index, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) {
        gl.enableVertexAttribArray(index);
        gl.vertexAttribPointer(index, size, gl.FLOAT, false, 32, offset);
      }
      for (const { image, indices } of batches) {
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        draws.push({ vao, buffer, texture: textures[image], count: indices.length });
      }
    }
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('模型上传失败');
    let yaw = model.yaw, pitch = .22, zoom = 1, drag;
    function draw() {
      if (disposed || canvas.hidden) return;
      const ratio = Math.min(2, devicePixelRatio);
      const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
      if (!width || !height) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(angleLoc, yaw, pitch);
      const scale = .93 * Math.min(width, height) * zoom;
      gl.uniform2f(zoomLoc, scale / width, scale / height);
      for (const { vao, buffer, texture, count } of draws) {
        gl.bindVertexArray(vao);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      }
    }
    const rotate = (x, y) => { yaw += x; pitch += y; draw(); };
    const scale = factor => { zoom = Math.min(6, Math.max(.35, zoom * factor)); draw(); };
    const reset = () => { yaw = model.yaw; pitch = .22; zoom = 1; draw(); };
    canvas.addEventListener('pointerdown', e => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      drag = e;
    }, options);
    canvas.addEventListener('pointermove', e => {
      if (drag?.pointerId !== e.pointerId || !canvas.hasPointerCapture(e.pointerId)) return;
      rotate((drag.clientX - e.clientX) * .012, (e.clientY - drag.clientY) * .012);
      drag = e;
    }, options);
    canvas.addEventListener('lostpointercapture', () => { drag = null; }, options);
    canvas.addEventListener('dblclick', reset, options);
    canvas.addEventListener('wheel', e => scale(Math.exp(-.0015 * e.deltaY)), options);
    window.addEventListener('resize', draw, options);
    window.addEventListener('keydown', e => {
      if (canvas.hidden || !canvas.isConnected) return;
      const action = { ArrowLeft: () => rotate(.1, 0), ArrowRight: () => rotate(-.1, 0),
        ArrowUp: () => rotate(0, -.1), ArrowDown: () => rotate(0, .1),
        '0': reset, '+': () => scale(1.15), '=': () => scale(1.15), '-': () => scale(1/1.15) }[e.key];
      if (action) { e.preventDefault(); e.stopImmediatePropagation(); action(); }
    }, { ...options, capture: true });
    return { draw, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
