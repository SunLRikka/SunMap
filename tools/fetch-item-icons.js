#!/usr/bin/env node
/**
 * 物品图标全量内置（本软件是"全量内置"离线版，构建期跑一次）
 *
 * 物品 id 来源优先级:
 *   1) data/economy-dump.json 的 items[].id
 *   2) build/upstream/regular-items.json 的 data.items[].id
 *   3) build/upstream/regular-items_en.json（fetch-upstream 的备用命名）
 *   都没有就报错退出，提示先跑 node tools/fetch-economy.js
 *
 * 每个 id 下两张图（assets.tarkov.dev）:
 *   <id>-icon.webp        <- https://assets.tarkov.dev/<id>-icon.webp
 *   <id>-grid.webp        <- https://assets.tarkov.dev/<id>-grid-image.webp
 * 网格图可能 404，允许缺失，不报错退出。已存在且 WebP 文件头、长度有效的跳过，失败重试 3 次（指数退避）。
 *
 * 输出: data/item-icons/ 与 data/item-icons/manifest.json
 *   missing / gridMissing 保留旧版 ID 列表，missingItems 合并物品名和缺失类型。
 *
 * 用法:
 *   node tools/fetch-item-icons.js [--jobs=16] [--limit=100] [--force]
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const OUTDIR = path.join(REPO, 'data', 'item-icons');
const ECON = path.join(REPO, 'data', 'economy-dump.json');
const ASSETS = 'https://assets.tarkov.dev';
const UA = 'SunMap (+https://github.com/SunLRikka/SunMap)';

const arg = (name, dflt) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}`));
  return a && a.includes('=') ? a.split('=')[1] : dflt;
};
const JOBS = Math.max(1, Number(arg('jobs', 16)));
const LIMIT = Number(arg('limit', 0)) || 0;
const FORCE = process.argv.includes('--force');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mb = (n) => (n / 1048576).toFixed(2);

function itemList() {
  if (fs.existsSync(ECON)) {
    const { items } = JSON.parse(fs.readFileSync(ECON, 'utf8'));
    if (items?.length) return items;
  }
  for (const name of ['regular-items.json', 'regular-items_en.json']) {
    const file = path.join(REPO, 'build', 'upstream', name);
    if (!fs.existsSync(file)) continue;
    const { data } = JSON.parse(fs.readFileSync(file, 'utf8'));
    const items = Object.values(data?.items || {});
    if (items.length) return items.map(item => typeof item === 'string' ? { id: item } : item);
  }
  throw new Error('找不到物品 id，请先拉取物品数据');
}

function validWebp(buf) {
  return buf.length >= 20 && buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP' && buf.readUInt32LE(4) + 8 === buf.length &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(buf.toString('ascii', 12, 16));
}

function replaceFile(file, bytes) {
  const tmp = file + '.' + process.pid + '.part';
  try {
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

async function download(url, file, signal) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    if (signal?.aborted) return { status: 'timeout' };
    try {
      const timeout = AbortSignal.timeout(10000);
      const r = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers: { 'user-agent': UA } });
      if (r.status === 404) return { status: '404' };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!validWebp(buf)) throw new Error('无效的 WebP');
      replaceFile(file, buf);
      return { status: 'ok', bytes: buf.length };
    } catch (e) {
      lastErr = e;
      if (i < 2 && !signal?.aborted) await sleep(400 * 2 ** i);
    }
  }
  return { status: 'fail', error: String(lastErr && lastErr.message).slice(0, 60) };
}

// 打包版由主进程传入 ASAR 内的文件名。新图只写到用户刷新目录。
async function syncItemIcons(items, { dir = OUTDIR, bundled = [], background = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const manifest = path.join(dir, 'manifest.json');
  const files = new Set(fs.readdirSync(dir));
  const builtIn = new Set(bundled);
  const names = new Map(items.map(item => [item.id, item.name]));
  const ids = [...names.keys()].sort();
  if (!ids.length || ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id))) throw new Error('物品 ID 无效');
  const missing = [], gridMissing = [], queue = [];
  let previous;
  if (files.has('manifest.json')) {
    try { previous = JSON.parse(fs.readFileSync(manifest, 'utf8')); }
    catch { console.warn('[icon] 旧清单损坏，重新扫描'); }
  }
  const selected = LIMIT ? new Set(ids.slice(0, LIMIT)) : null;
  // 周期刷价遇到持续 404 的旧条目，每天重试一次。新 ID 立即补拉。
  const wait = background && Date.now() - Date.parse(previous?.checkedAt) < 86400000;
  const deferred = [new Set(previous?.missing), new Set(previous?.gridMissing)];
  let bytes = 0;
  for (const kind of ['icon', 'grid']) {
    for (const id of ids) {
      const name = id + '-' + kind + '.webp';
      const file = path.join(dir, name);
      if (builtIn.has(name)) continue;
      if (!FORCE && files.has(name)) {
        const image = fs.readFileSync(file);
        if (validWebp(image)) { bytes += image.length; continue; }
      }
      const grid = kind === 'grid';
      const failures = grid ? gridMissing : missing;
      if ((wait && deferred[Number(grid)].has(id)) || (selected && !selected.has(id))) {
        failures.push(id);
        continue;
      }
      queue.push({ id, file, grid, failures });
    }
  }
  const signal = background ? AbortSignal.timeout(12000) : null;
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const { id, file, grid, failures } = queue[cursor++];
      const variant = grid ? '8x' : '512';
      const urls = [
        ASSETS + '/' + id + (grid ? '-grid-image.webp' : '-icon.webp'),
        'https://www.eftarkov.com/uploads/' + variant + '/' + id + '-' + variant + '.webp',
      ];
      let result;
      for (const url of urls) {
        result = await download(url, file, signal);
        if (result.status === 'ok') break;
      }
      if (result.status === 'ok') bytes += result.bytes;
      else failures.push(id);
    }
  }
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
  missing.sort();
  gridMissing.sort();
  const report = {
    iconCount: ids.length - missing.length, gridCount: ids.length - gridMissing.length, bytes,
    missing, gridMissing,
    missingItems: [...new Set([...missing, ...gridMissing])].sort().map(id => ({
      id, name: names.get(id), icon: missing.includes(id), grid: gridMissing.includes(id),
    })),
  };
  const checkedAt = wait ? previous.checkedAt : new Date().toISOString();
  const changed = !previous || Object.keys(report).some(k => JSON.stringify(report[k]) !== JSON.stringify(previous[k]));
  if (changed || (background && !wait && queue.length)) {
    replaceFile(manifest, JSON.stringify({ generatedAt: changed ? checkedAt : previous.generatedAt, checkedAt, ...report }));
  }
  console.log('[icon] 物品 ' + ids.length + '，待拉取 ' + queue.length + '，缺图标 ' + missing.length + '，缺网格 ' + gridMissing.length + '，本地 ' + mb(bytes) + ' MB');
  return report;
}

module.exports = { syncItemIcons, validWebp };
if (require.main === module) {
  syncItemIcons(itemList()).catch(error => { console.error(error); process.exitCode = 1; });
}
