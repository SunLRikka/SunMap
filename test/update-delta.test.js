'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generateKeyPairSync, sign } = require('node:crypto');
const { MANIFEST_NAME } = require('../src/update-signature');
const { digest, restoreZip } = require('../src/update-delta');
const { checkHistory, downloadRelease, normalizeRelease, proxyConfig, downloadAsset } = require('../src/update-check');
const { buildDelta } = require('../tools/make-release-delta');
const { walk, writeZip } = require('../tools/make-release-zip');

function fixture(t, { noDelta = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-delta-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'installed'), next = path.join(dir, 'candidate');
  for (const target of [root, next]) {
    fs.mkdirSync(path.join(target, 'resources', 'app.asar.unpacked'), { recursive: true });
    fs.writeFileSync(path.join(target, 'main.dll'), Buffer.alloc(16384, 5));
    fs.writeFileSync(path.join(target, 'resources', 'app.asar.unpacked', 'fresh.js'), target === next ? 'new' : 'old');
    fs.writeFileSync(path.join(target, 'resources', 'LICENSE-SunMap.txt'), target === next ? 'updated credits' : 'old credits');
  }
  const src = path.join(dir, 'source.zip'), dest = path.join(dir, 'out.zip'), delta = path.join(dir, 'offer.delta');
  writeZip(walk(next), src);
  const zip = fs.readFileSync(src);
  const from = '2.7.0', to = '2.8.0';
  const manifest = buildDelta(root, src, from, to, delta);
  assert.ok(manifest.files.every(f => f.after.length === 64));
  const patch = fs.readFileSync(delta);
  const asset = (name, data) => ({ name, size: data.length, browser_download_url: 'https://github.com/SunLRikka/SunMap/releases/download/v2.8.0/' + name });
  const assets = [asset('SunMap-2.7.0-to-2.8.0-win-x64.delta', patch), asset('SunMap-2.8.0-win-x64.zip', zip)];
  const meta = { tag_name: 'v' + to, assets, body: `${digest(zip)}  ${assets[1].name}\n${digest(patch)}  ${assets[0].name}` };
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const payload = JSON.stringify({ schema: 1, version: to, assets: assets.map(({ name, size }, i) =>
    ({ name, size, sha256: digest(i ? zip : patch) })).filter(a => !noDelta || a.name.endsWith('.zip')) });
  const envelope = { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
  const transport = (fetch, opts = {}) => ({
    acceleration: false, verificationKey: publicKey, ...opts,
    netFetch: (url, request) => url.endsWith(MANIFEST_NAME) ? Response.json(envelope) : fetch(url, request),
  });
  return { root, next, dest, delta, from, to, zip, patch, meta, envelope, transport,
    release: normalizeRelease(meta, from), size: zip.length, sha256: digest(zip) };
}

test('signed delta carries updated license text and only matches the intended source and target', async t => {
  const f = fixture(t);
  assert.equal(normalizeRelease(f.meta, '2.6.9').delta, undefined);
  assert.equal(normalizeRelease({ ...f.meta, body: f.meta.body.split('\n')[0] }, f.from).delta, undefined);
  const result = await downloadRelease(f.release, f.dest, f.root, f.transport(async url => {
    assert.match(url, /\.delta$/);
    return new Response(f.patch);
  }));
  assert.equal(result.incremental, true);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
  assert.equal(fs.existsSync(f.dest + '.delta'), false);
  assert.equal(fs.readFileSync(path.join(f.root, 'resources/app.asar.unpacked/fresh.js'), 'utf8'), 'old');
});

test('installation root aliases work while a nested link outside the root is rejected', async t => {
  const f = fixture(t);
  const alias = path.join(path.dirname(f.root), 'installation-link');
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  fs.symlinkSync(f.root, alias, linkType);
  // Some local Windows runtimes create the junction but deny traversing it.
  // Check the fixture before invoking restoreZip. GitHub Actions must exercise both assertions.
  if (process.platform === 'win32' && !process.env.GITHUB_ACTIONS) {
    try {
      await fs.promises.realpath(alias);
    } catch (error) {
      if (error.code !== 'UNKNOWN') throw error;
      t.skip('Windows runtime cannot traverse the newly created directory junction');
      return;
    }
  }
  await restoreZip({ ...f, root: alias });
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
  const outside = path.join(path.dirname(f.root), 'outside');
  const resources = path.join(f.root, 'resources');
  fs.renameSync(resources, outside);
  fs.symlinkSync(outside, resources, linkType);
  await assert.rejects(restoreZip({ ...f, root: alias }), /delta-base/);
});

test('changed runtime, corrupted delta and wrong local base fail closed or fall back to verified full ZIP', async t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, 'main.dll'), 'changed');
  assert.equal(buildDelta(f.root, path.join(path.dirname(f.dest), 'source.zip'), f.from, f.to, f.delta), null);
  await assert.rejects(restoreZip(f), /delta-base/);
  for (const patch of [f.patch, Buffer.from('broken')]) {
    const urls = [];
    const result = await downloadRelease(f.release, f.dest, f.root, f.transport(async url => {
      urls.push(url); return new Response(url.endsWith('.delta') ? patch : f.zip);
    }));
    assert.equal(result.ok, true);
    assert.deepEqual(urls.map(u => path.extname(u)), ['.delta', '.zip']);
    assert.deepEqual(fs.readFileSync(f.dest), f.zip);
  }
});

