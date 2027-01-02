// 地图数据只在用户选用对应图源后读取。网络、JSON、Base64 和校验都在独立线程。
import { atlasContainers, textureCatalog } from './atlas-math.js';
import { packIndices } from './atlas-gl.js';
import { inspectCache, request, recordReady, isModelFile } from './atlas-cache.js';
import { createGround, encodeGround, decodeGround, groundSource, restoreGround, rasterize } from './atlas-ground.js';
import { terrainRoute } from './atlas-route.js';
import { loadWalkRows } from './indoor-route.js';
import { previewIndices } from './atlas-lod.js';
let ground, source, reused, styles, owner, localOnly;
const required = new Set();
const LIMIT = 1536 * 1024 * 1024;
const DAY = 86400000;
const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
  b => b.toString(16).padStart(2, '0')).join('');
const database = (async () => {
  const open = indexedDB.open('sunmap-atlas', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('files');
    open.result.createObjectStore('stats', { keyPath: 'key' });
  };
  return request(open);
})().catch(() => null);

// 每次写小贴图都遍历所有文件会让热缓存退化为平方级开销。用事务中的总量记录控制淘汰。
async function cached(key, load, permanent = false, replace = false) {
  const model = isModelFile(key);
  if (model) required.add(key);
  const db = await database;
  let hit;
  if (db && !replace) {
    try {
      const tx = db.transaction(['files', 'stats']);
      const [meta, blob] = await Promise.all([request(tx.objectStore('stats').get(key)), request(tx.objectStore('files').get(key))]);
      if (meta && blob && meta.size === blob.size) hit = { meta, blob };
    } catch { /* 磁盘不可用时仍能在线读图 */ }
  }
  if (hit && !replace && (localOnly || permanent || Date.now() - hit.meta.at < DAY)) {
    if (Date.now() - hit.meta.used > 3600000 && !model) {
      try { db.transaction('stats', 'readwrite').objectStore('stats').put({ ...hit.meta, used: Date.now() }); } catch {}
    }
    return { blob: hit.blob, local: true };
  }
  if (model && localOnly && !replace) throw Error('缓存不完整，请重新预加载');
  let blob;
  try { blob = await load(); }
  catch (err) { if (hit) return { blob: hit.blob, local: true }; throw err; }
  if (db) {
    try {
      const tx = db.transaction(['files', 'stats'], 'readwrite');
      const stats = tx.objectStore('stats'), files = tx.objectStore('files');
      const info = await request(stats.get('__total'));
      const prior = await request(stats.get(key));
      let total = (info?.bytes ?? LIMIT) + blob.size - (prior?.size || 0);
      if (!info || total > LIMIT) {
        const old = (await request(stats.getAll())).filter(v => v.key !== key && v.key !== '__total');
        total = old.reduce((n, v) => n + v.size, blob.size);
        if (total > LIMIT) {
          for (const rec of old.sort((a,b) => a.used - b.used)) {
            files.delete(rec.key); stats.delete(rec.key);
            if ((total -= rec.size) < LIMIT * 0.9) break;
          }
        }
      }
      stats.put({ key: '__total', bytes: total });
      files.put(blob, key);
      stats.put({ key, size: blob.size, at: Date.now(), used: Date.now(), ...replace,
        ...(model ? { maps:[...new Set([...(prior?.maps || []),owner])] } : {}) });
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    } catch { /* 配额不足时保留这次读取 */ }
  }
  return { blob, local: false };
}
async function discard(...keys) {
  const db = await database;
  if (!db) return;
  try {
    const tx = db.transaction(['files','stats'], 'readwrite');
    for (const key of keys) {
      tx.objectStore('files').delete(key);
      tx.objectStore('stats').delete(key);
    }
    // 只在坏缓存失效后才需要重新核算总量。
    tx.objectStore('stats').delete('__total');
    await new Promise((resolve,reject) => { tx.oncomplete=resolve; tx.onabort=reject; });
  } catch { /* 磁盘不可写时仍向调用者报告原始错误 */ }
}

