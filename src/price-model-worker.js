'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { buildPriceModel, describePrice, compactEconomy } = require('./price-model');
const data = {};
for (const [key, bytes] of Object.entries(workerData)) {
  data[key] = key === 'requirements' ? bytes :
    JSON.parse(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('utf8'));
  if (key === 'economy') data[key] = compactEconomy(data[key]);
  delete workerData[key];
}
// 模式只有三个，复用各自的只读索引。行情刷新时主进程会整体销毁线程。
const models = new Map();
const recent = new Map();
parentPort.on('message', ({id,mode,itemId,community,intelligence,management,access}) => {
  if (!models.has(mode)) models.set(mode,buildPriceModel(data,mode));
  const key = JSON.stringify([mode,itemId,community,intelligence >= 3,management,access]);
  if (!recent.has(key)) {
    if (recent.size >= 128) recent.delete(recent.keys().next().value);
    recent.set(key,describePrice(models.get(mode),itemId,community,intelligence,management,access));
  }
  parentPort.postMessage({ id, result:recent.get(key) });
});
