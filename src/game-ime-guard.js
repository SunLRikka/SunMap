'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

const RELEASE = Object.freeze({
  version: '1.0.0', size: 11776,
  sha256: 'ffff10eb4c3214181e9fa62b137e5b15640b8640b33982ac1cc89cab571f2650',
});
const REPO = 'https://github.com/SunLRikka/TarkovImeGuard';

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

  async function download() {
    if (platform !== 'win32') throw new Error('仅支持 Windows');
    if (await installed()) return status();
    const response = await request(REPO + '/releases/download/v' + release.version + '/TarkovImeGuard.exe',
      { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('下载失败 HTTP ' + response.status);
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
  return { sync, stop, status, install: () => pending ||= download().finally(() => { pending = null; }) };
}

module.exports = { createGameImeGuard, RELEASE, REPO };
