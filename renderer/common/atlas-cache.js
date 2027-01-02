// 三维文件沿用旧版内容寻址。卫星图、容器和用户标注都不属于这份索引。
export function mapOfFile(key) {
  return /^data\/(?:geometry|model)-quality\/([^/]+)\//.exec(key)?.[1] || /^ground\/([^/]+)$/.exec(key)?.[1];
}
export function isModelFile(key) {
  return !!mapOfFile(key) || /^(?:mesh|texture)\//.test(key);
}

export function cacheSummary(records) {
  const maps = {}, keys = new Map(records.map(r => [r.key,r]));
  for (const r of records) {
    if (!isModelFile(r.key)) continue;
    for (const map of r.maps || [mapOfFile(r.key)]) {
      if (!map) continue;
      const info = maps[map] ||= { bytes: 0, ready: false };
      info.bytes += r.size;
      if (r.required?.length && r.required.every(k => keys.has(k))) info.ready = true;
    }
  }
  // 旧缓存或被淘汰的派生地形可能没有完成登记。两份清单齐全时，先尝试完全离线装配，
  // 仍须逐块校验模型和贴图，通过后才能标记为已缓存。
  for (const [id,info] of Object.entries(maps)) {
    if (!keys.get('ground/'+id)?.required?.length && keys.has('data/geometry-quality/'+id+'/low/manifest.json')
        && keys.has('data/model-quality/'+id+'/manifest.json')) info.checkLocal=true;
  }
  return maps;
}

export function removing(records, id) {
  const remove = [], keep = [];
  for (const r of records) {
    if (!isModelFile(r.key)) continue;
    const owners = r.maps || [mapOfFile(r.key)];
    if (id && !owners.includes(id)) continue;
    if (id && owners.length > 1) keep.push({ ...r, maps:owners.filter(k => k !== id) });
    else remove.push(r.key);
  }
  return { remove, keep };
}

export const completed = tx => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || Error('缓存事务未完成'));
});
export const request = req => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// 旧版没有按图登记的共享文件。从本机清单回填引用，不为统计磁盘用量发起网络请求。
async function claimLegacyFiles(db, records) {
  const old = new Map(records.filter(r => !r.maps && /^(mesh|texture)\//.test(r.key)).map(r => [r.key,r]));
  if (old.size) {
    const claim = (key, map) => {
      const r = old.get(key);
      if (r && !r.maps?.includes(map)) (r.maps ||= []).push(map);
    };
    for (const {key} of records) {
      const map = mapOfFile(key);
      if (!map || !key.endsWith('/manifest.json')) continue;
      try {
        const blob = await request(db.transaction('files').objectStore('files').get(key));
        const data = JSON.parse(await blob.text());
        for (const s of data.sectors || [data]) claim('mesh/' + s.sha256,map);
        for (const t of Object.values(data.variants?.medium?.textures || {})) claim('texture/' + t.sha256,map);
      } catch { /* 残留的无主文件仍可由全部清理回收 */ }
    }
    const stats = db.transaction('stats','readwrite').objectStore('stats');
    for (const [key,r] of old) {
      if (!r.maps) continue;
      const current = await request(stats.get(key));
      if (current) stats.put({ ...current, maps:[...new Set([...(current.maps || []),...r.maps])] });
    }
    await completed(stats.transaction);
  }
}

export async function inspectCache(db, clear) {
  if (!db) throw Error('本地缓存不可用');
  const records = await request(db.transaction('stats').objectStore('stats').getAll());
  await claimLegacyFiles(db, records);
  if (!clear) return cacheSummary(records);
  const tx = db.transaction(['files','stats'],'readwrite'), stats = tx.objectStore('stats');
  const entries = await request(stats.getAll());
  const { remove, keep } = removing(entries,clear === '*' ? null : clear);
  for (const key of remove) { stats.delete(key); tx.objectStore('files').delete(key); }
  for (const r of keep) stats.put(r);
  stats.delete('__total');
  await completed(tx);
  return { removed:remove.length };
}

export async function recordReady(db, map, files) {
  if (!db) return false;
  const open = () => db.transaction('stats','readwrite').objectStore('stats');
  const index = rows => new Map(rows.map(r => [r.key,r]));
  let stats = open();
  const records = await request(stats.getAll());
  let entries = index(records);
  // 旧图可能仍引用这些内容寻址文件。先补齐旧归属，避免登记新图后掩盖它们。
  if (files.some(k => /^(mesh|texture)\//.test(k) && entries.has(k) && !entries.get(k).maps)) {
    await claimLegacyFiles(db, records);
    // 读取清单期间原事务已结束，重新核对并发清理和淘汰后的状态。
    stats = open();
    entries = index(await request(stats.getAll()));
  }
  if (!files.every(k => entries.has(k))) return false;
  const now = Date.now(), required = new Set(files);
  for (const key of files) {
    const r = entries.get(key);
    // 一张街区图有几千个贴图和区块。刚用过且归属没变的文件无需在每次切回时再写一遍。
    const same = key !== 'ground/' + map ||
      (r.required?.length === required.size && r.required.every(k=>required.has(k)));
    if (same && r.maps?.includes(map) && now-r.used < 3600000) continue;
    r.maps = [...new Set([...(r.maps || []),map])];
    r.used = now;
    if (key === 'ground/' + map) r.required = files;
    stats.put(r);
  }
  await completed(stats.transaction);
  return true;
}
