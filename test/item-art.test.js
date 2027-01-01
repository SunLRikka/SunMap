'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

test('咸狗牛肉肠保留无损 8 倍原图，所有原图和背景清单一一对应', async () => {
  const { backgrounds, artAliases, extraLabels } = await import('../renderer/common/item-art-data.js');
  const captions = { ...extraLabels, ...require('../data/item-labels/ch.json') };
  const items = new Map((await require('../tools/fetch-item-icons').artCatalog()).map(i => [i.id, i]));
  const dir = path.join(root, 'data/item-art');
  assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(backgrounds).filter(id=>!artAliases[id]).map(id => id + '.webp').sort());
  const {itemArt,localItemImage}=await import('../renderer/common/item-art.js');
  assert.deepEqual(new Set(Object.keys(backgrounds)), new Set(items.keys()));
  for (const [id,master] of Object.entries(artAliases)) {
    assert.ok(!artAliases[master] && backgrounds[master] && backgrounds[id]);
    assert.equal(itemArt(id).sources[0], 'app://data/item-art/'+master+'.webp');
    const src = itemArt(id).sources[0];
    assert.equal(localItemImage(src,id).id, id);
    assert.equal(localItemImage(src,'../unsafe').id, master);
    assert.equal(localItemImage(src,id).bg, backgrounds[id]);
  }
  for (const [id, bg] of Object.entries(backgrounds)) {
    assert.ok(items.has(id), id);
    assert.ok(captions[id]?.trim(),id+' 缺少物品角标');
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

test('共用原图仍保留房号，通用狗牌走同一检视和仓库图片入口', async () => {
  const { localItemImage, isItemArtId, itemArt } = await import('../renderer/common/item-art.js');
  const { stashArtHtml } = await import('../renderer/common/stash-art.js');
  const { inspectionData } = await import('../renderer/common/item-presentation.js');
  const items = require('../data/economy-dump.json').items;
  for (const name of ['宿舍306房间钥匙','狗牌']) {
    const item = items.find(i=>i.name===name);
    const original = itemArt(item.id).sources[0];
    assert.equal(localItemImage('app://data/item-icons/'+item.icon).original,original);
    assert.equal(inspectionData(item).sources[0],original);
    assert.ok(stashArtHtml(item,item).includes('data-art-id="'+item.id+'"'));
    assert.ok(isItemArtId(item.id));
  }
  assert.ok(!isItemArtId('customdogtags12345678911'));
  assert.ok(!isItemArtId('../customdogtags12345678910'));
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
