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
 * 预设优先使用上游明示的图片名称。图标、网格图缺失时再尝试同物品检视原图。
 *
 * 输出: data/item-icons/ 与 data/item-icons/manifest.json
 *   missing / gridMissing 保留旧版 ID 列表，missingItems 合并物品名和缺失类型。
 *
 * 用法:
 *   node tools/fetch-item-icons.js [--jobs=16] [--limit=100] [--force]
 *   --upstream=文件  使用指定的 regular-items.json 读取预设资源名和备用检视图地址
 *   node tools/fetch-item-icons.js --base  兼容旧的多格原图查缺入口
 *   python -B tools/fetch-item-art.py  全目录高清原图检查与分批维护
 *   node tools/fetch-item-icons.js --art-catalog  输出含任务道具的物品清单
 *   node tools/fetch-item-icons.js --art-manifest  只按落盘原图更新清单，不联网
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

// 只有从源码维护图标时才读取剧情快照。打包后的刷价进程只调用 syncItemIcons，
// 由主进程提供包内文件名，不能要求它访问 ASAR 里的 data 目录。
function includeStoryIcons(items) {
  const { buildStoryItems } = require('../renderer/common/story-items');
  const readSnapshot = name => JSON.parse(fs.readFileSync(path.join(REPO, 'data', name), 'utf8'));
  const stories = buildStoryItems(readSnapshot('storylines.json'), readSnapshot('storylines-branches.json'));
  const ids = new Set(items.map(item=>item.id));
  return items.concat([...stories.values()].filter(item=>!ids.has(item.id)));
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
      const r = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect:'error', headers: { 'user-agent': UA } });
      if (r.status === 404) return { status: '404' };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!validWebp(buf)) throw new Error('无效的 WebP');
      if (file) replaceFile(file, buf);
      return { status: 'ok', bytes: buf.length, buf };
    } catch (e) {
      lastErr = e;
      if (i < 2 && !signal?.aborted) await sleep(400 * 2 ** i);
    }
  }
  return { status: 'fail', error: String(lastErr && lastErr.message).slice(0, 60) };
}

// 打包版由主进程传入 ASAR 内的文件名。新图只写到用户刷新目录。
async function syncItemIcons(items, { dir = OUTDIR, bundled = [], background = false, upstream = [] } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const manifest = path.join(dir, 'manifest.json');
  const files = new Set(fs.readdirSync(dir));
  const builtIn = new Set(bundled);
  const names = new Map(items.map(item => [item.id, item.name]));
  const source = new Map(Object.values(upstream).map(item => [item.id, item]));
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
  // 只采纳资源 CDN 的 WebP 文件名，禁止让上游元数据把请求重定向到任意主机。
  const asset = url => typeof url === 'string' && /^https:\/\/assets\.tarkov\.dev\/[\w-]+\.webp$/.test(url) && url;
  const fallback = new Map();
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const { id, file, grid, failures } = queue[cursor++];
      // 刷价会并发补缺图。资源 CDN 缺图时保留缺失清单，不能把整队请求转给中文 Wiki。
      const entry = source.get(id);
      const url = asset(grid ? entry?.gridImageLink : entry?.iconLink) ||
        ASSETS + '/' + id + (grid ? '-grid-image.webp' : '-icon.webp');
      let result = await download(url, file, signal);
      const inspect = asset(entry?.inspectImageLink);
      if (result.status === '404' && inspect && inspect !== url) {
        // 两种尺寸常常同时缺失，按原图地址合并请求。完整下载且验证通过后才落盘。
        if (!fallback.has(inspect)) fallback.set(inspect, download(inspect, null, signal));
        result = await fallback.get(inspect);
        if (result.status === 'ok') replaceFile(file, result.buf);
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

// 旧入口只处理常用多格物品，不覆盖分批维护的高清原图和截图识别用的格子图。
async function syncBaseImages(items) {
  const { tasks } = JSON.parse(fs.readFileSync(path.join(REPO, 'data/quests-dump.json'), 'utf8'));
  const needed = new Set(tasks.flatMap(t => t.objectives.flatMap(o => [o.item, ...o.itemIds || [], ...o.requiredKeys?.flat() || []])));
  const dir = path.join(REPO, 'data', 'item-art');
  fs.mkdirSync(dir, { recursive: true });
  const selected = items.filter(i => /^[0-9a-f]{24}$/.test(i.id) && (
    (i.w * i.h > 1 && (needed.has(i.id) || i.types.includes('container'))) ||
    i.types.includes('specialSlot') || /^(物流办公室|布洛芬|6B47.*|Gzhel-K.*|.* S[12])$/.test(i.short)
  ));
  let next = 0;
  async function worker() {
    while (next < selected.length) {
      const { id, short } = selected[next++];
      if (artAliases[id] || id === '6a91b5142f7e57600b0a4ccc') continue;
      const file = path.join(dir, id + '.webp');
      if (fs.existsSync(file) && validWebp(fs.readFileSync(file))) continue;
      const result = await download(ASSETS + '/' + id + '-base-image.webp', file);
      if (result.status !== 'ok') console.warn('[base]', short, id, result.status);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, JOBS) }, worker));
  writeArtManifest(await artCatalog(), dir);
}

