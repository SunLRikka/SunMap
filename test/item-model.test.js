'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createItemModels } = require('../src/item-model');
const { build } = require('../package.json');
const id = '544fb45d4bdc2dee738b4568', root = 'D:\\Private\\SPT';
const interpreters = async () => ['C:\\Python311\\python.exe'];

test('物品模型只读本机绝对目录和物品 ID，固定解释器参数，缓存限最后一件', async () => {
  let calls = 0;
  const service = createItemModels({ interpreters, execute(exe, args, opts, done) {
    calls++;
    assert.equal(exe, 'C:\\Python311\\python.exe');
    assert.deepEqual(args.slice(0, 2), ['-I', '-B']);
    assert.match(args[2], /[\\/]src[\\/]item-model\.py$/);
    assert.equal(args[3], root);
    assert.equal(opts.windowsHide, true);
    assert.ok(opts.timeout && opts.maxBuffer && !opts.shell);
    done(null, Buffer.from(args[4] === 'check' ? 'ready' : 'SM3D'));
  } });
  for (const path of ['', '..', '\\\\nas\\SPT', 'https://example.test']) {
    assert.equal((await service.read('a', path, id)).status, 'folder');
  }
  for (const value of ['--help', '../id', 'x', [id]]) {
    assert.equal((await service.read('a', root, value)).status, 'missing');
  }
  assert.equal(calls, 0);
  assert.equal((await service.read('a', root, 'check')).status, 'ready');
  const result = await service.read('a', root, id);
  assert.equal(result.status, 'ready');
  assert.equal(await service.read('b', root, id), result);
  assert.equal(calls, 2);
  service.clear();
  assert.notEqual(await service.read('a', root, id), result);
  assert.equal(calls, 3);
  assert.ok(build.asarUnpack.includes('src/item-model.py'));
});

test('缺依赖、目录无效、超时或解码失败时保留图片路径，不把子进程报错传到渲染层', async () => {
  const unavailable = createItemModels({ interpreters: async () => [] });
  assert.deepEqual(await unavailable.read('a', root, id), { status: 'dependency' });
  for (const [code, testId, status] of [[2, id, 'dependency'], [3, 'check', 'folder'],
    [3, id, 'missing'], ['ETIMEDOUT', id, 'missing'], [null, id, 'missing']]) {
    const svc = createItemModels({ interpreters, execute(_exe, _args, _opts, done) {
      done(code && { code }, Buffer.from('unexpected output'));
    } });
    assert.deepEqual(await svc.read(1, root, testId), { status });
  }
});

test('取消只终止该窗口的读取，关闭服务后旧结果不能覆盖新请求', async () => {
  const jobs = [];
  const svc = createItemModels({ interpreters, execute(_exe, _args, options, done) {
    jobs.push({ signal: options.signal, done });
  } });
  const first = svc.read('a', root, id), other = svc.read('b', root, id);
  await Promise.resolve();
  svc.cancel('a');
  assert.equal(jobs[0].signal.aborted, true);
  assert.equal(jobs[1].signal.aborted, false);
  const latest = svc.read('a', root, id);
  await Promise.resolve();
  jobs[0].done(null, Buffer.from('SM3D'));
  assert.equal(await first, null);
  svc.clear();
  for (const job of jobs.slice(1)) {
    assert.equal(job.signal.aborted, true);
    job.done(null, Buffer.from('SM3D'));
  }
  assert.deepEqual(await Promise.all([other, latest]), [null, null]);
});

function triangle() {
  const words = new Uint32Array(40);
  words.set([0x44334d53, 1, 1, 0, 0, 0, 0x3f800000, 4, 0xd9ffd8ff, 3, 1]);
  words.set([0, 3, 0, 1, 2], 35);
  return new Uint8Array(words.buffer);
}

test('模型格式校验贴图、顶点、边界、索引和字节长度', async () => {
  const { parseItemModel } = await import('../renderer/common/item-3d-renderer.js');
  const { images, meshes } = parseItemModel(triangle());
  assert.equal(images.length, 1);
  assert.equal(meshes[0].vertices.length, 24);
  assert.deepEqual([...meshes[0].batches[0].indices], [0, 1, 2]);
  for (const [index, value] of [[0,0], [1,20], [2,0], [6,0], [7,1200], [8,0], [9,0xffffffff],
    [10,0], [11,0x7fc00000], [35,1], [36,4], [39,3]]) {
    const data = triangle();
    new Uint32Array(data.buffer)[index] = value;
    assert.throws(() => parseItemModel(data), /无效/);
  }
  assert.throws(() => parseItemModel(triangle().slice(0,-1)));
  assert.throws(() => parseItemModel(new Uint8Array(17*1024*1024)));
});

test('本机 SPT 选择性实测，物品图像与网格只经内存管道传递', { skip: !process.env.SUNMAP_SPT_MODEL_TEST }, async () => {
  const { parseItemModel } = await import('../renderer/common/item-3d-renderer.js');
  const service = createItemModels();
  try {
    assert.equal((await service.read(1, process.env.SUNMAP_SPT_MODEL_TEST, 'check')).status, 'ready');
    for (const item of [id, '5644bd2b4bdc2d3b4c8b4572']) {
      const result = await service.read(1, process.env.SUNMAP_SPT_MODEL_TEST, item);
      const model = parseItemModel(result.bytes);
      assert.ok(model.images.length && model.meshes.length);
    }
    assert.equal((await service.read(1, process.env.SUNMAP_SPT_MODEL_TEST, '0'.repeat(24))).status, 'missing');
  } finally { service.clear(); }
});
