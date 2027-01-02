'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_PIXELS = 18_000_000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function readRaidPng(file, createdAt) {
  const handle = await fs.open(file, 'r');
  try {
    const { size, birthtimeMs, mtimeMs } = await handle.stat();
    if (createdAt != null && (birthtimeMs || mtimeMs) !== createdAt) return null;
    if (size < 33 || size > MAX_BYTES) return null;
    const bytes = Buffer.allocUnsafe(size);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== size || !bytes.subarray(0, 8).equals(PNG_SIGNATURE) || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    return width > 0 && height > 0 && width * height <= MAX_PIXELS ? bytes : null;
  } finally {
    await handle.close();
  }
}

// 监听器可能在 PNG 只写完文件头时就收到通知。几个消费者复用同一份完整截图。
async function readCompleteRaidPng(file, createdAt) {
  for (let tries = 0; tries < 4; tries++) {
    const bytes = await readRaidPng(file, createdAt).catch(() => null);
    if (bytes?.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND') return bytes;
    if (tries < 3) await delay(45);
  }
  return null;
}

/** enqueue 保留布尔接口，consume 等到分析和失败留样都结束。 */
function createRaidScreenshotJob({ read = readRaidPng, eligible, analyze, publish, publishAutoHealth, onNonBackpack, onNoItems, retainFailure, log }) {
  let job = null;
  let pending = null;
  function enqueue(dir, name, context, finish, readInput = read) {
    if (typeof name !== 'string' || !/\.png$/i.test(name) || path.basename(name) !== name) return false;
    const start = performance.now();
    function report(message) {
      try { log?.(`${message} · ${Math.round(performance.now() - start)}ms · 截图 ${JSON.stringify(name)}`); } catch {}
    }
    if (!eligible(context)) { report('跳过：当前不可估值'); return false; }
    // 自动帧可以让位给手动截图，不能打断手动识别或顶掉已排队的截图。
    if (context.isAutoScreenshot && (!context.healthOnly || !publishAutoHealth || job)) return false;
    if (job && !onNonBackpack) { report('跳过：上张截图仍在分析'); return false; }
    const file = path.join(dir, name);
    const readPromise = Promise.resolve().then(() => readInput(file)).catch(() => {
      report('跳过：读取截图失败');
      return undefined;
    });
    const current = { file, readPromise, context, report, finish, controller: new AbortController() };
    if (job) {
      job.controller.abort();
      pending?.report('跳过：待处理截图已被更新截图替换');
      if (pending) pending.readPromise.then(pending.finish);
      pending = current;
    } else run(current);
    return true;
  }
  function run(current) {
    job = current;
    const { readPromise, context, report } = current;
    let input;
    void readPromise.then(async bytes => {
      input = bytes;
      if (bytes === undefined) return;
      if (!bytes) { report('跳过：截图格式或大小无效'); return; }
      if (!eligible(context)) { report('跳过：估值条件已变化'); return; }
      if (current.controller.signal.aborted) { report('跳过：已有更新截图'); return; }
      const result = await analyze(bytes, context, current.controller.signal);
      if (current.controller.signal.aborted) { report('跳过：已有更新截图'); return; }
      if (context.isAutoScreenshot) {
        if (result?.payload?.status === 'health' && result.payload.alerts?.length &&
            !result.reason && !result.failed && eligible(context)) {
          await publishAutoHealth(result, current.controller.signal);
        }
        return;
      }
      // 撤离列表和状态提示共用 OCR 队列。轮到旧图时可能已收起或切图，取消并不说明截图有问题。
      if (result?.failed && eligible(context)) await retainFailure?.(current.file, bytes, result.reason);
      if (!eligible(context)) { report('跳过：估值结果已过期'); return; }
      if (pending) { report('跳过：已有更新截图'); return; }
      const rows = result?.payload?.rows?.length;
      const empty = rows === 0;
      if (result?.nonBackpack || empty) onNonBackpack?.();
      if (!context.healthOnly && (result?.noItems || empty)) onNoItems?.();
      if (typeof result?.reason === 'string') { report(`跳过：${result.reason}`); return; }
      if (!result) { report('跳过：估值无结果'); return; }
      if (empty) { report('跳过：未检测到物品格子'); return; }
      publish(result);
      if (result.payload?.status === 'health') {
        const alerts = result.payload.healthTargets || result.payload.alerts || [];
        report(`已交付健康提示 · ${alerts.length} 项`);
      } else report(Number.isSafeInteger(rows) ? `已交付估值 · ${rows} 项` : '已交付估值');
    }).catch(async () => {
      if (current.controller.signal.aborted) { report('跳过：已有更新截图'); return; }
      if (!eligible(context)) { report('跳过：估值结果已过期'); return; }
      report('跳过：背包估值失败');
      if (input && !context.isAutoScreenshot) await retainFailure?.(current.file, input, '背包估值失败');
    }).catch(() => report('识别失败留样未完成')).finally(() => {
      current.finish?.();
      const next = pending;
      pending = null;
      job = null;
      if (next) run(next);
    });
  }
  function consume(dir, name, context, readInput) {
    return new Promise(resolve => {
      if (!enqueue(dir, name, context, resolve, readInput)) resolve();
    });
  }
  return { enqueue, consume };
}

module.exports = { createRaidScreenshotJob, readRaidPng, readCompleteRaidPng };
