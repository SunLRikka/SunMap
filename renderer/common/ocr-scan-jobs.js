(function () {
  'use strict';
  const LABELS = { task: '任务', hideout: '藏身处', stash: '仓库' };
  const errorText = error => String(error?.message || error || '识别失败');
  function progressText(progress) {
    if (!progress || progress.phase === 'queued') return '等待 OCR';
    const images = `第 ${Math.min(progress.total, progress.done + 1)}/${progress.total} 张`;
    return progress.phase === 'row' && progress.rows
      ? `识别中 · ${images} · 第 ${progress.row}/${progress.rows} 行` : `识别中 · ${images}`;
  }
  function createScanJobs({ subscribe, makeId = () => globalThis.crypto.randomUUID() } = {}) {
    const entries = new Map();
    const listeners = new Set();
    const notify = entry => { for (const fn of listeners) fn(entry); };
    function progress(data) {
      const job = entries.get(data?.entry);
      if (!job || job.phase !== 'running' || job.requestId !== data.requestId) return;
      job.progress = data;
      notify(data.entry);
    }
    subscribe?.(progress);
    function start(entry, mode, run, tab = entry) {
      if (!Object.hasOwn(LABELS, entry) || ['running', 'ready'].includes(entries.get(entry)?.phase)) return false;
      const requestId = makeId();
      const job = { entry, mode, requestId, phase: 'running', tab };
      entries.set(entry, job);
      notify(entry);
      // A callback runs immediately so the capture session is handed to main
      // before the panel starts a collection for a different entry.
      async function execute() {
        try {
          const result = await run({ entry, requestId });
          if (!result) entries.delete(entry); // Native file picker canceled.
          else if (result.ok === false) throw new Error(result.error || '识别失败');
          else Object.assign(job, { phase: 'ready', result });
        } catch (error) { Object.assign(job, { phase: 'error', error: errorText(error) }); }
        notify(entry);
      }
      job.finished = execute();
      return true;
    }
    function clear(entry) {
      if (entries.get(entry)?.phase === 'running') return false;
      if (entries.delete(entry)) notify(entry);
      return true;
    }
    return {
      start, clear, get: entry => entries.get(entry),
      // 自动分类只等 OCR 释放。待核对的结果独立保留，不能要求先退出收图弹窗才能继续。
      waitForRunning() {
        const running = [...entries.values()].filter(job => job.phase === 'running');
        return running.length ? Promise.all(running.map(job => job.finished)) : null;
      },
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
  }
  function wireScanStatus(jobs, onReview, labelFor = job => LABELS[job.entry]) {
    const panel = document.createElement('section');
    panel.className = 'ocr-scan-status';
    panel.setAttribute('aria-label', '截图识别状态');
    panel.hidden = true;
    document.body.append(panel);
    const rows = new Map();
    for (const [entry, label] of Object.entries(LABELS)) {
      const row = document.createElement('div');
      const status = document.createElement('span');
      status.setAttribute('role', 'status');
      const review = document.createElement('button');
      review.type = 'button';
      review.textContent = '核对结果';
      review.setAttribute('aria-label', `核对${label}识别结果`);
      const discard = document.createElement('button');
      discard.type = 'button';
      discard.addEventListener('click', () => jobs.clear(entry));
      row.hidden = true;
      row.append(status, review, discard);
      panel.append(row);
      rows.set(entry, { row, status, review, discard });
      review.addEventListener('click', async () => {
        const job = jobs.get(entry);
        if (review.disabled || job?.phase !== 'ready') return;
        review.disabled = discard.disabled = true;
        try { await onReview(entry); }
        catch (error) {
          if (jobs.get(entry) === job) status.textContent = `${label} · 无法打开核对：${errorText(error)}`;
        } finally { review.disabled = discard.disabled = false; }
      });
    }
    const inline = document.createElement('div');
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    const restore = document.createElement('button');
    restore.type = 'button';
    inline.append(message, restore);
    inline.hidden = true;
    panel.append(inline);
    function refresh() {
      // 自动分类等仍在使用唯一的核对面板，其他待核对作业等它释放后再显示。
      for (const [entry, { row }] of rows) row.hidden = !inline.hidden || !jobs.get(entry);
      panel.hidden = inline.hidden && [...rows.values()].every(row => row.row.hidden);
    }
    panel.setInline = (label, phase, onRestore) => {
      if (!label && inline.hidden) return;
      inline.hidden = !label;
      message.textContent = label + ' · ' + (phase === 'running' ? '识别中' : phase === 'ready' ? '识别完成' : '识别未完成');
      restore.textContent = phase === 'running' ? '查看进度' : phase === 'ready' ? '核对结果' : '查看详情';
      restore.onclick = onRestore;
      refresh();
    };
    jobs.onChange(entry => {
      const job = jobs.get(entry);
      const { row, status, review, discard } = rows.get(entry);
      if (job) {
        const label = labelFor(job);
        review.setAttribute('aria-label', `核对${label}识别结果`);
        const text = job.phase === 'running' ? progressText(job.progress) : job.phase === 'error' ? job.error : '识别完成';
        status.textContent = `${label} · ${text}`;
        review.hidden = job.phase !== 'ready';
        discard.hidden = job.phase === 'running';
        discard.textContent = job.phase === 'error' ? '关闭' : '丢弃';
        discard.setAttribute('aria-label', `${discard.textContent}${label}识别结果`);
      }
      refresh();
    });
    return panel;
  }
  const api = { createScanJobs, wireScanStatus, progressText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.AquaScanJobs = api;
})();
