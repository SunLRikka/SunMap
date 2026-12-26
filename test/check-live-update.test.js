'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const update = require('../src/update-check');
const run = require('../tools/check-live-update.cjs');

function fixture(t) {
  const base = path.resolve(__dirname, '../output');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'live-check-'));
  t.after(() => {
    assert.equal(path.dirname(dir), base);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const app = { setPath() {}, disableHardwareAcceleration() {}, whenReady() {}, exit: t.mock.fn() };
  const log = path.join(dir, 'live-check.log');
  const meta = { version: '1.0.1', sha256: 'a'.repeat(64), url: 'https://example.com/release.zip' };
  const assets = [{ name: 'SunMap-update-signature.json', id: 7 }];
  fs.mkdirSync(path.join(dir, 'public'));
  fs.writeFileSync(path.join(dir, 'public/latest.json'), JSON.stringify(meta));
  fs.writeFileSync(path.join(dir, 'release.json'), JSON.stringify({ assets }));
  const brokenPipe = () => { throw Object.assign(new Error('broken pipe'), { code: 'EPIPE' }); };
  const stdout = t.mock.method(console, 'log', brokenPipe);
  const stderr = t.mock.method(console, 'error', brokenPipe);
  t.mock.method(update, 'createUpdateTransport', () => async () => ({}));
  async function check(code) {
    await run(dir, '1.0.0', [], { app });
    assert.deepEqual(app.exit.mock.calls.map(call => call.arguments), [[code]]);
    assert.equal(stdout.mock.callCount() + stderr.mock.callCount(), 0);
  }
  return { check, log, meta };
}

test('发布检查在输出管道关闭后仍逐项写入日志并正常退出', async t => {
  const { check, log, meta } = fixture(t);
  t.mock.method(update, 'checkLatest', async ({ currentVersion }) => ({
    ok: true, latest: meta.version, hasUpdate: currentVersion !== meta.version,
    sha256: meta.sha256, asset: { browser_download_url: meta.url }, signatureAssetId: 7,
  }));
  await check(0);
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /1\.0\.0 -> 1\.0\.1 offer true/);
  assert.match(lines[1], /1\.0\.1 -> 1\.0\.1 offer false/);
});

test('检查失败时写明版本和原因，不能沿用上一次成功的日志', async t => {
  const { check, log } = fixture(t);
  fs.writeFileSync(log, 'OK');
  t.mock.method(update, 'checkLatest', async () => ({ ok: false, error: 'bad-json' }));
  await check(1);
  assert.equal(fs.readFileSync(log, 'utf8'), 'FAIL 1.0.0 bad-json\n');
});

test('日志无法写入时也以失败退出，不向已断开的 stderr 报错', async t => {
  const { check, log } = fixture(t);
  fs.mkdirSync(log);
  await check(1);
});
