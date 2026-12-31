// 同时只保留少量解码中的大块。重试沿用成功的 GPU 上传，切图后禁止再发请求或交付结果。
export function loadBatch(items, { load, progress, signal, concurrency = 4, retryDelay = 450 }) {
  const pending = new Set(items);
  const total = pending.size;
  let running = false;
  async function run() {
    if (running || signal.aborted) return false;
    running = true;
    let error = '', failed = 0;
    const report = (finished = false) => {
      if (!signal.aborted) progress({ done: total - pending.size, total, failed, finished, error });
    };
    const queue = [...pending].values();
    async function worker() {
      for (const item of queue) {
        for (let attempt = 0; attempt < 3; attempt++) {
          if (signal.aborted) return;
          try {
            await load(item);
            if (signal.aborted) return;
            pending.delete(item);
            break;
          } catch (err) {
            if (signal.aborted) return;
            error = err.message;
            if (attempt === 2 || /限流|HTTP (429|503)/.test(error)) { failed++; break; }
            await new Promise(resolve => {
              const timer = setTimeout(end, retryDelay * (attempt + 1));
              function end() {
                clearTimeout(timer);
                signal.removeEventListener('abort', end);
                resolve();
              }
              signal.addEventListener('abort', end, { once: true });
            });
          }
        }
        report();
      }
    }
    try {
      report();
      // 即使进度通知抛错，也要等所有在途上传结束后才能开放重试。
      const settled = await Promise.allSettled(Array.from({length: Math.min(concurrency, pending.size)}, worker));
      const rejection = settled.find(entry => entry.status === 'rejected');
      if (rejection) throw rejection.reason;
      report(true);
      return !signal.aborted && !pending.size;
    } finally { running = false; }
  }
  return run;
}

export function sceneSectors(catalog) {
  if (!catalog.sectors?.length) return [{ id: '', stats: catalog.stats }];
  const ids = new Set(catalog.sectors.map(s => s.id));
  if (catalog.sectors.some(s => !/^s_-?\d{1,4}_-?\d{1,4}$/.test(s.id)) || ids.size !== catalog.sectors.length) throw Error('模型区块编号异常');
  return catalog.sectors;
}
