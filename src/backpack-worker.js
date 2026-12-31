'use strict';

const { parentPort, workerData, Worker } = require('node:worker_threads');
const { detectBackpackRegions } = require('./backpack-value-roi');
const { detectStashSlots } = require('./stash-shot-roi');
const { readHealthPage } = require('./health-page-reader');
const { readBackpackWeight } = require('./backpack-weight-reader');
const { healthReactions } = require('./health-page');
const { detectHealth } = require('./raid-mascots');

function scanFrame(frame, options) {
  if (options.health) {
    const page = readHealthPage(frame);
    const alerts = page ? healthReactions(page, options.healthShowAll) : detectHealth(frame);
    if (page || alerts.length) return { alerts, page: !!page };
  }
  if (!options.inventory) return {};
  const detection = detectBackpackRegions(frame, options);
  if (detection.status === 'inventory') {
    detection.load = readBackpackWeight(frame);
    detection.slots = detection.regions.map(region =>
      region.equipmentTypes ? [region] : detectStashSlots(frame, region));
  }
  return { detection };
}

// 调用端只允许一张图在途。转移位图所有权，完成后交还原缓冲。
function scanInWorker(file, frame, options, signal) {
  signal?.throwIfAborted();
  const worker = new Worker(file, { workerData: { frame, options }, transferList: [frame.pixels.buffer] });
  return new Promise((resolve, reject) => {
    const abort = () => { void worker.terminate(); };
    const timeout = setTimeout(abort, 15000);
    signal?.addEventListener('abort', abort, { once: true });
    let result;
    worker.once('message', value => { result = value; });
    worker.once('error', reject);
    worker.once('exit', code => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(signal.reason);
      else if (code || !result) reject(new Error('backpack-worker-failed'));
      else resolve(result);
    });
  });
}

if (parentPort && workerData?.frame) {
  const { frame, options } = workerData;
  const result = scanFrame(frame, options);
  parentPort.postMessage({ ...result, pixels: frame.pixels }, [frame.pixels.buffer]);
}
module.exports = { scanFrame, scanInWorker };
