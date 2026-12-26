'use strict';

// 由 Electron 直接运行。发布任务的父进程可能先退出，连错误日志也不能写回管道。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const update = require('../src/update-check');
const { MANIFEST_NAME } = require('../src/update-signature');

async function run(dir, previous, older = [], { app, net, session } = require('electron')) {
  if (!dir || !previous) return app.exit(2);
  const root = path.resolve(dir);
  const log = path.join(root, 'live-check.log');
  let current = 'setup';
  try {
    fs.writeFileSync(log, '');
    const profile = path.join(root, 'check-profile');
    fs.mkdirSync(profile, { recursive: true });
    app.setPath('userData', profile);
    app.disableHardwareAcceleration();
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'public/latest.json'), 'utf8'));
    const release = JSON.parse(fs.readFileSync(path.join(root, 'release.json'), 'utf8'));
    const signature = release.assets.find(a => a.name === MANIFEST_NAME);
    assert.ok(signature?.id, 'Missing release signature');

    await app.whenReady();
    const transport = update.createUpdateTransport(
      () => session.fromPartition('sunmap-release-check', { cache: false }), opts => net.request(opts));
    for (current of [...older, previous, meta.version]) {
      const result = await update.checkLatest({
        ...await transport('system'), currentVersion: current, allowPrerelease: false,
        acceleration: false, requireSignature: true, timeoutMs: 18000,
      });
      assert.ok(result.ok, result.error || 'Release check failed');
      assert.equal(result.latest, meta.version);
      assert.equal(result.hasUpdate, current !== meta.version);
      assert.equal(result.sha256, meta.sha256);
      assert.equal(result.asset.browser_download_url, meta.url);
      assert.equal(result.signatureAssetId, signature.id);
      if (current === previous && release.assets.some(a => a.name.endsWith('.delta'))) {
        assert.equal(result.delta?.name, `SunMap-${previous}-to-${meta.version}-win-x64.delta`);
      }
      fs.appendFileSync(log, `Electron system update check OK ${current} -> ${result.latest}` +
        ` offer ${result.hasUpdate} delta ${!!result.delta} signature ${!!result.signatureAssetId}\n`);
    }
  } catch (error) {
    try {
      fs.appendFileSync(log, `FAIL ${current} ${String(error?.message ?? error).slice(0, 160)}\n`);
    } catch { /* 日志目录不可写时仍以失败退出，不再依赖 stderr。 */ }
    return app.exit(1);
  }
  app.exit(0);
}

module.exports = run;
// Electron 直接加载 .cjs 时 require.main 可能为空。被旧版验收脚本引用时由调用方传参。
if (process.type === 'browser' && process.argv[1] && path.relative(__filename, process.argv[1]) === '') {
  run(process.argv[2], process.argv[3], process.argv.slice(4));
}