test('首个有效下载源就绪后无需等待慢探测，成功后取消其余探测', async t => {
  const f = fixture(t);
  const direct = f.release.asset.browser_download_url;
  let cancelled = 0, beforeTimeout = false;
  const result = await downloadRelease(f.release, f.dest, null, f.transport(async (url, { headers, signal }) => {
    if (headers.Range && url !== direct) {
      return new Promise((resolve, reject) => signal.addEventListener('abort', () => {
        cancelled++;
        reject(signal.reason);
      }, { once: true }));
    }
    if (!headers.Range) beforeTimeout = cancelled === 0;
    return new Response(f.zip);
  }, { acceleration: true, probeGraceMs: 1, probeTimeoutMs: 2000 }));
  assert.equal(result.ok, true);
  assert.ok(beforeTimeout);
  assert.ok(cancelled > 0);
  await result.verifyReady(f.dest);
});

test('分块构建、增量还原和安装线程保留大文件内容与桥接包布局', async t => {
  const f = fixture(t);
  const { prepareInstall } = require('../src/update-apply');
  const block = Buffer.alloc(5 * 1024 * 1024 + 71, 13);
  for (const dir of [f.root, f.next]) {
    fs.writeFileSync(path.join(dir, 'main.dll'), block);
    // 旧版补丁只能复用未压缩文件。补上可复用的本地文件，验证新旧两种 ZIP 条目共存。
    fs.writeFileSync(path.join(dir, 'runtime.dll'), block.subarray(0, 16384));
  }
  fs.writeFileSync(path.join(f.next, 'resources', 'app.pak'), 'bridge');
  const zip = f.dest + '.zip';
  writeZip(walk(f.next), zip);
  const manifest = buildDelta(f.root, zip, f.from, f.to, f.delta);
  assert.ok(manifest);
  assert.equal(manifest.format,1);
  await restoreZip({ ...f, ...manifest });
  assert.ok(fs.readFileSync(f.dest).equals(fs.readFileSync(zip)));
  const staging = f.dest + '.stage';
  const result = await prepareInstall(f.dest, staging, f.root);
  assert.equal(result.ok, true, result.error);
  assert.equal(fs.readFileSync(path.join(staging, 'resources', 'app.pak'), 'utf8'), 'bridge');
  assert.ok(fs.readFileSync(path.join(staging, 'main.dll')).equals(block));
  const failed = await prepareInstall(f.dest + '.missing', staging, f.root);
  assert.equal(failed.stage, 'extract-failed');
  assert.ok(!fs.existsSync(staging));
});

