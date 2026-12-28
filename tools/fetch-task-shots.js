#!/usr/bin/env node
/**
 * 任务攻略截图内置脚本（构建期跑一次）
 *
 * 输入: data/task-guides.json（fetch-task-guides.js 产出，里面的 shots/illustration 是文件名）
 *      build/guide-assets.json（URL -> 本地文件名）
 * 处理:
 *   1) 并发下载原图到 build/shot-raw/（已存在则跳过，可断点续跑）
 *   2) 调 Python(Pillow) 重编码到目标宽度/质量 -> data/task-shots/<name>.webp
 *      - 攻略截图（/uploads/infoImg/*）体积大，必须重编码（原图 2560x1440 约 600KB）
 *      - 任务配图（/uploads/task/*.webp，4~25KB）直接复制，不重编码
 *   3) 写 data/task-shots/manifest.json（给渲染层查真实文件尺寸）
 *
 * 本软件是"全量内置"的离线版：这些图片进仓库/进 exe，不做运行时下载。
 *
 * 用法:
 *   node tools/fetch-task-shots.js --python=<python.exe> [--width=1600] [--quality=82]
 *   node tools/fetch-task-shots.js --manifest-only         # 只重扫已有文件写 manifest
 *   node tools/fetch-task-shots.js --limit=20              # 冒烟
 */
const fs = require('fs');
const { wikiFetch } = require('./lib/wiki-fetch');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const GUIDES = path.join(REPO, 'data', 'task-guides.json');
const ASSETS = path.join(REPO, 'build', 'guide-assets.json');
const RAW = path.join(REPO, 'build', 'shot-raw');
const OUTDIR = path.join(REPO, 'data', 'task-shots');
const MANIFEST = path.join(OUTDIR, 'manifest.json');
const ENC_JOBS = path.join(RAW, 'jobs.json');
const ENC_OUT = path.join(RAW, 'enc-out.json');

const UA = 'SunMap (+https://github.com/SunLRikka/SunMap; open-source offline companion)';

const arg = (name, dflt) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}`));
  return a && a.includes('=') ? a.split('=')[1] : dflt;
};
const WIDTH = Number(arg('width', 1600));
const QUALITY = Number(arg('quality', 82));
const LIMIT = Number(arg('limit', 0)) || 0;
const PYTHON = arg('python', process.env.TARKOV_PYTHON || 'python');
const MANIFEST_ONLY = process.argv.includes('--manifest-only');

const extOf = (url) => (url.match(/\.([a-z0-9]+)(?:\?|$)/i) || [, 'webp'])[1].toLowerCase();

async function download(url, dst) {
  const r = await wikiFetch(url, { headers: { 'user-agent': UA }, timeoutMs: 20000 });
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error('未收到图片 HTTP ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length) throw new Error('empty');
  fs.writeFileSync(dst, buf);
}

function writeManifest(extra) {
  const files = fs.existsSync(OUTDIR) ? fs.readdirSync(OUTDIR).filter((f) => f.endsWith('.webp')) : [];
  const manifest = {};
  let bytes = 0;
  for (const f of files) {
    const s = fs.statSync(path.join(OUTDIR, f));
    bytes += s.size;
    manifest[f.replace(/\.webp$/, '')] = { file: f, bytes: s.size };
  }
  fs.writeFileSync(MANIFEST, JSON.stringify({ generatedAt: new Date().toISOString(), width: WIDTH, quality: QUALITY, count: files.length, bytes, ...extra, files: manifest }, null, 1));
  return { count: files.length, bytes };
}

(async () => {
  fs.mkdirSync(RAW, { recursive: true });
  fs.mkdirSync(OUTDIR, { recursive: true });

  if (MANIFEST_ONLY) {
    const m = writeManifest({});
    console.log(`[manifest] ${m.count} 张，${(m.bytes / 1024 / 1024).toFixed(1)} MB`);
    return;
  }

  const assets = JSON.parse(fs.readFileSync(ASSETS, 'utf8')).images;
  let list = assets;
  if (LIMIT) list = list.slice(0, LIMIT);
  console.log(`[shots] 待处理 ${list.length} 张（宽 ${WIDTH} q${QUALITY}）`);

  // ---- 1) 下载 ----
  let ok = 0;
  const failures = [];
  for (const a of list) {
    const raw = path.join(RAW, a.name + '.' + extOf(a.url));
    if (fs.existsSync(path.join(OUTDIR, a.name + '.webp')) || (fs.existsSync(raw) && fs.statSync(raw).size)) continue;
    if (ok >= 2) break;
    const url = 'https://www.eftarkov.com' + a.url;
    try {
      await download(url, raw);
      ok++;
    } catch (e) {
      failures.push({name:a.name, url, error:String(e.message).slice(0,160)});
      break;
    }
  }
  console.log('[dl] 本轮新增 ' + ok + ' 张，优先复用已缓存的图片。');

  const jobs = [];
  for (const a of list) {
    const ext = extOf(a.url);
    const raw = path.join(RAW, `${a.name}.${ext}`);
    if (!fs.existsSync(raw)) continue;
    const dst = path.join(OUTDIR, `${a.name}.webp`);
    if (fs.existsSync(dst) && fs.statSync(dst).size > 0) continue;
    if (a.kind === 'task') {
      // 任务配图很小，直接复制（保留可能的透明通道）
      fs.copyFileSync(raw, dst);
      continue;
    }
    jobs.push({ name: a.name, url: `https://www.eftarkov.com${a.url}`, src: raw, dst });
  }
  fs.writeFileSync(ENC_JOBS, JSON.stringify(jobs));
  console.log(`[enc] ${jobs.length} 张需要重编码 -> ${PYTHON}`);
  const r = spawnSync(PYTHON, [path.join('tools', 'lib', 'reencode.py'), path.relative(REPO, ENC_JOBS), String(WIDTH), String(QUALITY), path.relative(REPO, ENC_OUT)], { cwd: REPO, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.status !== 0) {
    console.error('[enc] 失败 exit=' + r.status);
    console.error(String(r.stderr).slice(0, 2000));
    process.exitCode = 1;
  }
  const enc = fs.existsSync(ENC_OUT) ? JSON.parse(fs.readFileSync(ENC_OUT, 'utf8')) : [];
  const encErr = enc.filter((x) => x.error);

  // ---- 3) manifest ----
  const sizes = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).sizes || {} : {};
  for (const x of enc) if (!x.error) sizes[x.name] = { w: x.w, h: x.h, bytes: x.bytes };
  const m = writeManifest({ sizes, failures });
  console.log(`[out] ${m.count} 张，${(m.bytes / 1024 / 1024).toFixed(1)} MB（重编码失败 ${encErr.length}，下载失败 ${failures.length}）`);
  if (failures.length) console.log('[fail] ' + failures.slice(0, 10).map((f) => f.name).join(', '));
})();