let pauseUntil = 0;
async function read(path, max = 32 * 1024 * 1024) {
  if (Date.now() < pauseUntil) throw Error('图源暂时限流');
  const res = await fetch('app://atlas/' + path);
  if ([429, 503].includes(res.status)) pauseUntil = Date.now() + 60000;
  if (!res.ok) throw Error('图源 HTTP ' + res.status);
  const data = await res.blob();
  if (!data.size || data.size > max) throw Error('图源文件大小异常');
  return data;
}
async function json(path, version) {
  let parsed;
  const { blob, local } = await cached(path + (version || ''), async () => {
    const b = await read(path);
    parsed = JSON.parse(await b.text());
    if (version && parsed.sha256 !== version) throw Error('区块已更新，请刷新地图');
    return b;
  }, !!version);
  return { data: local ? JSON.parse(await blob.text()) : parsed, local };
}

async function geometry(id, map, part) {
  const sha = part.sha256, size = part.stats.bytes;
  if (!Number.isSafeInteger(size) || size < 1 || size > 192 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(sha)) throw Error('无效的模型清单');
  const { blob, local } = await cached('mesh/' + sha, async () => {
    const output = new Uint8Array(size);
    for (let offset = 0; offset < size; ) {
      const length = Math.min(4194304, size - offset);
      const path = 'api/' + map + '-geometry/low' + (part.id ? '/' + part.id : '') +
        '?offset=' + offset + '&length=' + length + '&version=' + sha;
      const chunk = JSON.parse(await (await read(path, 6 * 1024 * 1024)).text());
      if (chunk.total !== size || chunk.offset !== offset || chunk.encoding !== 'base64') throw Error('分块不完整');
      const raw = atob(chunk.data);
      if (raw.length !== length) throw Error('分块长度异常');
      for (let i = 0; i < length; i++) output[offset + i] = raw.charCodeAt(i);
      offset += length;
      postMessage({ id, progress: Math.round(100 * offset / size) });
    }
    if (await digest(output) !== sha) throw Error('模型校验失败');
    return new Blob([output]);
  }, true);
  const buffer = await blob.arrayBuffer();
  if (local && await digest(buffer) !== sha) {
    await discard('mesh/' + sha);
    throw Error('区块缓存损坏');
  }
  return { buffer, local };
}