test('concurrent probes choose the fastest ZIP source, skip HTML, and fail over after a stall', async t => {
  const f = fixture(t);
  const original = f.release.asset.browser_download_url;
  const mirror = 'https://ghfast.top/' + original;
  const fake = 'https://gh-proxy.com/' + original;
  const seen = [], probed = [];
  let releaseProbes;
  const allStarted = new Promise(resolve => { releaseProbes = resolve; });
  const html = () => new Response('<html>Access denied</html>');
  const result = await downloadRelease(f.release, f.dest, null, f.transport(async (url, { headers, signal }) => {
    if (headers.Range) {
      probed.push(url);
      if (probed.length === 4) releaseProbes();
      await allStarted;
      if (url === mirror) return new Response(f.zip);
      if (url === original) {
        await new Promise(resolve => setTimeout(resolve, 30));
        return new Response(f.zip);
      }
      return html();
    }
    seen.push(url);
    if (url === fake) return html();
    if (url === original) return new Response(f.zip);
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(f.zip.subarray(0, 8));
      signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
    } }));
  }, { acceleration: true, idleTimeoutMs: 65 }));
  assert.equal(result.ok, true);
  assert.equal(probed.length, 4);
  assert.deepEqual(seen, [mirror, original]);
  await result.verifyReady(f.dest);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
});

test('one altered byte in a signed ZIP stops installation and removes the partial file', async t => {
  const f = fixture(t);
  const changed = Buffer.from(f.zip);
  changed[changed.length - 1] ^= 1;
  const valid = await downloadRelease(f.release, f.dest, null, f.transport(async () => new Response(f.zip)));
  assert.equal(valid.ok, true);
  await valid.verifyReady(f.dest);
  fs.writeFileSync(f.dest, changed);
  await assert.rejects(valid.verifyReady(f.dest), /signature-file-mismatch/);
  fs.unlinkSync(f.dest);
  const corrupt = await downloadRelease(f.release, f.dest, null, f.transport(async () => new Response(changed)));
  assert.equal(corrupt.error, 'signature-file-mismatch');
  assert.equal(fs.existsSync(f.dest + '.part'), false);
  assert.equal(fs.existsSync(f.dest), false);
});

test('回退的签名和完整包可从 GitHub 资产 API 下载，短探测失败仍可验签安装', async t => {
  const f = fixture(t);
  const zip = { ...f.release.asset, id: 102 };
  const signature = { name: MANIFEST_NAME, size: 455, id: 101,
    browser_download_url: zip.browser_download_url.replace(zip.name, MANIFEST_NAME) };
  const meta = { ...f.meta, draft: false, prerelease: false, assets: [zip, signature] };
  const history = await checkHistory({ currentVersion: '2.9.0', requireSignature: true,
    acceleration: false, netFetch: async () => Response.json([meta]) });
  const [release] = history.versions;
  const binary = [];
  const result = await downloadRelease(release, f.dest, f.root, {
    acceleration: false,
    verificationKey: f.transport().verificationKey,
    netFetch: async (url, { headers }) => {
      if (url === signature.browser_download_url || url === zip.browser_download_url) {
        return new Response(null, { status: 503 });
      }
      assert.match(url, /^https:\/\/api\.github\.com\/repos\/SunLRikka\/SunMap\/releases\/assets\/10[12]$/);
      assert.equal(headers.Accept, 'application/octet-stream');
      if (url.endsWith('/101')) return Response.json(f.envelope);
      if (headers.Range) return new Response(null, { status: 416 });
      binary.push(url);
      return new Response(f.zip);
    },
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(binary.length, 1);
  await result.verifyReady(f.dest);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
});

test('常规更新在签名链接失败及全部短探测超时后仍可从官方源完成校验', async t => {
  const f = fixture(t);
  const zip = { ...f.release.asset, id: 102 };
  const signature = { name: MANIFEST_NAME, size: 455, id: 101,
    browser_download_url: zip.browser_download_url.replace(zip.name, MANIFEST_NAME) };
  const release = normalizeRelease({ ...f.meta, assets: [zip, signature] }, f.from);
  const result = await downloadRelease(release, f.dest, null, {
    acceleration: true,
    verificationKey: f.transport().verificationKey,
    netFetch: async (url, { headers }) => {
      if (url === signature.browser_download_url) return new Response(null, { status: 502 });
      if (url.endsWith('/101')) return Response.json(f.envelope);
      if (headers.Range) throw new Error('timeout');
      assert.equal(url, zip.browser_download_url);
      return new Response(f.zip);
    },
  });
  assert.equal(result.ok, true, result.error);
  await result.verifyReady(f.dest);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
});

test('slow transfers and HTML returned after a successful probe both switch sources', async t => {
  const f = fixture(t);
  const direct = f.release.asset.browser_download_url;
  const first = 'https://ghfast.top/' + direct;
  const second = 'https://gh-proxy.com/' + direct;
  const downloads = [], failures = [];
  const result = await downloadRelease(f.release, f.dest, null, f.transport(async (url, { headers }) => {
    if (headers.Range) {
      if (!url.startsWith('https://gh-proxy.org/')) {
        const delay = url === first ? 0 : url === second ? 20 : 60;
        await new Promise(resolve => setTimeout(resolve, delay));
        return new Response(f.zip);
      }
      return new Response(null, { status: 503 });
    }
    downloads.push(url);
    if (url === direct) return new Response(f.zip);
    if (url === second) return new Response('<html>Download failed</html>');
    let timer;
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(f.zip.subarray(0, 5));
        timer = setInterval(() => controller.enqueue(Buffer.from([0])), 8);
      },
      cancel() { clearInterval(timer); },
    }));
  }, { acceleration: true, speedWindowMs: 55, idleTimeoutMs: 250,
    onMirrorFallback: (_source, error) => failures.push(error) }));
  assert.equal(result.ok, true);
  assert.deepEqual(downloads, [first, second, direct]);
  assert.deepEqual(failures, ['source-too-slow', 'invalid-asset-content']);
  assert.equal(fs.existsSync(f.dest + '.part'), false);
});

