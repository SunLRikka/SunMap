'use strict';

// 一个采集会话一条串行队列。只保存每张图的识别证据，最后仍按收图顺序做跨图合并和核对。
function createLiveShotQueue(analyze, progress) {
  const pending = new Map(), results = new Map();
  let running = null, closed = false, cancelled = false, failed = 0;
  const status = () => ({ done: results.size, total: pending.size + results.size, failed });
  async function drain() {
    for (const [file, ticket] of pending) {
      const check = () => {
        if (pending.get(file) !== ticket) throw new Error('截图已移除');
      };
      let value;
      try { value = await analyze(file, check); }
      catch { /* 单张失败保留原图，提交时交回普通识别流程。 */ }
      if (pending.get(file) !== ticket) continue;
      pending.delete(file);
      results.set(file, value);
      if (!value) failed++;
      progress(status());
    }
  }
  function start() {
    if (running || !pending.size) return;
    running = drain().finally(() => {
      running = null;
      start();
    });
  }
  return {
    status,
    add(file) {
      if (closed || results.has(file) || pending.has(file)) return;
      pending.set(file, Symbol());
      start();
    },
    remove(file) {
      if (closed) return;
      pending.delete(file);
      if (results.has(file) && !results.get(file)) failed--;
      results.delete(file);
      progress(status());
    },
    cancel() {
      closed = cancelled = true;
      pending.clear();
      results.clear();
      failed = 0;
      return running;
    },
    async finish() {
      closed = true;
      while (running) await running;
      if (cancelled) throw new Error('截图收集已取消');
      return results;
    },
  };
}

module.exports = { createLiveShotQueue };
