'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

test('咸狗牛肉肠保留无损 8 倍原图，所有原图和背景清单一一对应', async () => {
  const { backgrounds, artAliases } = await import('../renderer/common/item-art-data.js');
  const items = new Map(require('../data/economy-dump.json').items.map(i => [i.id, i]));
  const dir = path.join(root, 'data/item-art');
  assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(backgrounds).filter(id=>!artAliases[id]).map(id => id + '.webp').sort());
  const {itemArt}=await import('../renderer/common/item-art.js');
  for (const [id,master] of Object.entries(artAliases)) {
    assert.ok(!artAliases[master] && backgrounds[master] && backgrounds[id]);
    assert.equal(itemArt(id).sources[0], 'app://data/item-art/'+master+'.webp');
  }
  for (const [id, bg] of Object.entries(backgrounds)) {
    assert.ok(items.has(id), id);
    assert.equal(bg, items.get(id).bg || 'default', id);
  }
  const id = '635a758bfefc88a93f021b8a';
  const raw = fs.readFileSync(path.join(dir, id + '.webp'));
  assert.equal(raw.toString('ascii', 12, 16), 'VP8L');
  assert.ok(raw[24] & 16);
  const bits = raw.readUInt32LE(21);
  assert.deepEqual([(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1], [1016, 512]);
  assert.ok(backgrounds[id]);
});

test('原图维护脚本离线验证图片、来源、限额、续补和防降级', t => {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const run = (...args) => spawnSync(python, ['-B', ...args], { cwd: root, encoding: 'utf8' });
  const probe = run('-c', 'from PIL import Image');
  if (probe.error?.code === 'ENOENT' || probe.stderr?.includes("No module named 'PIL'")) {
    return t.skip('仅维护环境需要 Python 和 Pillow');
  }
  const result = run('test/item_art_maintenance.py');
  assert.equal(result.status, 0, result.error?.message || result.stderr);
});