test('missing, malformed and invalid signatures stop before requesting the ZIP', async t => {
  const f = fixture(t);
  for (const [error, response] of [
    ['signature-missing', () => new Response(null, { status: 404 })],
    ['signature-format', () => Response.json({ signature: 'malformed' })],
    ['signature-invalid', () => Response.json({ ...f.envelope, payload: f.envelope.payload + ' ' })],
  ]) {
    const result = await downloadRelease(f.release, f.dest, null, {
      ...f.transport(async () => {}),
      netFetch: async url => {
        assert.ok(url.endsWith(MANIFEST_NAME));
        return response();
      },
    });
    assert.equal(result.error, error);
    assert.equal(fs.existsSync(f.dest + '.part'), false);
  }
});

test('cancel clears temporary files, never triggers full fallback, retry reports speed', async t => {
  const f = fixture(t), ctrl = new AbortController();
  const seen = [];
  const result = await downloadRelease(f.release, f.dest, f.root,
    f.transport(async url => { seen.push(url); return new Response(f.patch); },
      { signal: ctrl.signal, onProgress: p => { if (p.got) ctrl.abort(); } }));
  assert.equal(result.error, 'cancelled');
  assert.equal(seen.length, 1);
  assert.ok(!fs.existsSync(f.dest + '.delta.part'));
  let speed;
  const retry = await downloadAsset(f.release.asset.browser_download_url, f.dest, { expectedSha256: f.sha256,
    netFetch: async () => new Response(f.zip, { headers: { 'content-length': String(f.size) } }),
    onProgress: p => { speed = p.speed; } });
  assert.equal(retry.ok, true);
  assert.ok(speed > 0);
});

test('update proxy modes reject credentials, paths, and malformed rules', () => {
  assert.deepEqual(proxyConfig(), { mode: 'system' });
  assert.deepEqual(proxyConfig('direct'), { mode: 'direct' });
  for (const address of ['http://127.0.0.1:7897', 'socks5://localhost:1080', 'https://[::1]:443']) {
    assert.deepEqual(proxyConfig('manual', address), { mode: 'fixed_servers', proxyRules: address });
  }
  for (const address of ['http://name:pw@host:80', 'file://host:10', 'http://host:0', 'http://host:99999', 'http://x:80/path', '']) {
    assert.throws(() => proxyConfig('manual', address), /invalid-proxy/);
  }
});

