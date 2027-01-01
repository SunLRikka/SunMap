// x、z 是游戏水平坐标，y 是高度。沿用 SunMap 底图的旋转与缩放，
// 让地面图、立体模型和 SVG 标记共用同一视野，破冰船的两轴比例也不能假定相等。
export function atlasId(detail) {
  if (!detail || detail.id?.startsWith('halloween-')) return null;
  const key = detail.key;
  return ({ 'streets-of-tarkov': 'streets', 'the-lab': 'labs', 'the-labyrinth': 'labyrinth',
    'ground-zero': 'ground_zero', endofline:'end_of_line' })[key] || (/^(factory|customs|woods|shoreline|interchange|reserve|lighthouse|terminal|icebreaker)$/.test(key) ? key : null);
}

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function cameraFrame(view, proj, width, height, { yaw = 0, pitch = 0, elevation = 0 } = {}) {
  const { cx, cy, scale, rot } = view;
  const theta = rot + yaw, c = Math.cos(theta), s = Math.sin(theta);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const at = proj.unproject(cx, cy);
  const zero = proj.project(0, 0), x = proj.project(1, 0), z = proj.project(0, 1);
  const unit = Math.hypot(x.x - zero.x, x.y - zero.y);
  const ppm = unit * scale;
  const right = [c * scale, -s * scale], down = [s * scale, c * scale];
  function basis(v) {
    const dx = x.x - zero.x, dy = x.y - zero.y;
    return [dx * v[0] + dy * v[1], (z.x - zero.x) * v[0] + (z.y - zero.y) * v[1]];
  }
  return { at, width, height, right: basis(right), down: basis(down), cp, sp, ppm, elevation,
    screen(px, py, y) {
      const dz = Number.isFinite(y) ? y - elevation : 0;
      return { x: width / 2 + ((px - cx) * c - (py - cy) * s) * scale,
        y: height / 2 + ((px - cx) * s + (py - cy) * c) * scale * cp - dz * ppm * sp };
    },
    delta(dx, dy) {
      return { x: (dx * c + dy * s / cp) / scale, y: (dy * c / cp - dx * s) / scale };
    },
    pixel(sx, sy, y = elevation) {
      const offset = this.delta(sx - width / 2, sy - height / 2 + (y - elevation) * ppm * sp);
      return { px: cx + offset.x, py: cy + offset.y, height: y };
    },
  };
}

// 上游几何清单里的原始贴图路径并不对外提供。必须用同一版材质清单，并逐项核对来源。
export function textureCatalog(map, geometry, catalog) {
  const textures = catalog?.variants?.medium?.textures;
  if (!textures || catalog.mapId !== map || !geometry.geometryQuality?.sourceManifestSha256 ||
      catalog.sourceManifestSha256 !== geometry.geometryQuality.sourceManifestSha256) {
    throw Error('贴图与地形版本不一致');
  }
  return geometry.materials.map(m => {
    const base = geometry.textures?.[m.tex];
    const t = base && textures[m.tex];
    if (base && m.role !== 'decal' && (!t || t.sourceSha256 !== base.sha256 ||
        !/^[a-f0-9]{64}$/.test(t.sha256) || t.file !== 'medium/' + t.sha256 + '.webp')) {
      throw Error('贴图清单不完整');
    }
    return { color:m.col, role:m.role, cut:m.cut, shader:m.sh, tex:m.tex, uv:m.uv,
      file:t?.file, hash:t?.sha256 };
  });
}


export function layerName(floors, name, map) {
  const names = floors?.length ? floors.map(f => f.id) : ['basement', 'first', 'second', 'third'];
  // 立交桥的 SVG 把停车场记作 Ground_Level，商场两层的编号要加一。
  const key = String(name || '').toLowerCase().replaceAll('_',' ');
  let level;
  if (map === 'interchange' && key === 'first floor') level = 2;
  else if (map === 'interchange' && key === 'second floor') level = 3;
  else if (/basement|underground|bunker|technical|garage|tunnels/i.test(key)) level = -1;
  else if (/^(second|2nd)\b/.test(key)) level = 2;
  else if (/^(third|3rd)\b/.test(key)) level = 3;
  else if (/^(fourth|4th)\b/.test(key)) level = 4;
  else if (/^(fifth|5th)\b/.test(key)) level = 5;
  else if (!key || name === '__base__' || /^(ground( level| floor)?|first( level| floor)?|一层)$/.test(key)) level = 1;
  else return null;
  const choices = level === -1 ? ['basement','b1'] : level === 1 ? ['first','ground']
    : ['l' + level, ['','','second','third','fourth','fifth'][level]];
  // 破冰船等缺乏可靠映射时，保留本地楼层图。
  return choices.find(n => names.includes(n)) || null;
}

export function atlasContainers(data) {
  // 仅解析有明确世界坐标的实物容器，忽略缺失、失效、重复和未匹配记录。
  const seen = new Set(), result = [];
  for (const p of data?.points || []) {
    if (p.kind !== 'container' || p.sceneActive === false || p.joinStatus !== 'matched') continue;
    const { x,y,z } = p.position || {};
    if (![x,y,z].every(n => Number.isFinite(n) && Math.abs(n) <= 5000)) continue;
    const key = [x,y,z].map(n => n.toFixed(1)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ x, y, z, name: String(data.items?.[p.containerTpl]?.zh || '物资容器').slice(0,64) });
  }
  return result;
}
