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
// 每个模式只留当前一套模型，商人等级或统一涨幅变动时同时淘汰单件报告和批量估值。
const models = new Map();
parentPort.on('message', ({id,mode,itemId,itemIds,community,intelligence,management,access,stablePremium = 0}) => {
  const levels = Object.entries(access?.traders || {}).filter(([,n]) => Number.isInteger(n) && n >= 1 && n <= 4).sort();
  const signature = JSON.stringify([levels,stablePremium]);
  if (models.get(mode)?.signature !== signature) {
    const status = { traders:Object.fromEntries(levels.map(([id,level]) => [id,{level}])) };
    models.set(mode,{ signature, model:buildPriceModel(data,mode,status,stablePremium), recent:new Map() });
  }
  const { model, recent } = models.get(mode);
  if (itemIds) {
    const result = Object.create(null);
    for (const key of itemIds) {
      const quote = model.stableFor(model.rows.get(key));
      if (quote) result[key] = quote.mid;
    }
    parentPort.postMessage({id,result});
    return;
  }
  const key = JSON.stringify([mode,itemId,community,intelligence >= 3,management,access]);
  if (!recent.has(key)) {
    if (recent.size >= 128) recent.delete(recent.keys().next().value);
    recent.set(key,describePrice(model,itemId,community,intelligence,management,access));
  }
  parentPort.postMessage({ id, result:recent.get(key) });
});