let manifest;
const base = map => 'data/geometry-quality/' + map + '/low/';
async function readGround(key, source) {
  const db = await database;
  if (!db) return null;
  const tx = db.transaction(['files','stats']);
  const [meta,blob] = await Promise.all([request(tx.objectStore('stats').get(key)), request(tx.objectStore('files').get(key))]);
  return restoreGround(meta,blob,source,digest);
}
async function run({ id, map, action, path, sector, hash, clear, offline, points, hazards, navigation, doors }) {
  if (action === 'cache') return { data:await inspectCache(await database, clear) };
  const key = 'ground/' + map;
  if (action === 'route') {
    const db = await database;
    const grid = db && await decodeGround(await request(db.transaction('files').objectStore('files').get(key)));
    const rows=await loadWalkRows(navigation).catch(()=>null);
    return { data:terrainRoute(grid,hazards,points,rows,doors) };
  }
  if (action === 'finish') {
    if (reused) required.add(key);
    else {
      const blob = encodeGround(ground);
      await cached(key, () => blob, false, {source, checksum:await digest(await blob.arrayBuffer())});
    }
    const persisted = await recordReady(await database, map, [...required]);
    return { data: ground, persisted, reused };
  }
  if (action === 'manifest') {
    owner = map; localOnly = offline;
    const geometryPath = base(map) + 'manifest.json';
    const qualityPath = 'data/model-quality/' + map + '/manifest.json';
    const [result, quality] = await Promise.all([json(geometryPath),json(qualityPath)]);
    manifest = result.data;
    try {
      if (!manifest.bounds || !manifest.materials || (!manifest.meshes && !manifest.sectors?.length)) throw Error('模型格式已变化');
      styles = textureCatalog(map,manifest,quality.data);
      source = await groundSource(manifest,digest);
      ground = await readGround(key,source).catch(()=>null);
      reused = !!ground;
      if (!reused) ground = createGround(manifest.bounds);
      return { ...result, data: { bounds: manifest.bounds, sectors: manifest.sectors?.map(({id,bounds,stats,sha256}) =>
        ({id,bounds,stats,sha256})), stats: manifest.stats,
        materials: styles } };
    } catch (error) {
      // 图源换版时两份清单的缓存可能相差一天，自动重试要能取得同版数据。
      await discard(geometryPath,qualityPath);
      throw error;
    }
  }
  if (action === 'sector') {
    const part = sector.id ? (await json(base(map) + 'sectors/' + sector.id + '.json', sector.sha256)).data : manifest;
    if (!part?.meshes || part.meshes.length > 60000 || sector.id && part.id !== sector.id) throw Error('无效的区块');
    const result = await geometry(id, map, part);
    const meshes = part.meshes.map(({positionOffset,uvOffset,indexOffset,indexComponentType,indices,instances,matrixOffset,vertices,boundsOffset}) => {
      // 将单个模型的全部实例合成包围盒，渲染时先剔除屏幕外和剖切面以上的整组。
      if (!Number.isSafeInteger(boundsOffset) || boundsOffset < 0 ||
          !Number.isSafeInteger(instances) || instances < 1 || instances * 24 > result.buffer.byteLength - boundsOffset) {
        throw Error('模型范围越界');
      }
      const a = new Float32Array(result.buffer,boundsOffset,instances*6);
      let span = 0;
      const box = [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
      for (let i=0;i<a.length;i+=6) for (let j=0;j<3;j++) {
        span = Math.max(span,a[i+j+3]-a[i+j]);
        box[j] = Math.min(box[j],a[i+j]);
        box[j+3] = Math.max(box[j+3],a[i+j+3]);
      }
      return {positionOffset,uvOffset,indexOffset,indexComponentType,indices,instances,matrixOffset,vertices,box,boundsOffset,span};
    });
    const materials = part.meshes.map(m => m.material);
    const mats = materials.map(i => styles[i]);
    const full = packIndices(meshes, result.buffer);
    // 命中同版地形仅跳过三角形栅格化。区块和贴图仍须逐一校验后再交给显卡。
    if (!reused) rasterize(ground,result.buffer,meshes,mats);
    return { ...result, meshes, indexBytes:previewIndices(meshes,result.buffer,full,mats), materials };
  }
  if (action === 'containers') {
    const { data, local } = await json('data/' + map + '-atlas.json');
    return { data: atlasContainers(data), local };
  }
  if (action === 'image') {
    const { blob, local } = await cached(hash ? 'texture/' + hash : path, async () => {
      const b = await read(path, 16 * 1024 * 1024);
      if (hash && await digest(await b.arrayBuffer()) !== hash) throw Error('材质校验失败');
      return b;
    }, !!hash);
    if (hash && local && await digest(await blob.arrayBuffer()) !== hash) {
      await discard('texture/' + hash);
      throw Error('贴图缓存损坏');
    }
    const options = hash ? { imageOrientation:'flipY', premultiplyAlpha:'none' } : {};
    const bitmap = await createImageBitmap(blob, options);
    if (bitmap.width * bitmap.height > 32000000) { bitmap.close(); throw Error('图片尺寸过大'); }
    return { bitmap, local };
  }
  return json(path);
}
onmessage = async e => {
  const { id } = e.data;
  try {
    const result = await run(e.data);
    const transfer = [result.buffer, result.indexBytes?.buffer, result.bitmap].filter(Boolean);
    // 复用地形时两份视图共用一个缓冲区，只能转移一次。
    if (e.data.action === 'finish') transfer.push(...new Set([ground.floor.buffer,ground.walls.buffer]));
    postMessage({ id, ...result }, transfer);
  } catch (err) { postMessage({ id, error: err.message }); }
};