test('换图标后复用平移的相同资源，真实变化超过上限仍退回全包', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sunmap-resource-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'installed'), candidate = path.join(dir, 'candidate');
  fs.mkdirSync(root);
  fs.mkdirSync(candidate);
  const src = path.join(dir, 'release.zip'), delta = path.join(dir, 'release.delta');
  const tail = Buffer.alloc(2 * 1024 * 1024);
  for (let i = 0; i < tail.length; i++) tail[i] = i % 251;
  const exe = path.join(candidate, 'SunMap.exe');
  fs.writeFileSync(path.join(root, 'SunMap.exe'), tail);
  fs.writeFileSync(exe, Buffer.concat([Buffer.alloc(83001, 2), tail]));
  writeZip(walk(candidate), src);
  const from = '3.0.0', to = '3.1.0';
  const manifest = buildDelta(root, src, from, to, delta);
  assert.ok(manifest && fs.statSync(delta).size < tail.length / 2);
  const dest = path.join(dir, 'restored.zip');
  await restoreZip({ root, from, to, delta, dest, sha256: manifest.sha256, size: manifest.size });
  assert.equal(digest(fs.readFileSync(dest)), digest(fs.readFileSync(src)));
  fs.writeFileSync(exe, Buffer.alloc(tail.length + 83001, 1));
  const other = path.join(dir, 'other.zip');
  writeZip(walk(candidate), other);
  assert.equal(buildDelta(root, other, from, to, delta), null);
});

