'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const path = require('node:path');
const { extractTo, buildPlan } = require('./update-apply');

const [zip, root] = workerData ? [workerData.zip, workerData.root] : process.argv.slice(2);
const result = extractTo(zip, root);
// 正式安装必须保留桥接包布局，只有重建下一段增量时才模拟首次启动。
if (workerData?.targetDir) {
  if (!result.ok) parentPort.postMessage({ ...result, stage: 'extract-failed' });
  else parentPort.postMessage({ ...buildPlan(root, workerData.targetDir), stage: 'plan-failed' });
  return;
}
if (!result.ok) throw new Error(result.error);

// 发给旧更新器的完整包里，app.pak 在第一次启动时会改名。差量始终基于启动后的布局。
const pak = path.join(root, 'resources', 'app.pak');
const asar = path.join(root, 'resources', 'app.asar');
if (fs.existsSync(pak)) {
  if (fs.existsSync(asar)) throw new Error('duplicate-app-archive');
  fs.renameSync(pak, asar);
}
parentPort?.postMessage(true);
