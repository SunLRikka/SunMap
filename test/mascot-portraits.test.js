'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { mascotActive, syncTraderCostume, traderPortraitUrl } = require('../renderer/common/mascot-portraits.js');
const { normalizeMascotSettings } = require('../src/raid-mascots.js');
globalThis.AquaTraderLevel = require('../renderer/common/trader-level.js');
globalThis.AquaPlayerState = require('../renderer/common/player-state.js');
const { TRADER_IDS } = globalThis.AquaPlayerState;
const { playerBar } = require('../renderer/common/player-status-editor.js');
const active = { mascotBossUnlocked: true, mascotTrader: true, mascotBoss: false };
const original = 'app://data/trader-portraits/prapor.webp';
const costume = 'app://data/trader-portraits/cos_prapor.svg';
test.afterEach(() => syncTraderCostume({}));

test('大图查看器只为随包的商人和 Boss 换装图放行本地 SVG', async () => {
  const { safeWikiImage } = await import('../renderer/common/phase6-map-ui.js');
  for (const src of [costume,'app://data/icons/cos_big-pipe.svg']) assert.equal(safeWikiImage(src),src);
  for (const src of ['app://data/icons/other.svg','app://data/maps/cos_prapor.svg',
    'app://data/trader-portraits/sub/cos_prapor.svg','app://other/icons/cos_birdeye.svg']) {
    assert.equal(safeWikiImage(src),null);
  }
});

test('商人换装默认关闭，独立于 Boss 开关，暂停后恢复设置，未解锁不能启用', () => {
  for (const [config, expected] of [
    [{}, original], [{ mascotTrader: true }, original], [{ ...active, mascotTrader: 'true' }, original],
    [{ ...active, mascotTrader: false, mascotBoss: true }, original], [active, costume],
    [{ ...active, mascotPaused: true }, original], [active, costume],
  ]) {
    const saved = structuredClone(config);
    normalizeMascotSettings(saved);
    syncTraderCostume(JSON.parse(JSON.stringify(saved)));
    assert.equal(traderPortraitUrl('prapor'), expected);
    assert.equal(saved.mascotTrader, config.mascotBossUnlocked === true && config.mascotTrader === true);
    assert.equal(saved.mascotBoss, config.mascotBoss === true);
  }
  assert.equal(mascotActive({ ...active, mascotPaused: true }), false);
});

test('商人头像均有随包文件，幸存者仅在换装时显示，不接受外部路径或直接指定 cos 文件名', () => {
  const traders = Object.values(require('../data/quests-dump.json').traders);
  assert.equal(new Set(traders.map(t => t.slug)).size, 16);
  for (const config of [active, {}]) {
    syncTraderCostume(config);
    for (const { slug } of traders) {
      const src = traderPortraitUrl(slug);
      if (slug === 'survivor' && !config.mascotTrader) assert.equal(src, '');
      else {
        assert.ok(src.endsWith('/' + (config.mascotTrader ? 'cos_' + slug + '.svg' : slug + '.webp')));
        assert.ok(fs.existsSync(path.join(__dirname, '..', src.slice('app://'.length))), slug);
      }
    }
    for (const slug of ['', undefined, 'cos_prapor', '../prapor', 'prapor" alt="', 'https://example.invalid']) {
      assert.equal(traderPortraitUrl(slug), '');
    }
  }
});

test('角色栏、核对页、已打开的图片与暂存的角色编辑页随同一开关更新', () => {
  const makeRoot = () => {
    const image = { src: original, getAttribute() { return this.src; } };
    return { image, querySelectorAll() { return [image]; } };
  };
  const root = makeRoot(), draft = makeRoot();
  const row = { traderId: TRADER_IDS.prapor, level: 1, standing: 0 };
  for (const [config, expected] of [[active, costume], [undefined, costume], [{}, original]]) {
    syncTraderCostume(config, root, draft);
    assert.equal(root.image.src, expected);
    assert.equal(draft.image.src, expected);
    for (const review of [false, true]) {
      const html = playerBar({ traders: review ? [row] : { [row.traderId]: row } }, () => '俄商', review);
      assert.ok(html.includes(expected), expected);
    }
  }
});