function chainFixture(t) {
  const f = fixture(t);
  const dir = path.dirname(f.root);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const archive = path.join(f.next, 'resources');
  const latest = '2.10.0';
  const resources = new Map();
  const envelopeFor = payload => ({ payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') });
  let from = f.from;
  let root = f.root;
  let release;
  let zip;
  for (const to of [f.to, '2.9.0', latest]) {
    const asarHeader = Buffer.from(JSON.stringify({ files: { 'version.txt': { offset: '0', size: to.length } } }));
    const prefix = Buffer.alloc(16);
    prefix.writeUInt32LE(asarHeader.length + 8, 4);
    prefix.writeUInt32LE(asarHeader.length, 12);
    fs.writeFileSync(path.join(archive, 'app.asar'), Buffer.concat([prefix, asarHeader, Buffer.from(to)]));
    fs.writeFileSync(path.join(archive, 'app.asar.unpacked/fresh.js'), to);
    const targetZip = path.join(dir, to + '.zip');
    const targetDelta = path.join(dir, to + '.delta');
    fs.renameSync(path.join(archive, 'app.asar'), path.join(archive, 'app.pak'));
    writeZip(walk(f.next), targetZip);
    fs.renameSync(path.join(archive, 'app.pak'), path.join(archive, 'app.asar'));
    assert.ok(buildDelta(root, targetZip, from, to, targetDelta));
    zip = fs.readFileSync(targetZip);
    const base = 'https://github.com/SunLRikka/SunMap/releases/download/v' + to + '/';
    const assets = [
      ['SunMap-' + to + '-win-x64.zip', zip],
      ['SunMap-' + from + '-to-' + to + '-win-x64.delta', fs.readFileSync(targetDelta)],
    ].map(([name, bytes]) => {
      resources.set(base + name, bytes);
      return { name, size: bytes.length, sha256: digest(bytes), browser_download_url: base + name };
    });
    const payload = JSON.stringify({ schema: 1, version: to, assets });
    resources.set(base + MANIFEST_NAME, envelopeFor(payload));
    release = normalizeRelease({ tag_name: 'v' + to, assets, body: assets.map(a => a.sha256 + '  ' + a.name).join('\n') }, f.from);
    root = path.join(dir, 'base-' + to);
    fs.cpSync(f.next, root, { recursive: true });
    from = to;
  }
  const downloads = [];
  const fallback = [];
  const opts = {
    acceleration: false, verificationKey: publicKey, onFallback: reason => fallback.push(reason),
    netFetch: async (url, { headers }) => {
      const value = resources.get(url);
      if (!value) return new Response(null, { status: 404 });
      if (url.endsWith(MANIFEST_NAME)) return Response.json(value);
      if (!headers.Range) downloads.push(url.split('/').at(-1));
      return new Response(value);
    },
  };
  return { ...f, dir, resources, release, zip, downloads, fallback, opts, envelopeFor };
}

test('跨过两个版本只下载签名差量，临时重建且保留原安装', async t => {
  const f = chainFixture(t);
  const result = await downloadRelease(f.release, f.dest, f.root, f.opts);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.incremental, true);
  assert.equal(f.downloads.length, 3);
  assert.ok(f.downloads.every(name => name.endsWith('.delta')));
  await result.verifyReady(f.dest);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
  assert.equal(fs.readFileSync(path.join(f.root, 'resources/app.asar.unpacked/fresh.js'), 'utf8'), 'old');
  assert.ok(!fs.readdirSync(f.dir).some(name => name.startsWith('.update-chain-')));
});

test('跨版本链的历史清单验签失败时拒绝下载任何差量', async t => {
  const f = chainFixture(t);
  const [url, envelope] = [...f.resources].find(([url]) => url.endsWith('/v2.9.0/' + MANIFEST_NAME));
  f.resources.set(url, { ...envelope, payload: envelope.payload + ' ' });
  const result = await downloadRelease(f.release, f.dest, f.root, f.opts);
  assert.equal(result.error, 'signature-invalid');
  assert.deepEqual(f.downloads, []);
  assert.equal(fs.existsSync(f.dest), false);
});

test('跨版本链的已安装文件损坏时回退到签名完整包', async t => {
  const f = chainFixture(t);
  fs.writeFileSync(path.join(f.root, 'main.dll'), '已修改');
  const result = await downloadRelease(f.release, f.dest, f.root, f.opts);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(f.fallback, ['delta-base']);
  assert.match(f.downloads.at(-1), /\.zip$/);
  await result.verifyReady(f.dest);
  assert.deepEqual(fs.readFileSync(f.dest), f.zip);
  assert.ok(!fs.readdirSync(f.dir).some(name => name.startsWith('.update-chain-')));
});

test('跨版本差量累计大于完整包时只下载完整包', async t => {
  const f = chainFixture(t);
  for (const [url, envelope] of f.resources) {
    if (!url.endsWith(MANIFEST_NAME)) continue;
    const manifest = JSON.parse(envelope.payload);
    const delta = manifest.assets.find(asset => asset.name.endsWith('.delta'));
    delta.size = Math.ceil(f.zip.length / 2);
    f.resources.set(url, f.envelopeFor(JSON.stringify(manifest)));
  }
  const result = await downloadRelease(f.release, f.dest, f.root, f.opts);
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(f.downloads, [f.release.asset.name]);
  await result.verifyReady(f.dest);
});

for (const scenario of ['命中增量包','无增量包回退完整包','增量探测失败回退完整包']) {
  test('更新进度 · ' + scenario + '，探测时不预报完整包大小', async t => {
    const { updateProgress } = await import('../renderer/common/update-progress.js');
    const chain = scenario.startsWith('增量探测失败');
    const f = chain ? chainFixture(t) : fixture(t, {noDelta:scenario.startsWith('无')});
    const trace = [{ layer:'probe' }];
    const opts = chain ? f.opts : f.transport(async url => new Response(url.endsWith('.delta') ? f.patch : f.zip));
    const fetch = opts.netFetch;
    let failed = 0;
    opts.netFetch = async (url,options) => {
      if (chain && url.endsWith('/v2.9.0/'+MANIFEST_NAME)) {
        failed++;
        assert.equal(trace.length,1);
        throw Error('历史清单暂不可用');
      }
      return fetch(url,options);
    };
    opts.onProgress = state => trace.push(state);
    const result = await downloadRelease(f.release, f.dest, f.root, opts);
    assert.ok(result.ok,result.error);
    if (chain) assert.ok(failed);
    const first = updateProgress(trace[0]);
    assert.equal(first.text,'正在检查增量更新…');
    assert.equal(first.active,false);
    assert.equal(updateProgress({total:f.zip.length}).text,first.text);
    const active = trace.filter(p => updateProgress(p).active);
    assert.ok(active.length);
    const delta = scenario.startsWith('命中');
    for (const p of active) {
      assert.equal(p.layer,delta?'delta':'full');
      assert.equal(p.total,delta?f.patch.length:f.zip.length);
      assert.ok(updateProgress(p).text.startsWith('正在下载'+(delta?'增量包':'完整包')+'（'));
    }
    assert.doesNotMatch(trace.map(p=>updateProgress(p).text).join(' '),/完整包.*增量包/);
  });
}
