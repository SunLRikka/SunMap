'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { updateSources, downloadAsset } = require('./update-check');

const RELEASE = Object.freeze({
  version: '1.0.0', size: 11776, assetId: 952813901,
  sha256: 'ffff10eb4c3214181e9fa62b137e5b15640b8640b33982ac1cc89cab571f2650',
});
const PROJECT = 'SunLRikka/TarkovImeGuard';
const REPO = 'https://github.com/' + PROJECT;

function createGameImeGuard({ directory, platform = process.platform, launch = spawn, downloadOptions = async () => ({ acceleration: false }),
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

  async function fetchRelease(target) {
    // 使用更新器的隔离会话、代理、手动重定向及用户启用的镜像。助手有自己固定的发布仓库和摘要。
    const opts = await downloadOptions();
    const official = REPO + '/releases/download/v' + release.version + '/TarkovImeGuard.exe';
    const assetBase = 'https://api.github.com/repos/' + PROJECT + '/releases/assets/';
    const errors = new Set();
    for (const source of updateSources(official, opts, release.assetId, assetBase)) {
      const result = await downloadAsset(source.url, target, {
        ...opts, mirrorOrigin: source.mirrorOrigin, timeoutMs: 15000,
        expectedSize: release.size, expectedSha256: release.sha256,
      });
      if (result.ok) return;
      const reason = result.error.replace(/^http-/, 'HTTP ');
      log('输入法助手 ' + new URL(source.url).host + ' ' + reason);
      if (result.error === 'sha256-mismatch' || result.error === 'size-mismatch') {
        throw new Error('助手文件大小或摘要校验失败，未安装');
      }
      errors.add(reason);
      if (result.error === 'http-429' || result.retryAfter || result.error === 'cancelled') break;
    }
    throw new Error('下载失败 ' + [...errors].join('、') + '。也可从发布页下载 TarkovImeGuard.exe，点击「从本地导入」。');
  }

  async function download(localFile) {
    if (platform !== 'win32') throw new Error('仅支持 Windows');
    if (await installed()) return status();
    if (localFile) {
      const info = await fs.lstat(localFile);
      if (!info.isFile() || info.size !== release.size) throw new Error('文件大小不符，请选择 v' + release.version + ' 的 TarkovImeGuard.exe');
    }
    await fs.mkdir(folder, { recursive: true });
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      if (localFile) await fs.copyFile(localFile, temp, fs.constants.COPYFILE_EXCL);
      else await fetchRelease(temp);
      if (!valid(await fs.readFile(temp))) throw new Error('助手校验失败，未安装');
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

function shouldRunGameImeGuard(settings, raidActive) {
  return settings?.gameImeGuard === true && (settings.gameImeRaidOnly === false || raidActive === true);
}

module.exports = { createGameImeGuard, shouldRunGameImeGuard, RELEASE, REPO };
