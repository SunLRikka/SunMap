'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { unpackedPath } = require('./paths');

// 只调用标准安装目录的解释器。游戏目录、PATH 和当前目录里的同名可执行文件均不可信。
async function pythonInstalls() {
  const bases = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Python'),
    process.env.ProgramFiles].filter(Boolean);
  const candidates = [];
  for (const base of bases) {
    const dirs = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
    for (const dir of dirs.reverse()) {
      if (dir.isDirectory() && /^Python3\d{1,2}$/.test(dir.name)) candidates.push(path.join(base, dir.name, 'python.exe'));
    }
  }
  return candidates;
}

function createItemModels({ packaged, interpreters = pythonInstalls, execute = execFile } = {}) {
  const script = unpackedPath(path.join(__dirname, 'item-model.py'), packaged);
  const pending = new Map();
  let cached = null, python = null;

  function cancel(sender) {
    pending.get(sender)?.abort();
    pending.delete(sender);
  }
  function clear() {
    for (const sender of pending.keys()) cancel(sender);
    cached = python = null;
  }
  async function read(sender, root, id) {
    const probe = id === 'check';
    if (!root || !/^[a-z]:[\\/]/i.test(root) || root.includes('\0')) return { status: 'folder' };
    if (!probe && (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id))) return { status: 'missing' };
    cancel(sender);
    if (cached?.root === root && cached.id === id) return cached.result;
    const controller = new AbortController();
    pending.set(sender, controller);
    const { signal } = controller;
    try {
      const installs = python ? [python] : await interpreters();
      for (const exe of installs) {
        if (signal.aborted) return null;
        const res = await new Promise(resolve => {
          execute(exe, ['-I', '-B', script, root, id],
            { encoding: 'buffer', windowsHide: true, timeout: 15000, maxBuffer: 16 * 1024 * 1024, signal,
              cwd: path.dirname(exe) }, (error, stdout) => resolve({ error, stdout }));
        });
        if (signal.aborted) return null;
        if (res.error?.code === 2 || res.error?.code === 'ENOENT') continue;
        if (res.error) return { status: probe ? 'folder' : 'missing' };
        python = exe;
        if (probe) return { status: res.stdout.toString() === 'ready' ? 'ready' : 'folder' };
        if (res.stdout.toString('ascii', 0, 4) !== 'SM3D') return { status: 'missing' };
        const result = { status: 'ready', bytes: res.stdout };
        cached = { root, id, result };
        return result;
      }
      python = null;
      return { status: 'dependency' };
    } finally {
      if (pending.get(sender) === controller) pending.delete(sender);
    }
  }
  return { read, cancel, clear };
}

module.exports = { createItemModels };
