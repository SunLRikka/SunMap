'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validWebp, syncItemIcons } = require('../tools/fetch-item-icons');
const { refreshOverlayPath } = require('../src/refresh-data');
const root = path.resolve(__dirname, '..');
const items = require('../data/economy-dump.json').items;
const doll = items.find(item => item.name === 'PMC 逃离玩偶');
const image = name => fs.readFileSync(path.join(root, 'data/item-icons', name));

test('内置图片与自动清单一致，PMC 逃离玩偶两张图片都可用', () => {
  const report = require('../data/item-icons/manifest.json');
  const files = new Set(fs.readdirSync(path.join(root, 'data/item-icons')));
  for (const [kind, list] of [['icon', report.missing], ['grid', report.gridMissing]]) {
    assert.deepEqual(list, items.filter(item => !files.has(item[kind])).map(item => item.id).sort());
    assert.deepEqual(report.missingItems.filter(item => item[kind]).map(item => item.id), list);
    assert.ok(validWebp(image(doll[kind])));
  }
  assert.ok(require('../package.json').build.files.includes('tools/fetch-item-icons.js'));
});

test('损坏、下载失败和补拉成功均按实际文件标记，打包版复用内置文件', async t => {
  const dir = fs.mkdtempSync(path.join(root, 'build', 'icon-test-'));
  t.after(() => {
    for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, file));
    fs.rmdirSync(dir);
  });
  fs.writeFileSync(path.join(dir, doll.icon), 'not a webp');
  let available = false;
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    assert.doesNotMatch(url, /grid-image/);
    return available ? new Response(image(doll.icon)) : new Response(null, { status: 404 });
  });
  const options = { dir, bundled: [doll.grid] };
  const first = await syncItemIcons([doll], options);
  assert.deepEqual(first.missingItems, [{ id: doll.id, name: doll.name, icon: true, grid: false }]);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(new URL(fetch.mock.calls[0].arguments[0]).hostname, 'assets.tarkov.dev');
  available = true;
  const second = await syncItemIcons([doll], options);
  assert.deepEqual(second.missingItems, []);
  await syncItemIcons([doll], options);
  assert.equal(fetch.mock.callCount(), 2);
  assert.ok(validWebp(fs.readFileSync(path.join(dir, doll.icon))));
  assert.equal(refreshOverlayPath(dir, 'item-icons/' + doll.icon), path.join(dir, 'item-icons', doll.icon));
  assert.equal(refreshOverlayPath(dir, 'item-icons/../outside-icon.webp'), null);
});
