'use strict';
const { Worker } = require('node:worker_threads');
const { isMode } = require('./game-mode');
const { RAIDCODE_TO_MAPID, RAIDCODE_TO_MAPKEY } = require('./constants');

function fieldMapIds(maps) {
  const ids = Object.create(null);
  for (const code of [...Object.keys(RAIDCODE_TO_MAPKEY), ...Object.keys(RAIDCODE_TO_MAPID)]) {
    const map = maps.getByRaidCode(code);
    if (map) ids[code.toLowerCase()] = map.id;
  }
  return ids;
}

function runHistory(workerFile, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerFile, { workerData: { fieldHistory: true, ...options } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('战局记录读取中断')));
  });
}

function createFieldNotes({ getOptions, run, now = Date.now }) {
  // 两种入口按需读取，避免打开资料库就枚举截图目录。路径或设置变化后丢弃原结果。
  const cache = new Map();
  function clear() { cache.clear(); }
  async function query({mode, section, refresh} = {}) {
    if (typeof mode !== 'string' || !isMode(mode) || !['sales', 'raids', 'profile'].includes(section)) throw Error('战局记录请求无效');
    const options = getOptions();
    const scanSales = section === 'sales' && options.fleaLedger !== false;
    const history = section !== 'sales';
    const review = history && options.raidReview !== false;
    const scanNetwork = history && options.raidNetwork !== false;
    const personal = history && options.personalEta !== false;
    const readPositions = review || personal;
    const scanRaids = readPositions || scanNetwork;
    const empty = { mode, available: false, partial: false, sales: [], raids: [], profile: null };
    const key = scanSales ? 'sales' : 'raids';
    if (!options.logsPath || !(scanSales || scanRaids) ||
        (section === 'profile' && !personal) || (section === 'raids' && !review && !scanNetwork)) return empty;
    const arg = { logs: options.logsPath, shots: readPositions ? options.screenshotsPath : '',
      mapIds: options.mapIds, scanSales, scanRaids, scanNetwork, readPositions };
    const signature = JSON.stringify([arg,review,personal]);
    let entry = cache.get(key);
    if (entry?.signature !== signature || !entry.pending && (refresh || now() - entry.at >= 60000)) {
      entry = { signature, pending: true, at: now() };
      cache.set(key, entry);
      entry.promise = Promise.resolve().then(() => run(arg)).finally(() => { entry.pending = false; });
    }
    let data;
    try { data = await entry.promise; } catch {
      if (cache.get(key) === entry) cache.delete(key);
      return { ...empty, partial: true };
    }
    // Worker 运行时也可能关闭某一项或更换目录。旧任务即使已经读完，也不能展示旧结果。
    const current = getOptions();
    if (cache.get(key) !== entry || current.logsPath !== arg.logs ||
        (scanSales && current.fleaLedger === false) ||
        (readPositions && current.screenshotsPath !== arg.shots) ||
        (review && current.raidReview === false) || (scanNetwork && current.raidNetwork === false) ||
        (personal && current.personalEta === false)) return empty;
    const value = { ...empty, available: data.available, partial: data.partial };
    if (scanSales) value.sales = data.sales.filter(s => s.mode === mode);
    if (section === 'raids' && (review || scanNetwork)) {
      value.raids = data.raids.filter(r => r.mode === mode).map(r => ({ ...r,
        shots: review ? r.shots : [], network: scanNetwork ? r.network : null }));
    }
    if (personal) value.profile = data.profiles[mode] || null;
    return value;
  }
  return { query, clear };
}

module.exports = { fieldMapIds, runHistory, createFieldNotes };
