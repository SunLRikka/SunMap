'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { libraryBossRows, bossPortrait, bossDetailHtml } = require('../renderer/common/boss-library.js');
const { bossCostume, bossKey } = require('../renderer/common/boss-costume.js');
const { buildPovodyrReport } = require('../renderer/common/boss-supplement.js');
const { sentryGear, bossWeapons } = require('../renderer/common/boss-gear.js');
const wiki = require('../data/wiki-boss-details.json');
const { modes } = require('../data/bosses-dump.json');
const economy = new Map(require('../data/economy-dump.json').items.map(x => [x.id, x]));
const report = buildPovodyrReport(wiki);
const options = {
  escapeHtml: value => String(value).replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
  itemById: id => economy.get(id),
  itemIconHtml: item => '<img src="app://data/item-icons/' + item.icon + '">',
};
const coverage = mode => libraryBossRows(modes[mode], wiki, report);
const detail = b => bossDetailHtml(b, b.name, options);

test('每种模式的 Boss 都能打开血量、装备与 Wiki 详情，离线增补不推算概率', () => {
  for (const mode of Object.keys(modes)) {
    const rows = coverage(mode);
    assert.equal(new Set(rows.map(b => b.id)).size, rows.length);
    for (const b of rows) {
      assert.ok(b.page?.wikiId, b.id);
      const html = detail(b);
      assert.match(html, /总生命值/);
      assert.match(html, /中文 Wiki.*英文 Wiki/);
      assert.match(html, /class="boss-item" data-act="item-detail"/);
      const original = modes[mode].find(row => row.id === b.id);
      assert.equal(b.maxSpawnChance, original ? original.maxSpawnChance : null);
      assert.deepEqual(b.maps, original?.maps || []);
    }
    const variants = rows.filter(b => b.normalizedName === 'black-div');
    for (const [key, title] of [['terminal', '码头'], ['icebreaker', '破冰船'], [undefined, '游荡']]) {
      assert.equal(variants.find(b => b.maps[0]?.mapKey === key)?.page.name, '黑色军团[' + title + ']');
    }
  }
});

const vectorBosses = new Set(['birdeye', 'big-pipe', 'vengeful-killa']);
test('三名增补 Boss 的地图、资料库列表与详情共用各自的矢量图，关闭换装仍用普通头像', () => {
  const rows = coverage('regular').filter(b => vectorBosses.has(b.normalizedName));
  assert.equal(rows.length,vectorBosses.size);
  for (const b of rows) {
    const file = 'cos_' + b.normalizedName + '.svg';
    for (const name of [b.name,b.normalizedName,b.portrait]) assert.equal(bossCostume(name),file);
    for (const hero of [false,true]) {
      const html = bossPortrait(b,true,options.escapeHtml,hero);
      assert.ok(html.includes('src="app://data/icons/' + file + '"'));
      assert.doesNotMatch(html,/data-fallback|\.webp|\.png/);
      assert.ok(bossPortrait(b,false,options.escapeHtml,hero).includes('/boss-portraits/' + b.portrait + '.webp'));
    }
  }
});

test('每名 Boss 都有离线原图，位图换装详情用原尺寸透明立绘，失败退回同一人物的列表图', () => {
  const assets = new Set();
  for (const b of coverage('regular')) {
    for (const on of [false, true]) {
      const img = bossPortrait(b, on, options.escapeHtml, true);
      const src = img.match(/src="app:\/\/data\/([^"]+)"/)[1];
      assert.match(img, /class="boss-hero"/);
      const list = bossPortrait(b, on, options.escapeHtml);
      if (on) {
        assert.ok(bossKey(b.normalizedName),b.normalizedName);
        const thumb = 'icons/' + bossCostume(b.normalizedName);
        assert.ok(list.includes('src="app://data/' + thumb + '"'));
        if (vectorBosses.has(b.normalizedName)) assert.equal(src,thumb);
        else {
          assert.ok(img.includes('data-fallback="app://data/' + thumb + '"'));
          assert.equal(src, 'boss-portraits/cos_' + bossKey(b.normalizedName) + '.webp');
          assets.add(src);
        }
      } else {
        assert.ok(src.startsWith('boss-portraits/'));
        assert.ok(list.includes(src));
        assert.doesNotMatch(img, /data-fallback/);
      }
      assert.ok(fs.statSync(path.join(__dirname, '../data', src)).size > 100, src);
    }
  }
  assert.equal(assets.size, 20);
  for (const src of assets) {
    const bytes = fs.readFileSync(path.join(__dirname, '../data', src));
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8L');
    const fields = bytes.readUInt32LE(21);
    assert.ok((fields & 0x3fff) + 1 >= 600 && ((fields >>> 14) & 0x3fff) + 1 >= 600, src);
    assert.ok(fields & (1 << 28), src);
  }
});

test('本体、护卫和幻影的装备、弹药和战利品逐个保留物品 ID，专用武器有独立资料', () => {
  const rows = coverage('regular');
  const ids = new Set();
  for (const b of rows) {
    const html = detail(b);
    const groups = b.report ? b.report.units.flatMap(u => u.groups)
      : b.normalizedName === 'af' ? sentryGear : b.page.sections.flatMap(s => s.gear || []);
    for (const item of groups.flatMap(g => g.items).flatMap(x => [x, ...x.ammo || []])) {
      const id = item.path.slice('/item/'.length);
      ids.add(id);
      if (economy.has(id)) {
        assert.ok(html.includes('data-act="item-detail" data-id="' + id + '"'), item.name || id);
        assert.ok(html.includes(options.itemIconHtml(economy.get(id))));
        assert.ok(fs.existsSync(path.join(__dirname, '../data/item-icons', economy.get(id).icon)));
      } else {
        assert.ok(bossWeapons[id]?.description, item.name);
        const icon = 'boss-' + bossWeapons[id].symbol + '.svg';
        assert.ok(html.includes(icon) && fs.existsSync(path.join(__dirname, '../renderer/common', icon)));
        assert.ok(html.includes('/item/' + id) && html.includes('武器示意图'));
      }
    }
  }
  for (const page of Object.values(wiki.entries)) {
    for (const item of page.sections.flatMap(s => s.gear || []).flatMap(g => g.items)) {
      assert.ok(ids.has(item.path.slice('/item/'.length)), page.name + ' / ' + item.name);
    }
  }
});

test('缺页保留原始 Boss 信息，异常外链和文本不生成任意链接或标签', () => {
  const boss = libraryBossRows([{ id: 'unknown', normalizedName: 'unknown', name: '未知' }], null, null)[0];
  assert.match(detail(boss), /暂未收录装备资料/);
  boss.page = { sections: [{ gear: [{ title: '<script>', items: [{ name: '<img>', path: 'https://invalid.foo/' }] }] }] };
  assert.doesNotMatch(detail(boss), /<script>|<img>|invalid\.foo/);
});
