'use strict';

/**
 * 读 JSON 文件时容错掉 UTF-8 BOM。
 *
 * 为什么需要：用记事本、或 PowerShell 5.1 的 `Set-Content -Encoding UTF8`，打开再保存一份
 * settings.json / annotations.json，文件头会多出 EF BB BF。Node 用 'utf-8' 读文件**不会**
 * 帮你去掉它，于是 JSON.parse 直接抛；而两个调用方都是 try/catch 兜底 ——
 * 结果不是报错，而是**静默**当成空文件：设置全回落默认值、自己画的标注整份消失。
 */
const fs = require('fs');
const { randomUUID } = require('node:crypto');

/** 读文件 -> 去掉开头的 BOM -> JSON.parse */
function readJsonFile(file) {
  const raw = fs.readFileSync(file, 'utf-8');
  return JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
}

function readJsonObject(file) {
  const value = readJsonFile(file);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected JSON object');
  return value;
}

// 同目录独占创建。写满磁盘或写到一半退出时，旧存档仍然可读。
function writeJsonAtomicSync(file, body) {
  const temp = file + '.tmp-' + randomUUID();
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, body);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch {}
    throw error;
  }
}

async function writeJsonAtomic(file, body, isCurrent) {
  const temp = file + '.tmp-' + randomUUID();
  const handle = await fs.promises.open(temp, 'wx', 0o600);
  let committed = false;
  try {
    try {
      await handle.writeFile(body);
      await handle.sync();
    } finally { await handle.close(); }
    // 检查和替换之间不能再让出事件循环，否则退出兜底写完后旧快照可能反盖回来。
    if (isCurrent()) {
      fs.renameSync(temp, file);
      committed = true;
    }
  } finally {
    if (!committed) await fs.promises.unlink(temp).catch(() => {});
  }
}

module.exports = { readJsonFile, readJsonObject, writeJsonAtomic, writeJsonAtomicSync };
