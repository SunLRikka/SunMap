'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { buildPriceModel, describePrice } = require('./price-model');
const data = {};
for (const [key, bytes] of Object.entries(workerData)) {
  data[key] = JSON.parse(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('utf8'));
  delete workerData[key];
}
let model;
parentPort.on('message', ({id,mode,itemId,community,intelligence}) => {
  if (model?.mode !== mode) model = buildPriceModel(data,mode);
  parentPort.postMessage({ id, result:describePrice(model,itemId,community,intelligence) });
});
