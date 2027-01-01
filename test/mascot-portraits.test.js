'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chibiInstalled, mascotActive, syncTraderCostume, traderPortraitSlug, traderPortraitUrl } = require('../renderer/common/mascot-portraits.js');
const { normalizeMascotSettings } = require('../src/raid-mascots.js');
globalThis.AquaTraderLevel = require('../renderer/common/trader-level.js');
globalThis.AquaPlayerState = require('../renderer/common/player-state.js');
const { TRADER_IDS } = globalThis.AquaPlayerState;
const { playerBar } = require('../renderer/common/player-status-editor.js');
const active = { mascotBossUnlocked: true, mascotTrader: true, mascotBoss: false };
const vector = { ...active, mascotTraderStyle: 'vector' };
const original = 'app://data/trader-portraits/prapor.webp';
const costume = 'app://data/trader-portraits/cos_prapor.svg';
const sticker = 'app://data/trader-portraits/chibi-prapor.webp';
const traders = Object.values(require('../data/quests-dump.json').traders);
test.afterEach(() => syncTraderCostume({}));

test('商人贴纸与核准的 v3 清单逐人对应，不能混入早期稿', () => {
  assert.equal(chibiInstalled, true);
  const dir = path.join(__dirname, '..', 'data', 'trader-portraits');
  const slugs = traders.map(t => t.slug).sort();
  assert.equal(new Set(slugs).size, 16);
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.startsWith('chibi-')).sort(),
    slugs.map(slug => 'chibi-' + slug + '.webp').sort());
  // 交付清单按 slug 排序，将每行“slug 空格 sha256 换行”合并后计算整套摘要。
  const digest = createHash('sha256');
  for (const slug of slugs) {
    const file = fs.readFileSync(path.join(dir, 'chibi-' + slug + '.webp'));
    digest.update(slug + ' ' + createHash('sha256').update(file).digest('hex') + '\n');
  }
  assert.equal(digest.digest('hex'), '0fe87cf8c4e9834a17f128eb13286b5496dba58df6232b2a2f41ae1e4822b087');
});

test('商人头像反查拒绝其他目录及重复画风前缀', () => {
  for (const src of ['app://data/icons/chibi-btr-driver.webp', 'app://data/trader-portraits/chibi-.webp',
    'app://data/trader-portraits/chibi-chibi-btr-driver.webp', 'app://data/trader-portraits/cos_chibi-prapor.svg']) {
    assert.equal(traderPortraitSlug(src), '');
  }
});

test('大图查看器只为随包的商人和 Boss 换装图放行本地 SVG', async () => {
  const { safeWikiImage } = await import('../renderer/common/phase6-map-ui.js');
  for (const src of [costume,'app://data/icons/cos_big-pipe.svg']) assert.equal(safeWikiImage(src),src);
  for (const src of ['app://data/icons/other.svg','app://data/maps/cos_prapor.svg',
    'app://data/trader-portraits/sub/cos_prapor.svg','app://other/icons/cos_birdeye.svg',
    'app://other/trader-portraits/chibi-prapor.webp','app://data:1234/trader-portraits/chibi-prapor.webp']) {
    assert.equal(safeWikiImage(src),null);
  }
});

test('商人换装默认关闭，独立于 Boss 开关，暂停后恢复设置，未解锁不能启用', () => {
  for (const [config, expected] of [
    [{}, original], [{ mascotTrader: true }, original], [{ ...active, mascotTrader: 'true' }, original],
    [{ ...active, mascotTrader: false, mascotBoss: true }, original], [active, sticker],
    [{ ...active, mascotPaused: true }, original], [active, sticker], [vector, costume],
    [{ ...vector, mascotPaused: true }, original], [vector, costume],
    [{ ...active, mascotTraderStyle: 'chibi' }, sticker],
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

test('三种头像路径可反查并放大，幸存者仅在换装时显示', async () => {
  const { safeWikiImage } = await import('../renderer/common/phase6-map-ui.js');
  for (const [config, prefix, ext] of [[active, 'chibi-', '.webp'], [vector, 'cos_', '.svg'], [{}, '', '.webp']]) {
    syncTraderCostume(config);
    for (const { slug } of traders) {
      const src = traderPortraitUrl(slug);
      if (slug === 'survivor' && !config.mascotTrader) assert.equal(src, '');
      else {
        assert.equal(src, 'app://data/trader-portraits/' + prefix + slug + ext);
        assert.equal(traderPortraitSlug(src), slug);
        assert.equal(safeWikiImage(src), src);
        assert.ok(fs.existsSync(path.join(__dirname, '..', src.slice('app://'.length))), slug);
      }
    }
    for (const slug of ['', undefined, 'cos_prapor', 'chibi-prapor', '../prapor', 'prapor" alt="', 'https://example.invalid']) {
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
  for (const [config, expected] of [[active, sticker], [undefined, sticker], [vector, costume], [active, sticker], [{}, original]]) {
    syncTraderCostume(config, root, draft);
    assert.equal(root.image.src, expected);
    assert.equal(draft.image.src, expected);
    for (const review of [false, true]) {
      const html = playerBar({ traders: review ? [row] : { [row.traderId]: row } }, () => '俄商', review);
      assert.ok(html.includes(expected), expected);
    }
  }
});
