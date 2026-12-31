'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ScreenshotWatcher } = require('../src/screenshot-watcher');
const { defaultScreenshotDir, resolveScreenshotDir } = require('../src/screenshot-path');

const screenshot = '2026-09-07[23-05]_58.02, 1.75, 49.47_0.01518, 0.90924, -0.03197, 0.41476_15.47 (0).png';

test('大目录轮询只检查新增和未写完的图，目录临时不可读不丢基线', async t => {
  const names = Array.from({ length: 10000 }, (_, i) => i + '.png');
  let reads = 0, available = true, writing = true;
  const received = [];
  t.mock.method(fs.promises, 'readdir', async () => {
    if (!available) throw Error('offline');
    return names.slice();
  });
  t.mock.method(fs.promises, 'stat', async file => {
    reads++;
    const name = path.basename(file);
    return { isFile: () => true, size: writing && name === 'new.png' ? 0 : 1,
      mtimeMs: 1 + (Number.parseInt(name, 10) || 10001) };
  });
  const w = new ScreenshotWatcher('synthetic', () => {}, null, info => received.push(info.file));
  await w.rescan(true);
  assert.equal(reads, names.length);
  reads = 0;
  await w.rescan(false);
  assert.equal(reads, 0);
  available = false;
  await w.rescan(false);
  available = true;
  names.push('new.png');
  await w.rescan(false);
  assert.deepEqual(received, []);
  writing = false;
  await w.rescan(false);
  await w.rescan(false);
  assert.equal(reads, 2);
  assert.deepEqual(received, ['new.png']);
  names.pop();
  await w.rescan(false);
  names.push('new.png');
  await w.rescan(false);
  assert.deepEqual(received, ['new.png', 'new.png']);
});

test('目录事件中删除再放入同名图，只上报新文件一次', async t => {
  const received = [];
  let exists = true;
  t.mock.method(fs.promises, 'readdir', async () => [screenshot]);
  t.mock.method(fs.promises, 'stat', async () => {
    if (!exists) throw Object.assign(Error('removed'), { code: 'ENOENT' });
    return { isFile: () => true, size: 1, mtimeMs: 20 };
  });
  const watcher = new ScreenshotWatcher('synthetic', () => {}, null, info => received.push(info.file));
  await watcher.rescan(true);
  for (const present of [false, true, true]) {
    exists = present;
    watcher.scan.names.add(screenshot);
    await watcher.drain(watcher.scan, watcher.dir);
  }
  assert.deepEqual(received, [screenshot]);
});

test('启动时目录暂时离线，恢复后不把存量截图当作新图', async t => {
  const received = [];
  let available = false;
  t.mock.method(fs.promises, 'readdir', async () => {
    if (!available) throw Error('offline');
    return [screenshot];
  });
  t.mock.method(fs.promises, 'stat', async () => ({ isFile: () => true, size: 1, mtimeMs: 10 }));
  const watcher = new ScreenshotWatcher('synthetic', () => {}, null, info => received.push(info.file));
  await watcher.rescan(true);
  available = true;
  await watcher.rescan(false);
  assert.deepEqual(received, []);
});

test('Electron documents redirection and explicit screenshot setting have deterministic precedence', () => {
  const documents = path.join(os.homedir(), 'OneDrive', '我的文档');
  const expected = path.join(documents, 'Escape from Tarkov', 'Screenshots');
  assert.equal(defaultScreenshotDir(documents), expected);
  assert.equal(resolveScreenshotDir({ screenshotsPath: '   ' }, documents), expected);
  assert.equal(resolveScreenshotDir({ screenshotsDir: path.resolve('legacy') }, documents), expected);
  assert.equal(resolveScreenshotDir({ screenshotsPath: 'future/custom-shots' }, documents), path.resolve('future/custom-shots'));
});

test('onAny and onPosition bind to the same screenshot even when the listener switches directories', async () => {
  const oldDir = fs.mkdtempSync(path.join(__dirname, 'tmp-shots-old-'));
  const newDir = fs.mkdtempSync(path.join(__dirname, 'tmp-shots-new-'));
  const oldFile = path.join(oldDir, screenshot);
  const newFile = path.join(newDir, screenshot);
  const events = [];
  let switched;
  const watch = new ScreenshotWatcher(oldDir, info => events.push(info), null, info => {
    events.push(info);
    if (info.dir === oldDir) switched = watch.setDir(newDir);
  });
  try {
    await watch.start();
    fs.writeFileSync(oldFile, 'fake PNG sufficient for file discovery');
    await watch.rescan(false);
    assert.equal(events.length, 2);
    assert.equal(events[0].fileCreatedAt, fs.statSync(oldFile).birthtimeMs);
    for (const event of events) {
      assert.equal(event.file, screenshot);
      assert.equal(event.dir, oldDir);
      assert.equal(event.path, oldFile);
      assert.equal(event.at, events[0].at);
    }
    await switched;
    assert.equal(await watch.latest(), null);
    fs.writeFileSync(newFile, 'second screenshot');
    await watch.rescan(false);
    assert.equal(events[2].path, newFile);
    assert.equal(events[3].path, newFile);
    assert.equal((await watch.latest()).path, newFile);
  } finally {
    watch.stop();
    for (const file of [oldFile, newFile]) if (fs.existsSync(file)) fs.unlinkSync(file);
    for (const dir of [oldDir, newDir]) fs.rmdirSync(dir);
  }
});
