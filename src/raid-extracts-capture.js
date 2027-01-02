'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createDoublePress } = require('./raid-experience-state');
const { readCompleteRaidPng } = require('./raid-screenshot-job');
const { inferRaidRole } = require('./raid-role');
const { recognizeRaidExtracts } = require('./raid-extracts');
const { RAID_EXTRACT_SIZE } = require('./ocr-frame');

function createRaidExtractCapture({ getContext, getExtracts, getTransits, getFaction, isForeground, ensureReady, request, decodeImage,
  tempRoot, publish, calibrate, retainFailure, log = () => {}, now = Date.now, read = readCompleteRaidPng,
  schedule = setTimeout, cancel = clearTimeout }) {
  const fileWindow = job => job.opening ? 10000 : (job.shotWindowSec ?? 5) * 1000;
  const dispatchGrace = 400;
  let active, lastOpening;
  const readsInFlight = new Map();

  function current(job) {
    const context = getContext();
    return active === job && (!job.opening || context?.auto) && context?.mapId === job.mapId && context?.startedAt === job.startedAt
      && context?.session === job.session && context?.directory === job.directory && context?.fallback === job.fallback;
  }

  function invalidate() {
    hotkey.reset();
    if (active) {
      cancel(active.timer);
      active = null;
    }
  }

  function begin(clockOnly, openedAt) {
    if (active) cancel(active.timer);
    const context = getContext();
    if (!context) return;
    const job = { ...context, at: now(), clockOnly, opening: openedAt != null, openedAt, fileAttempts: 0 };
    active = job;
    if (clockOnly) return;
    // 进场的游戏截图约 2.2 秒才触发。过早取实时帧常常只有倒计时，还会占住 PNG 的 OCR 队列。
    // 未启用主动截图或无局内日志时仍在 1.1 秒取帧，所有路径只给调度留 400ms。
    const preferPng = job.auto && job.directory && !job.fallback;
    const elapsed = job.opening ? Math.max(0, job.at - openedAt) : 0;
    const delay = preferPng ? Math.max(1100, Math.min(3000 - elapsed, fileWindow(job) - dispatchGrace)) : 1100;
    job.liveDeadline = job.at + delay + dispatchGrace;
    job.timer = schedule(() => {
      job.liveDue = true;
      if (!job.filePending && !job.filePublished) void run(job, 'live');
    }, delay);
  }
  // 进场列表短暂出现，沿用 OO 的前台校验和裁剪。日志回放、重复事件不能抢占手动识别。
  function opening(at, previous) {
    const context = getContext();
    if (!context?.auto || context.fallback || !Number.isFinite(at) || Math.abs(now() - at) > 3000) return;
    const id = JSON.stringify([context.session, context.mapId, context.startedAt]);
    // 街区断线重进可以沿用战局 ID，只有新的 GameStarted 才能重开采集窗口。
    // 已超时的 OO 任务仍在 active 中，不能让它挡掉重连后的首图。
    if (lastOpening?.id === id && at <= lastOpening.at + 10000) return;
    if (active && current(active) && now() - active.at <= fileWindow(active)) return;
    lastOpening = { id, at };
    begin(false, at);
    const job = active;
    // 海岸线重连时 HUD 可能只剩一行「码头的船」。只补同局已识别的行，手动 OO 仍从空表开始。
    if (previous?.mapId === job.mapId) {
      job.liveEntries = previous.entries;
      job.liveTransits = previous.transitIds;
    }
    log('进场 · map=' + job.mapId + ' · 日志延迟 ' + (job.at - at) + 'ms');
    return () => current(job) && !job.fileAttempts;
  }
  const hotkey = createDoublePress({ now, enabled: () => !!getContext(),
    firstPress: () => { if (calibrate) begin(true); }, trigger: () => begin(false) });

  function queueScreenshot(info, automatic = false, readInput = read) {
    const job = active;
    if (!job || (automatic && !job.opening) || !current(job) || job.filePublished || job.filePending || job.fileAttempts >= (job.clockOnly ? 1 : 2)
        || !job.directory || typeof info?.path !== 'string'
        || typeof info.dir !== 'string' || path.resolve(info.dir) !== path.resolve(job.directory)
        || !/\.png$/i.test(info.path) || info.at < job.at || now() - job.at > fileWindow(job)
        || (job.opening && info.fileCreatedAt && info.fileCreatedAt < job.openedAt)) return false;
    const file = info.path;
    const input = Promise.resolve().then(() => readInput(file)).catch(() => null);
    job.filePending = true;
    job.fileAttempts++;
    readsInFlight.set(file, input);
    void input.then(() => { if (readsInFlight.get(file) === input) readsInFlight.delete(file); });
    job.shotAt = info.fileCreatedAt || info.at;
    job.done = run(job, 'file', input, file);
    return true;
  }

  async function waitForRead(file) {
    await readsInFlight.get(file);
  }

  async function run(job, source, input, screenshot) {
    const live = source === 'live';
    if (live && job.liveStarted) return;
    if (live) job.liveStarted = true;
    const canPublish = () => current(job) && (!live || !job.filePublished);
    let dispatched = false;
    const canDispatch = () => {
      if (!canPublish() || (live && now() > job.liveDeadline)) return false;
      // 等待 OCR 执行权时 PNG 也可能到达。未实际取帧才允许坏图在截止前唤回兜底。
      if (live && job.filePending) {
        if (!dispatched) job.liveStarted = false;
        return false;
      }
      return true;
    };
    let bytes, scratch, file, inputFile, attempted = false;
    let attempts = 0;
    try {
      if (!canDispatch()) return;
      const extracts = getExtracts(job.mapId);
      let transitIds;
      const recognize = async (image, result) => {
        transitIds = undefined;
        const options = { ...image, extracts, faction: getFaction?.(), origin: { x: 0, y: 0 }, ocrBox: () => result,
          transits: getTransits?.(job.mapId), onTransits: ids => { transitIds = ids; } };
        const matches = await recognizeRaidExtracts(options);
        if (!options.faction && inferRaidRole(matches, extracts || []) === 'scav') {
          // 左右阵营偶尔有同名的不同出口。得知身份后复用这次 OCR 的行重新消歧。
          return recognizeRaidExtracts({ ...options, faction: 'scav' });
        }
        return matches;
      };
      if (!extracts?.length && !calibrate) return;
      // The watcher only forwards new local game PNGs. The foreground check applies to live pixels.
      if (live && await isForeground() !== true) return;
      bytes = await input;
      if (!live && !bytes) return;
      if (!canDispatch() || !await ensureReady() || !canDispatch()) return;
      await fs.mkdir(tempRoot, { recursive: true });
      scratch = await fs.mkdtemp(path.join(tempRoot, 'extracts-'));
      file = path.join(scratch, 'region.png');
      // OCR 可能排队数秒。用请求实际取得执行权的时间校时，避免把识别耗时加回倒计时。
      let capturedAt;
      const call = async args => {
        capturedAt = now();
        const reply = JSON.parse(await request(JSON.stringify(args), 6000, () => {
          if (!canDispatch()) return false;
          dispatched = true;
          capturedAt = now();
          return true;
        }));
        if (reply?.error) throw new Error(reply.error);
        return reply;
      };
      let image, result, entries = [];
      if (live) {
        // Retry against a later frame if the first capture saw an incomplete
        // HUD. The shared queue must never dispatch either capture late.
        for (const name of ['region.png', 'region-retry.png']) {
          if (!canDispatch() || (attempts && await isForeground() !== true)) break;
          file = path.join(scratch, name);
          attempted = true;
          attempts++;
          result = await call({ raidHud: RAID_EXTRACT_SIZE, captureFile: file });
          if (!result || !canPublish()) return;
          try {
            image = await decodeImage(await fs.readFile(file));
            if (image) entries = await recognize(image, result);
          } finally {
            await fs.unlink(file).catch(() => {});
          }
          if (entries.length) break;
        }
      } else {
        inputFile = path.join(scratch, 'capture.png');
        await fs.writeFile(inputFile, bytes, { flag: 'wx' });
        attempted = true;
        result = await call({ raidHud: RAID_EXTRACT_SIZE, file: inputFile, captureFile: file });
        if (!result || !canPublish()) return;
        image = await decodeImage(await fs.readFile(file));
        if (image) entries = await recognize(image, result);
      }
      if (!image && screenshot) await retainFailure?.(screenshot, bytes, '撤离截图解码失败');
      if (!image || !canPublish()) return;
      const seconds = require('./raid-clock').readClock(result?.lines);
      const at = live ? capturedAt : job.shotAt;
      if (seconds != null) calibrate?.(at, seconds, job);
      if (entries.length && !job.clockOnly) {
        // 仅限开局，实时帧可能只看到了最先淡入的合作点。保留已确认的行，
        // 让 PNG 补齐缺行和转移点，同一出口采用较晚截图的状态。绝不沿用上次 OO 的结果。
        if (!live) job.filePublished = true;
        const rows = new Map((job.liveEntries || []).map(row => [row.id, row]));
        for (const row of entries) rows.set(row.id, row);
        const ids = [...new Set([...(job.liveTransits || []), ...(transitIds || [])])];
        if (live && job.opening) {
          job.liveEntries = [...rows.values()];
          job.liveTransits = ids;
        }
        publish({ mapId: job.mapId, entries: [...rows.values()], ...(ids.length ? { transitIds: ids } : {}) },
          { at, seconds, fallback: job.fallback });
        // 无日志时实时帧会创建 OCR 战局，同一次 OO 的文件仍须能覆盖该帧。
        if (live && job.fallback && active === job) {
          const after = getContext();
          if (after?.startedAt === at && after.mapId === job.mapId && after.session === job.session) {
            job.startedAt = at;
            job.fallback = after.fallback;
          }
        }
      }
      const lines = Array.isArray(result?.lines) ? result.lines.length : 0;
      const duration = now() - job.at;
      const sampleCount = live ? ' · ' + attempts + ' 次采集' : ` · 截图 ${JSON.stringify(path.basename(screenshot))}`;
      // 只记已命中的地图名称和状态，避免把性能浮层等无关的 OCR 文本写进日志。
      const exits = entries.map(({ id, status }) => (extracts.find(e => e?.id === id)?.name || id) + '=' + status);
      log([entries.length + ' 个点', source, 'map=' + job.mapId,
        ...(job.opening ? ['进场'] : []), image.width + '×' + image.height, duration + 'ms', 'OCR ' + lines + ' 行', ...exits].join(' · ') + sampleCount);
    } catch {
      if (attempted && current(job)) {
        log(`识别失败 · ${source} · map=${job.mapId}${screenshot ? ` · 截图 ${JSON.stringify(path.basename(screenshot))}` : ''}`);
        if (screenshot) await retainFailure?.(screenshot, bytes, '撤离识别失败');
      }
    } finally {
      if (file) await fs.unlink(file).catch(() => {});
      if (inputFile) await fs.unlink(inputFile).catch(() => {});
      if (scratch) await fs.rmdir(scratch).catch(() => {});
      if (!live) {
        // 首张只有倒计时或文件不完整时，同一次 OO 允许再接一张。单按 O 仍只用文件校时。
        job.filePending = false;
        if (job.liveDue && !job.filePublished && current(job)) void run(job, 'live');
      }
    }
  }

  const consume = (info, automatic, readInput) => queueScreenshot(info, automatic, readInput) ? active.done : undefined;
  return { hotkey, opening, invalidate, queueScreenshot, waitForRead, consume };
}

module.exports = { createRaidExtractCapture };
