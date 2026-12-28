// 每张图独立生命周期。终止 Worker 同时停止在途请求、解码和待交付的 ArrayBuffer。
export function atlasClient(map) {
  const worker = new Worker(new URL('./atlas-worker.js', import.meta.url), { type: 'module' });
  let seq = 0, closed = false;
  const pending = new Map();
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    if (!job) { data.bitmap?.close(); return; }
    if (data.progress != null) { job.progress?.(data.progress); return; }
    pending.delete(data.id);
    if (data.error) job.reject(Error(data.error));
    else job.resolve(data);
  };
  function close(reason = '已关闭') {
    if (closed) return;
    closed = true;
    worker.terminate();
    for (const job of pending.values()) job.reject(Error(reason));
    pending.clear();
  }
  worker.onerror = () => close('地图加载线程不可用');
  return { close, read(action, params = {}, progress) {
    return new Promise((resolve, reject) => {
      if (closed) return reject(Error('已关闭'));
      const id = ++seq;
      pending.set(id, { resolve, reject, progress });
      worker.postMessage({ id, map, action, ...params });
    });
  } };
}
