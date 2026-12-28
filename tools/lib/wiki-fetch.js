'use strict';

// 仅供维护脚本使用。任务、钥匙、剧情和地图可能在不同进程读同一页。
// 先复用公开页面，再按站点限额申请一次请求。中断后靠缓存续查，不让全量命令从头重抓。
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');

const MINUTE = 60000;
const paused = message => Object.assign(new Error('中文 Wiki 暂停抓取，' + message), { wikiPaused: true });
function createWikiFetch({ dir = path.resolve(__dirname, '../../output/wiki-cache'),
  request = globalThis.fetch, now = Date.now, wait = sleep } = {}) {
  const stateFile = path.join(dir, 'requests.json');
  const lock = path.join(dir, 'request.lock');
  let tail = Promise.resolve();
  async function read(url, { timeoutMs = 20000, headers, variant = '' } = {}) {
    const target = new URL(url);
    if (target.origin !== 'https://www.eftarkov.com' || target.username || target.password) throw Error('中文 Wiki 地址无效');
    const name = createHash('sha256').update(target.href + '\n' + variant).digest('hex');
    const file = path.join(dir, name);
    await fs.mkdir(dir, { recursive: true });
    try {
      const info = await fs.stat(file);
      if (info.size && now() - info.mtimeMs < (variant ? 30 * MINUTE : 7 * 24 * 60 * MINUTE)) {
        const bytes = await fs.readFile(file);
        const end = bytes.indexOf(10);
        const { type, status, size } = JSON.parse(bytes.toString('utf8', 0, end));
        if (size === bytes.length - end - 1 && (status === 200 || now() - info.mtimeMs < 360 * MINUTE)) {
          return new Response(bytes.subarray(end + 1), { status, headers: { 'content-type': type } });
        }
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    try {
      await fs.mkdir(lock);
    } catch (e) {
      if (e.code === 'EEXIST') throw paused('已有维护脚本在读取');
      throw e;
    }
    // 中断维护命令也要撤销本进程的占用。只清理本次独占创建的空目录。
    const unlock = () => require('node:fs').rmdirSync(lock);
    process.once('exit', unlock);
    try {
      let state = { times: [] };
      try { state = JSON.parse(await fs.readFile(stateFile, 'utf8')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (state.until > now()) throw paused('冷却至 ' + new Date(state.until).toISOString());
      delete state.until;
      state.times = state.times.filter(t => now() - t < 30 * MINUTE);
      if (state.times.length >= 2) throw paused('半小时内已请求两次，已缓存的资料可继续使用');
      const delay = (state.times.at(-1) ?? -30000) + 30000 - now();
      if (delay > 0) await wait(delay);
      state.times.push(now());
      const save = () => fs.writeFile(stateFile, JSON.stringify(state));
      await save();
      try {
        const response = await request(target.href, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
          headers: { 'user-agent': 'SunMap (+https://github.com/SunLRikka/SunMap)', ...headers } });
        const retry = response.headers.get('retry-after');
        const type = response.headers.get('content-type') || '';
        const body = Buffer.from(await response.arrayBuffer());
        if (retry || [401, 403, 429, 503, 579].includes(response.status) ||
            /overload\s+limit/i.test(body.toString('utf8', 0, 65536))) {
          const until = Number.isFinite(Number(retry)) ? now() + Number(retry) * 1000 : Date.parse(retry);
          state.until = Math.max(now() + 360 * MINUTE, until || 0);
          throw paused('站点限流 HTTP ' + response.status);
        }
        const status = response.status;
        if (status !== 404 && (status !== 200 || !body.length)) throw paused('HTTP ' + status);
        if (status === 200 && /^\/(?:uploads|assets)\//.test(target.pathname) && !type.startsWith('image/')) throw paused('未收到图片');
        const header = Buffer.from(JSON.stringify({ type, status, size: body.length }) + '\n');
        const part = file + '.part';
        try {
          await fs.writeFile(part, Buffer.concat([header, body]));
          await fs.rename(part, file);
        } finally {
          await fs.rm(part, { force: true });
        }
        return new Response(body, { status, headers: { 'content-type': type } });
      } catch (e) {
        state.until ||= now() + 30 * MINUTE;
        await save();
        throw e.wikiPaused ? e : paused(e.message);
      }
    } finally {
      process.off('exit', unlock);
      unlock();
    }
  }
  return (url, options) => {
    const result = tail.then(() => read(url, options));
    tail = result.catch(() => {});
    return result;
  };
}

const wikiFetch = createWikiFetch();
module.exports = { wikiFetch, createWikiFetch };

// Python 维护脚本使用同一份缓存和请求计数。
if (require.main === module) wikiFetch(process.argv[2]).then(async response => {
  if (!response.ok) { process.exitCode = 4; return; }
  process.stdout.write(Buffer.from(await response.arrayBuffer()));
}).catch(e => { console.error(e.message); process.exitCode = 1; });
