'use strict';

// 在 electron-builder 写入 ASAR 和完整性信息之前准备发布副本，源文件、OCR 样本和用户目录不变。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const esbuild = require('esbuild');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher');

const root = path.resolve(__dirname, '..');
const exactArt = new Set(['635a758bfefc88a93f021b8a', '6a91b5142f7e57600b0a4ccc']);

// 对透明背景只计实际可见色差。尺寸和每个像素的透明度必须保留，避免边缘出现黑线。
function colorError(ref, result) {
  if (ref.length !== result.length || ref.length % 4) return Infinity;
  let error = 0, weight = 0;
  for (let i = 0; i < ref.length; i += 4) {
    const alpha = ref[i+3];
    if (alpha !== result[i+3]) return Infinity;
    if (!alpha) continue;
    const pixel = (ref[i]-result[i]) ** 2 + (ref[i+1]-result[i+1]) ** 2 + (ref[i+2]-result[i+2]) ** 2;
    weight += alpha * alpha;
    error += pixel * alpha * alpha;
  }
  return weight ? Math.sqrt(error / (3 * weight)) : Infinity;
}

async function compactImage(file, bytes) {
  const png = file.endsWith('.png');
  // 不重复有损编码任务实拍、已压缩的物品及其他图片。角标由客户端单独绘制。
  if (png ? bytes.length < 4096 : !file.startsWith('data/item-art/') ||
      exactArt.has(path.basename(file, '.webp')) || bytes.toString('ascii',12,16) !== 'VP8L') return bytes;
  const input = sharp(bytes);
  const meta = await input.metadata();
  if ((meta.pages || 1) !== 1 || meta.space !== 'srgb' || meta.depth !== 'uchar' || meta.hasProfile) return bytes;
  const pixels = img => img.ensureAlpha().raw().toBuffer({ resolveWithObject:true });
  let ref;
  for (const quality of png ? [100] : [90, 96]) {
    const candidate = await (png ? input.clone().png({ compressionLevel:9, adaptiveFiltering:true })
      : input.clone().webp({ quality, alphaQuality:100, smartSubsample:true, effort:4 })).toBuffer();
    if (candidate.length >= bytes.length * .98) break;
    const { data, info } = await pixels(sharp(candidate));
    if (info.width !== meta.width || info.height !== meta.height || info.channels !== 4) continue;
    ref ??= (await pixels(input.clone())).data;
    if (png ? ref.equals(data) : colorError(ref, data) <= 4) return candidate;
  }
  return bytes;
}

async function compactText(file, bytes) {
  const text = bytes.toString('utf8');
  let compact;
  if (file.endsWith('.json')) {
    // 只移除字符串外的空白，保留原始数值、键顺序与转义。
    compact = text.replace(/"(?:[^"\\]|\\.)*"|[ \t\r\n]+/g, m => m[0] === '"' ? m : '');
    if (compact.length >= text.length) return bytes;
    assert.deepEqual(JSON.parse(compact), JSON.parse(text));
  } else {
    const loader = file.endsWith('.css') ? 'css' : 'js';
    const result = await esbuild.transform(text, { loader, sourcefile:file, minifyWhitespace:true,
      charset:'utf8', legalComments:'inline', treeShaking:false, target:'esnext' });
    compact = result.code;
  }
  return Buffer.byteLength(compact) < bytes.length ? Buffer.from(compact) : bytes;
}

async function prepare(folder, config) {
  const unpack = new FileMatcher(root, root, p=>p, config.asarUnpack).createFilter();
  const include = new FileMatcher(root, root, p=>p, require('../package.json').build.files).createFilter();
  const entries = ['main.js','preload.js'];
  for (const dir of ['data','renderer','src']) {
    for (const name of await fs.promises.readdir(path.join(root,dir), { recursive:true })) {
      const file = dir+'/'+name.replaceAll('\\','/');
      if (/^data\/item-art\/[a-f0-9]{24}\.webp$/.test(file) || file.endsWith('.png') ||
          /\.(?:js|css|json)$/.test(file)) entries.push(file);
    }
  }
  entries.sort();
  const selected = [], stats = {};
  let cursor = 0;
  async function worker() {
    while (cursor < entries.length) {
      const file = entries[cursor++], src = path.join(root, file);
      const stat = await fs.promises.lstat(src);
      if (!stat.isFile() || !include(src, stat) || unpack(src, stat)) continue;
      const raw = await fs.promises.readFile(src);
      const ext = path.extname(file);
      const out = ext === '.webp' || ext === '.png' ? await compactImage(file, raw) : await compactText(file, raw);
      const summary = stats[ext] ??= { count:0, changed:0, before:0, after:0 };
      summary.count++;
      summary.before += raw.length;
      summary.after += out.length;
      if (out.length < raw.length) summary.changed++;
      // 图集整目录选择，其他文件只把有收益的发布副本送入打包器。
      if (ext !== '.webp' && ext !== '.png' && raw === out) continue;
      const dest = path.join(folder, file);
      await fs.promises.mkdir(path.dirname(dest), {recursive:true});
      await fs.promises.writeFile(dest, out, { flag:'wx' });
      selected.push(file);
    }
  }
  await Promise.all(Array.from({length:Math.min(6,os.availableParallelism())}, worker));
  if (!stats['.webp']?.changed || !selected.includes('main.js')) throw Error('发布副本缺少物品图或主进程代码');
  console.log('发布压缩统计',JSON.stringify(stats));
  return selected.sort();
}

// 历史快照列出的配图有些已从攻略正文移除。仅排除确认没有任务、点位或 Wiki 引用的旧图。
function unusedTaskShots() {
  const {taskImages} = require('./audit-map-assets');
  const {shots, covers, archived} = taskImages(require('../data/task-guides.json'),
    require('../data/task-spawn-images.json'), require('../data/task-briefs.json'));
  const wiki = fs.readFileSync(path.join(root,'data/wiki-guides.json'),'utf8');
  return fs.readdirSync(path.join(root,'data/task-shots')).filter(name =>
    /^\d+\.webp$/.test(name) && (archived.has(name) || covers.has(name)) &&
    !shots.has(name) && !wiki.includes(name.slice(0,-5)));
}

async function beforePack({packager}) {
  const config = packager.config;
  const folder = fs.mkdtempSync(path.join(root, 'build', 'release-stage-'));
  // 每次构建使用独占目录。退出时只处理本进程创建的发布副本。
  process.once('exit', () => fs.rmSync(folder, {recursive:true, force:true}));
  const files = await prepare(folder, config);
  const exclude = ['!data/item-art/*.webp','!data/tiles/**/*.png',
    ...unusedTaskShots().map(name => '!data/task-shots/'+name),
    ...files.filter(f => !f.startsWith('data/item-art/') && !f.startsWith('data/tiles/')).map(f=>'!'+f)];
  const main = config.files.find(entry => !entry.from && !entry.to && Array.isArray(entry.filter));
  if (main) main.filter.push(...exclude);
  else config.files.push(...exclude);
  config.files.push({from:folder, to:'.', filter:['**/*']});
}

module.exports = { beforePack, prepare, compactText, compactImage, colorError, unusedTaskShots };
