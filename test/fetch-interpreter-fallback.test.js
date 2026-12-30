'use strict';

/**
 * chihaya 版修复：跳蚤价格刷新失败的真因不是"离线"，而是子进程解释器崩溃
 * （退出码 3221225477 = 0xC0000005 访问冲突）。用户日志里 5 个 fetch 脚本全在
 * ~65ms 内崩、stderr 为空，就是解释器本身崩了。
 *
 * 修法：① 探测多个 node 候选 ② 崩溃自动换解释器重试 ③ 日志说真话。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf-8');

test('首次刷新异步探测，重叠和后续刷新复用同一批候选，系统 Node 不可用仍有兜底', async () => {
  const source = main.slice(main.indexOf('let nodeBinProbe'), main.indexOf('/** 单次尝试：用指定解释器'));
  assert.doesNotMatch(source, /execFileSync|existsSync/);
  assert.match(main, /const cands = await resolveNodeBin\(\)/);
  const calls = [], logs = [];
  const process = { env: { PROGRAMFILES: 'C:\\Program Files' }, execPath: 'SunMap.exe' };
  const resolve = require('node:vm').runInNewContext(source + '\nresolveNodeBin', {
    path: path.win32, process, promisify: require('node:util').promisify,
    appLog: line => logs.push(line),
    execFile(bin, args, opts, done) { calls.push({ bin, args, opts, done }); },
  });
  const first = resolve();
  assert.strictEqual(resolve(), first);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].bin, 'node');
  calls[0].done(new Error('ENOENT'));
  await new Promise(resolve => setImmediate(resolve));
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[1].bin, path.win32.join(process.env.PROGRAMFILES, 'nodejs', 'node.exe'));
  for (const { args, opts } of calls) {
    assert.deepStrictEqual(Array.from(args), ['--version']);
    assert.ok(opts.windowsHide && opts.timeout > 0);
  }
  calls[1].done(null, 'v22');
  const candidates = await first;
  assert.deepStrictEqual(Array.from(candidates, c => c.node), [calls[1].bin, process.execPath]);
  assert.strictEqual(await resolve(), candidates);
  assert.strictEqual(logs.length, 1);
  assert.strictEqual(calls.length, 2);
});

test('解释器探测：PATH + 常见安装路径 + Electron 兜底，不是一个 node 走到底', () => {
  const fn = main.slice(main.indexOf('function resolveNodeBin()'), main.indexOf('function resolveNodeBin()') + 1400);
  assert.match(fn, /PROGRAMFILES/, '没探测 Program Files 下的 node');
  assert.match(fn, /LOCALAPPDATA/, '没探测 LOCALAPPDATA 下的 node');
  assert.match(fn, /useElectron: true/, '没有 Electron 兜底候选');
  assert.match(fn, /解释器候选/, '没把候选写进日志（排查全靠它）');
});

test('崩溃自动换解释器重试', () => {
  const fn = main.slice(main.indexOf('async function runFetchScript('), main.indexOf('/** 价格 dump'));
  assert.match(fn, /for \(let i = 0; i < cands\.length; i\+\+\)/, '没有遍历解释器候选');
  assert.match(fn, /换下一个解释器重试/, '崩溃后没换解释器重试');
});

test('退出码人话化：0xC0000005 明确说崩溃，不再甩锅离线', () => {
  const fn = main.slice(main.indexOf('function fetchExitReason('), main.indexOf('/** 后台跑一个 fetch'));
  assert.match(fn, /3221225477|0xC0000005/, '没识别访问冲突退出码');
  assert.match(fn, /子进程崩溃/, '没把崩溃说清楚');
  assert.ok(!/刷新失败（离线\/超时/.test(main), '还在笼统写"离线/超时"误导排查');
});

test('子进程环境不污染：非 Electron 解释器要清掉 ELECTRON_RUN_AS_NODE', () => {
  const fn = main.slice(main.indexOf('function runFetchOnce('), main.indexOf('/** 退出码人话化'));
  assert.match(fn, /if \(!useElectron\) delete env\.ELECTRON_RUN_AS_NODE/, 'Electron 环境变量污染了纯 node 子进程');
});
