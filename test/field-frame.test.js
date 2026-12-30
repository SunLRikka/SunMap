'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { observation } = require('../src/field-events');
const { createFrameReader } = require('../src/field-frame');

test('回顾允许跨分钟落盘，仅显示时间、位置、朝向和文件签名都匹配的原图', async t => {
  const root = await fs.mkdtemp(path.join(require('node:os').tmpdir(),'sunmap-frame-'));
  const name = '2026-10-10[08-00]_3, 1, 5_0, 0, 0, 1_0 (0).png';
  const file = path.join(root,name);
  t.after(async () => {
    await fs.unlink(file).catch(() => {});
    await fs.rmdir(root);
  });
  const at = new Date('2026-10-10T08:01:02');
  await fs.copyFile(path.join(__dirname,'../renderer/guide.png'),file);
  await fs.utimes(file,at,at);
  const point = observation(name,+at);
  const read = createFrameReader();
  assert.match(await read(root,point), /^data:image\/png;base64,/);
  for (const k of ['at','x','y','z','yaw']) {
    assert.equal(await read(root,{ ...point,[k]:point[k]+1 }),null);
  }
  await fs.writeFile(file,'unrelated contents');
  await fs.utimes(file,at,at);
  assert.equal(await read(root,point),null);
  await fs.unlink(file);
  assert.equal(await read(root,point),null);
});
