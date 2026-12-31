'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseScreenshotFilename } = require('./parsers');

const PNG = /\.png$/i;

class ScreenshotWatcher {
  constructor(dir, onPosition, onStatus = () => {}, onAny) {
    this.dir = dir;
    this.onPosition = onPosition;
    this.onStatus = onStatus || (() => {});
    this.onAny = onAny;
    this.resetScan();
  }

  resetScan() {
    this.scan = { seen: new Set(), names: new Set(), full: false, running: null };
  }

  start() {
    if (!this.dir) {
      this.onStatus({ state: 'missing', dir: this.dir });
      return Promise.resolve();
    }
    const scan = this.scan;
    const dir = path.resolve(this.dir);
    const ready = this.rescan(true);
    const poll = error => {
      if (this.scan !== scan || this.pollTimer) return;
      this.watcher?.close();
      this.watcher = null;
      this.pollTimer = setInterval(() => {
        if (this.scan === scan) void this.rescan(false);
      }, 1000);
      this.onStatus({ state: 'polling', dir, error: error.message });
    };
    try {
      this.watcher = fs.watch(dir, (event, name) => {
        if (this.scan !== scan) return;
        if (!name) scan.full = true;
        else if (event === 'change' && scan.seen.has(name)) return;
        else if (PNG.test(name) && path.basename(name) === name) scan.names.add(name);
        else return;
        // Coalesce rename/change events without delaying the scan indefinitely.
        this.rescanTimer ??= setTimeout(() => {
          this.rescanTimer = null;
          if (this.scan === scan) void this.drain(scan, dir);
        }, 80);
      });
      this.watcher.on('error', poll);
      this.onStatus({ state: 'watching', dir });
    } catch (error) {
      poll(error);
    }
    return ready;
  }

  stop() {
    this.resetScan();
    this.watcher?.close();
    this.watcher = null;
    clearTimeout(this.rescanTimer);
    clearInterval(this.pollTimer);
    this.rescanTimer = this.pollTimer = null;
  }

  setDir(dir) {
    this.stop();
    this.dir = dir;
    return this.start();
  }

  rescan(initial) {
    if (!this.dir) return Promise.resolve();
    const scan = this.scan;
    const dir = path.resolve(this.dir);
    if (initial) scan.baseline = true;
    scan.full = true;
    return this.drain(scan, dir);
  }

  drain(scan, dir) {
    if (!scan.running) {
      scan.running = (async () => {
        while (this.scan === scan && (scan.full || scan.names.size)) {
          const initial = scan.baseline;
          const changed = scan.names;
          const full = scan.full;
          scan.names = new Set();
          scan.full = false;
          const listing = full ? await fs.promises.readdir(dir).catch(() => null) : null;
          // 目录首次可读时只建立基线，避免把短暂离线前的存量截图当作新图。
          if (listing) {
            scan.baseline = false;
            const present = new Set(listing);
            for (const name of scan.seen) if (!present.has(name)) scan.seen.delete(name);
          }
          for (const name of listing || changed) {
            if (this.scan !== scan) return;
            if (!PNG.test(name) || (initial && scan.names.has(name))) continue;
            if (!listing || !scan.seen.has(name)) await this.inspect(scan, dir, name, initial && !!listing);
          }
        }
      })().finally(() => { scan.running = null; });
    }
    return scan.running;
  }

  async inspect(scan, dir, name, initial) {
    const filePath = path.join(dir, name);
    // fs.watch 删除和创建都报 rename。只在确认消失后忘记名字，重复通知不重复收图。
    const stat = await fs.promises.stat(filePath).catch(error => {
      if (error.code === 'ENOENT') scan.seen.delete(name);
    });
    if (this.scan !== scan || (initial && scan.names.has(name)) || !stat?.isFile() || !stat.size) return;
    if (scan.seen.has(name)) return;
    scan.seen.add(name);
    if (initial) return;
    const position = parseScreenshotFilename(name);
    const info = { file: name, at: Date.now(), dir, path: filePath, fileCreatedAt: stat.birthtimeMs || stat.mtimeMs };
    let usePosition = true;
    try { usePosition = this.onAny?.(info, position) !== false; } catch {}
    if (position && usePosition) this.onPosition({ ...position, ...info });
  }

  async latest() {
    if (!this.dir) return null;
    const dir = path.resolve(this.dir);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    const pngs = entries.filter(entry => entry.isFile() && PNG.test(entry.name)).map(entry => entry.name).sort();
    for (let i = pngs.length - 1; i >= 0; i--) {
      const parsed = parseScreenshotFilename(pngs[i]);
      if (parsed) return { ...parsed, dir, path: path.join(dir, pngs[i]) };
    }
    return null;
  }
}

module.exports = { ScreenshotWatcher };
