'use strict';
const { Worker } = require('node:worker_threads');
const fs = require('node:fs');
const { marketTaskNeeds } = require('./market-task-needs');

// F3 与资料库常在同一秒查同一件。首次查询才读盘，刷新时整代作废，迟到的答复不能重画旧价。
function createPriceInsights({workerPath, fileFor, playerStatusFor, premiumFor, onError = () => {}, idleMs = 120000}) {
  let active, nextId = 0, timer;
  function reset() {
    clearTimeout(timer);
    const old = active;
    active = null;
    if (!old) return;
    for (const done of old.pending.values()) done(null);
    old.pending.clear();
    old.worker?.terminate().catch(() => {});
  }
  function fail(state, error) {
    if (state !== active) return;
    reset();
    onError(error);
  }
  async function start(state) {
    const names = { economy:'economy-dump.json', market:'market-dump.json', requirements:'requirements-dump.json', baseline:'market-baseline.json', supply:'market-supply.json' };
    const files = await Promise.all(Object.entries(names).map(async ([key, file]) =>
      [key, await fs.promises.readFile(fileFor(file))]));
    if (state !== active) return;
    // 任务补充来自包内的小表，在此合并后交给纯 Node 线程，避免把 data 目录散装到安装目录。
    const workerData = Object.fromEntries(files);
    workerData.requirements = marketTaskNeeds(JSON.parse(workerData.requirements.toString('utf8')));
    const worker = state.worker = new Worker(workerPath, { workerData,
      transferList:Object.values(workerData).filter(Buffer.isBuffer).map(b => b.buffer) });
    worker.on('error', err => fail(state,err));
    worker.on('exit', code => fail(state,new Error('价格工作线程退出 ' + code)));
    worker.on('message', ({id,result}) => {
      state.pending.get(id)?.(result);
      state.pending.delete(id);
      if (!state.pending.size) worker.unref();
    });
    // 读完最后一条答复后允许进程正常退出。
    if (!state.pending.size) worker.unref();
  }
  async function query({itemId,itemIds,mode,community = true,intelligence = 0,management = 0,access} = {}) {
    if (!['regular','pve','pvps'].includes(mode) || !(itemIds || typeof itemId === 'string' && /^[\w-]{1,80}$/.test(itemId))) return null;
    // 单件报告和背包、仓库的批量估值都读请求模式的当前等级，只传商人等级给线程。
    const traders = !access?.traders && playerStatusFor?.(mode)?.traders;
    const stablePremium = premiumFor?.(mode) || 0;
    if (traders) access = { ...access, traders:Object.fromEntries(Object.entries(traders).map(([id,t]) => [id,t?.level])) };
    clearTimeout(timer);
    timer = setTimeout(reset,idleMs);
    timer.unref?.();
    if (!active) {
      const state = active = { pending:new Map() };
      state.ready = start(state).catch(e => fail(state,e));
    }
    const state = active;
    await state.ready;
    if (active !== state) return null;
    return new Promise(resolve => {
      const id = ++nextId;
      state.pending.set(id,resolve);
      state.worker.ref();
      try { state.worker.postMessage({id,mode,itemId,itemIds,community,intelligence,management,access,stablePremium}); }
      catch (e) { fail(state,e); }
    });
  }
  async function prices(mode,ids) {
    const itemIds = [...new Set(ids)];
    if (mode === 'pvps' || !itemIds.length) return {};
    return await query({mode,itemIds}) || {};
  }
  return { query, prices, reset };
}

module.exports = { createPriceInsights };
