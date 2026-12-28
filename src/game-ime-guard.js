'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

const RELEASE = Object.freeze({
  version: '1.0.0', size: 11776, assetId: 952813901,
  sha256: 'ffff10eb4c3214181e9fa62b137e5b15640b8640b33982ac1cc89cab571f2650',
});
const PROJECT = 'SunLRikka/TarkovImeGuard';
const REPO = 'https://github.com/' + PROJECT;

function createGameImeGuard({ directory, platform = process.platform, launch = spawn, request = fetch,
  release = RELEASE, log = () => {} }) {
  const folder = path.join(directory, 'optional');
  const file = path.join(folder, 'TarkovImeGuard-' + release.version + '.exe');
  let child, timer, generation = 0, pending, failed = false;
  const valid = bytes => bytes.length === release.size && createHash('sha256').update(bytes).digest('hex') === release.sha256;

  async function installed() {
    try {
      const info = await fs.lstat(file);
      return info.isFile() && info.size === release.size && valid(await fs.readFile(file));
    } catch { return false; }
  }

  async function status() {
    return { supported: platform === 'win32', installed: await installed(), running: !!child, failed, version: release.version };
  }

  async function fetchRelease() {
    // 发布页直链会跳转到临时地址，有玩家收到了 HTTP 400。只回退到同一附件的官方 API，
    // 两条路径均禁用缓存，下游共用随版本固定的长度和摘要校验。
    const urls = [REPO + '/releases/download/v' + release.version + '/TarkovImeGuard.exe'];
    if (release.assetId) urls.push('https://api.github.com/repos/' + PROJECT + '/releases/assets/' + release.assetId);
    const errors = [];
    for (const url of urls) {
      try {
        // 部分网络缓存会复用过期的 GitHub 签名重定向，即使客户端指定了 no-store。
        const response = await request(url + '?download=' + randomUUID(), { signal: AbortSignal.timeout(15000), cache: 'no-store',
          headers: { Accept: 'application/octet-stream' } });
        if (response.ok) return response;
        log('输入法助手 ' + new URL(url).host + ' HTTP ' + response.status);
        errors.push('HTTP ' + response.status);
        await response.body?.cancel?.();
        if (response.status === 429 || response.headers?.get('Retry-After')) break;
      } catch (error) {
        errors.push(error.name === 'TimeoutError' ? '超时' : '网络异常');
      }
    }
    throw new Error('下载失败 ' + [...new Set(errors)].join('、') + '。也可从发布页下载 TarkovImeGuard.exe，点击「从本地导入」。');
  }

  async function download(localFile) {
    if (platform !== 'win32') throw new Error('仅支持 Windows');
    if (await installed()) return status();
    if (localFile) {
      const info = await fs.lstat(localFile);
      if (!info.isFile() || info.size !== release.size) throw new Error('文件大小不符，请选择 v' + release.version + ' 的 TarkovImeGuard.exe');
    }
    const response = localFile ? { body: require('node:fs').createReadStream(localFile) } : await fetchRelease();
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > release.size) throw new Error('助手文件大小异常');
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (!valid(data)) throw new Error('助手校验失败，未安装');
    await fs.mkdir(folder, { recursive: true });
    const temp = file + '.' + randomUUID() + '.part';
    try {
      await fs.writeFile(temp, data, { flag: 'wx' });
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true });
    }
    failed = false;
    return status();
  }

  function stop() {
    generation++;
    clearTimeout(timer);
    const previous = child;
    child = null;
    previous?.kill();
  }

  async function sync(enabled) {
    if (enabled !== true || platform !== 'win32') return stop();
    if (child) return;
    // 校验期间可能取消勾选或退出。安装目录由用户写入，启动前重新核对随版本固定的摘要。
    const id = ++generation;
    const ok = await installed();
    if (id !== generation || !ok) return;
    function onFailure() {
      if (id !== generation) return;
      failed = true;
      stop();
      log('[ime] 输入法助手已停止');
    }
    try {
      const proc = launch(file, ['--stdio'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      child = proc;
      failed = false;
      proc.once('error', onFailure);
      proc.once('exit', onFailure);
      proc.stdin.on('error', onFailure);
      proc.stdout.on('error', onFailure);
      createInterface({ input: proc.stdout }).on('line', line => {
        if (child !== proc || line !== 'ready') return;
        clearTimeout(timer);
        timer = setTimeout(() => { if (child === proc) proc.stdin.write('check\n'); }, 350);
      });
    } catch { onFailure(); }
  }
  return { sync, stop, status, install: localFile => pending ||= download(localFile).finally(() => { pending = null; }) };
}

module.exports = { createGameImeGuard, RELEASE, REPO };
