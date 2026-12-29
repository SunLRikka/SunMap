'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createHash } = require('node:crypto');
const { createGameImeGuard, shouldRunGameImeGuard, REPO } = require('../src/game-ime-guard');

async function setup(t, platform = 'win32') {
  const directory = await fs.mkdtemp(path.join(__dirname, 'ime-test-'));
  const data = Buffer.from('test payload');
  const release = { version:'test', assetId:123, size:data.length, sha256:createHash('sha256').update(data).digest('hex') };
  const state = { downloads:0, children:[], bytes:data, status:200,
    file:path.join(directory,'optional','TarkovImeGuard-test.exe') };
  const guard = createGameImeGuard({directory,platform,release,
    downloadOptions: async () => ({
      acceleration: !!state.mirror, mirrors: [{ url: 'https://mirror.example/', enabled: true }],
      async netFetch(url, {signal, headers, cache, redirect, credentials}) {
        assert.equal(redirect, 'manual');
        assert.equal(credentials, 'omit');
        assert.equal(cache, 'no-store');
        assert.ok(signal);
        const official = REPO + '/releases/download/vtest/TarkovImeGuard.exe';
        const api = 'https://api.github.com/repos/SunLRikka/TarkovImeGuard/releases/assets/123';
        const mirror = 'https://mirror.example/' + official;
        assert.ok([official, api, mirror].includes(url));
        if (url === api) assert.equal(headers.Accept, 'application/octet-stream');
        state.downloads++;
        const status = url === official ? state.status : url === mirror ? state.mirror : state.fallback ?? state.status;
        if (status instanceof Error) throw status;
        return new Response(state.bytes, {status});
      },
    }),
    launch(file, args, opts) {
      assert.equal(file, state.file);
      assert.deepEqual(args, ['--stdio']);
      assert.equal(opts.windowsHide,true);
      const proc = Object.assign(new EventEmitter(), {stdin:new PassThrough(), stdout:new PassThrough(),
        kill() { this.stopped=true; this.stdout.end(); }});
      state.children.push(proc);
      return proc;
    }
  });
  t.after(async () => { guard.stop(); await fs.rm(directory,{recursive:true,force:true}); });
  return {guard,state};
}

test('下载直链失效时回退同一官方附件，回退仍校验摘要，限流时停止请求', async t => {
  const { guard, state } = await setup(t);
  state.status = 429;
  state.fallback = 200;
  await assert.rejects(guard.install(), /429/);
  assert.equal(state.downloads, 1);
  const valid = state.bytes;
  state.bytes = Buffer.alloc(valid.length);
  state.status = new Error('network');
  await assert.rejects(guard.install(), /校验/);
  await assert.rejects(fs.access(state.file));
  assert.equal(state.downloads, 3);
  state.status = 400;
  state.bytes = valid;
  const info = await guard.install();
  assert.ok(info.installed && !info.running);
  assert.equal(state.downloads, 5);
  assert.equal(state.children.length, 0);
});

test('直链和附件 API 都返回 400 时沿用更新器已启用的镜像，下载后仍需通过固定校验', async t => {
  const { guard, state } = await setup(t);
  state.status = 400;
  state.mirror = 200;
  assert.equal((await guard.install()).installed, true);
  assert.equal(state.downloads, 3);
  assert.equal(state.children.length, 0);
});

test('未下载、关闭、非 Windows 均不联网或启动，安装单飞且独立于启用', async t => {
  const {guard,state} = await setup(t);
  await guard.sync(false);
  await guard.sync(true);
  assert.equal(state.downloads,0);
  assert.equal((await guard.status()).installed,false);
  const results = await Promise.all([guard.install(),guard.install()]);
  assert.ok(results.every(s => s.installed && !s.running));
  await guard.install();
  assert.equal(state.downloads,1);
  assert.equal(state.children.length,0);
  const other = await setup(t,'linux');
  await assert.rejects(other.guard.install(),/Windows/);
  assert.equal(other.state.downloads,0);
});

test('下载大小、摘要或 HTTP 异常均不落盘，启动前再次校验', async t => {
  const {guard,state} = await setup(t);
  const valid = state.bytes;
  state.status=503;
  await assert.rejects(guard.install(),/503/);
  state.status=200;
  for (const bytes of [Buffer.alloc(valid.length + 1), Buffer.alloc(valid.length), valid.subarray(1)]) {
    state.bytes=bytes;
    await assert.rejects(guard.install(),/大小|校验/);
    await assert.rejects(fs.access(state.file));
  }
  state.bytes=valid;
  await guard.install();
  await fs.writeFile(state.file,Buffer.alloc(valid.length));
  await guard.sync(true);
  assert.equal(state.children.length,0);
  assert.equal((await guard.status()).installed,false);
});

test('启用助手时默认局外放行，可取消限制，离局中止校验并结束助手', async t => {
  const {guard,state} = await setup(t);
  await guard.install();
  const settings = {gameImeGuard:true};
  const sync = active => guard.sync(shouldRunGameImeGuard(settings, active));
  await sync(false);
  assert.equal(state.children.length, 0);
  const opening = sync(true);
  await sync(false);
  await opening;
  assert.equal(state.children.length, 0);
  await sync(true);
  assert.equal(state.children.length, 1);
  await sync(false);
  assert.ok(state.children[0].stopped);
  settings.gameImeRaidOnly = false;
  await sync(false);
  assert.equal(state.children.length, 2);
  settings.gameImeGuard = false;
  await sync(true);
  assert.ok(state.children[1].stopped);
  assert.equal(shouldRunGameImeGuard({},true), false);
});

test('取消待启动、握手、主动停止和意外退出均不留下助手', async t => {
  const {guard,state} = await setup(t);
  await guard.install();
  const pending=guard.sync(true);
  guard.stop();
  await pending;
  assert.equal(state.children.length,0);
  await guard.sync(true);
  await guard.sync(true);
  assert.equal(state.children.length,1);
  const child=state.children[0];
  child.stdout.write('ready\n');
  await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal(child.stdin.read()?.toString(),'check\n');
  await guard.sync(false);
  assert.ok(child.stopped);
  await guard.sync(true);
  state.children[1].emit('exit',1);
  const info=await guard.status();
  assert.ok(!info.running && info.failed);
});

test('离线导入拒绝篡改，成功后不改原件、不联网、不执行', async t => {
  const {guard, state} = await setup(t);
  const file = path.join(path.dirname(path.dirname(state.file)), 'manual.exe');
  await fs.writeFile(file, Buffer.alloc(state.bytes.length));
  await assert.rejects(guard.install(file), /校验/);
  assert.equal((await guard.status()).installed, false);
  await fs.writeFile(file, state.bytes);
  assert.ok((await guard.install(file)).installed);
  assert.deepEqual(await fs.readFile(file), state.bytes);
  assert.equal(state.downloads, 0);
  assert.equal(state.children.length, 0);
});