// 和资料库取并集，避免行情快照里没有的剧情、支线道具遗漏。
async function artCatalog() {
  const { loadStoryItems } = require('../renderer/common/story-items');
  const stories = await loadStoryItems(async file => JSON.parse(await fs.promises.readFile(path.join(REPO, 'data', file), 'utf8')));
  const items = itemList();
  const ids = new Set(items.map(i=>i.id));
  return items.concat([...stories.values()].filter(i=>!ids.has(i.id)));
}

const artAliases = require('./item-art-aliases.json');
function writeArtManifest(items, dir) {
  const files = fs.readdirSync(dir).filter(name => /^(?:[0-9a-f]{24}|customdogtags12345678910)\.webp$/.test(name)).sort();
  const colors = new Map(items.map(i => [i.id, /^[a-z]+$/.test(i.bg) && i.bg]));
  const backgrounds = Object.fromEntries(files.map(f => {
    const id = path.basename(f,'.webp');
    return [id, colors.get(id) || 'default'];
  }));
  for (const [id, source] of Object.entries(artAliases)) {
    if (!colors.has(id) || !backgrounds[source] || Object.hasOwn(artAliases,source) || backgrounds[id]) throw Error('物品共图索引无效 '+id);
    backgrounds[id] = colors.get(id) || 'default';
  }
  const special = items.filter(i => i.types.includes('specialSlot')).map(i => i.id).sort();
  // 仅源码维护时读取，发行版的独立刷价进程不依赖 ASAR 内的角标文件。
  const labels = JSON.parse(fs.readFileSync(path.join(REPO,'data/item-labels/ch.json'), 'utf8'));
  const extraLabels = Object.fromEntries(items.filter(i => !labels[i.id]).map(i => [i.id, i.short || i.name]));
  const source = '// 由 node tools/fetch-item-icons.js --art-manifest 生成。\n' +
    'export const backgrounds = ' + JSON.stringify(backgrounds,null,2) + ';\n' +
    'export const artAliases = ' + JSON.stringify(artAliases,null,2) + ';\n' +
    'export const extraLabels = ' + JSON.stringify(extraLabels,null,2) + ';\n' +
    'export const specialSlots = new Set(' + JSON.stringify(special,null,2) + ');\n';
  const file = path.join(REPO,'renderer/common/item-art-data.js');
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== source) replaceFile(file, source);
  console.log('[base] 已收录', files.length, '张无字原图');
}

module.exports = { syncItemIcons, validWebp, includeStoryIcons, artCatalog };
if (require.main === module && process.argv.includes('--art-catalog')) {
  artCatalog().then(items => process.stdout.write(JSON.stringify(items.map(
    ({id,name,nameEn,w,h,bg,cat}) => ({id,name,nameEn,w,h,bg,cat})))));
} else if (require.main === module && process.argv.includes('--art-manifest')) {
  artCatalog().then(items => writeArtManifest(items, path.join(REPO, 'data', 'item-art')));
} else if (require.main === module) {
  const sync = process.argv.includes('--base') ? syncBaseImages : syncItemIcons;
  const items = itemList();
  const file = arg('upstream', path.join(REPO, 'build/upstream/regular-items.json'));
  const upstream = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).data?.items : [];
  sync(sync === syncBaseImages ? items : includeStoryIcons(items), { upstream }).catch(error => { console.error(error); process.exitCode = 1; });
}
