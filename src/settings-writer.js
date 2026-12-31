'use strict';

const { writeJsonAtomic, writeJsonAtomicSync } = require('./json-file');

function createSettingsWriter({ file, serialize, log, write = writeJsonAtomic, writeSync = writeJsonAtomicSync,
  schedule = setTimeout, cancel = clearTimeout }) {
  let timer = null, pending = null, dirty = false;
  function request() {
    dirty = true;
    if (timer || pending) return;
    timer = schedule(pump, 80);
    timer.unref?.();
  }

  function serializeSettings() {
    try { return serialize(); }
    catch (error) { log(`[settings] 设置序列化失败，保留原文件 (${error.message})`); }
  }

  async function pump() {
    if (timer) cancel(timer);
    timer = null;
    if (pending || !dirty) return;
    const body = serializeSettings();
    if (body == null) return;
    dirty = false;
    const current = pending = {};
    let failed = false;
    try {
      await write(file, body, () => pending === current);
    } catch (error) {
      if (pending !== current) return;
      failed = true;
      log(`[settings] 保存失败，保留原文件 (${error.code || 'write'})`);
    }
    if (pending !== current) return;
    pending = null;
    // 磁盘写失败时只在有新改动或退出时重试，不能每 80ms 空转。
    if (dirty) request();
    else dirty = failed;
  }

  function flush() {
    if (timer) cancel(timer);
    timer = null;
    if (!dirty && !pending) return;
    pending = null;
    dirty = true;
    const body = serializeSettings();
    if (body == null) return;
    try {
      writeSync(file, body);
      dirty = false;
    } catch (error) { log(`[settings] 退出保存失败，保留原文件 (${error.code || 'write'})`); }
  }

  return { request, pump, flush };
}

module.exports = { createSettingsWriter };
