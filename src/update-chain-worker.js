'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const path = require('node:path');
const { extractTo } = require('./update-apply');

const [zip, root] = workerData ? [workerData.zip, workerData.root] : process.argv.slice(2);
const result = extractTo(zip, root);
if (!result.ok) throw new Error(result.error);

// 发给旧更新器的完整包里，app.pak 在第一次启动时会改名。差量始终基于启动后的布局。
const pak = path.join(root, 'resources', 'app.pak');
const asar = path.join(root, 'resources', 'app.asar');
if (fs.existsSync(pak)) {
  if (fs.existsSync(asar)) throw new Error('duplicate-app-archive');
  fs.renameSync(pak, asar);
}
parentPort?.postMessage(true);
