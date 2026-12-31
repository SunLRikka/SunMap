'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('地图显示页全部大小、倍率、透明度和位置控件均可自动切换对应画布', async () => {
  const { previewScene } = await import('../renderer/common/settings-preview.js');
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8')
    .split('data-settings-panel="map"')[1].split('data-settings-panel="value"')[0];
  const ids = [...html.matchAll(/id="(set-[^"]+-(?:opacity|size|scale|min|max|radius|zoom|position|shape|style))"/g)];
  assert.ok(ids.length >= 16);
  for (const [, id] of ids) assert.equal(previewScene(id), id.startsWith('set-mini-') ? 'radar' :
    id.startsWith('set-route-hud-') ? 'route' : 'map', id);
  assert.equal(previewScene('set-mini-guide-inspect'), 'radar');
  assert.equal(previewScene('set-offfloor'), 'map');
  for (const field of ['rings','step','max']) assert.equal(previewScene('set-range-' + field), 'map');
  assert.equal(previewScene('set-auto-floor'), null);
});

test('雷达与图片同比例缩放，放大查看只影响预览，室内外倍率互不覆盖', async () => {
  const { radarSample } = await import('../renderer/common/settings-preview.js');
  const data = { 'mini-size':180, 'mini-guide-size':78, 'mini-default-zoom':1, 'mini-indoor-zoom':1.65, 'mini-guide-position':'right' };
  const sample = (mode, fit = false) => radarSample(key => data[key], mode, fit, 320, 280);
  const small = sample('default');
  assert.deepEqual(small, { size:180, scale:.5, percent:78, photo:140, zoom:1, position:'right' });
  assert.equal(sample('indoor', true).zoom, 1.65);
  assert.equal(sample('default', true).scale * 180, 280);
  data['mini-size'] = 560;
  assert.equal(sample('default').scale, small.scale);
  assert.equal(sample('default').photo, 437);
});

test('地图样例使用地图自身的图标上限、下限、地名和个人标规则', async () => {
  const { markerSample } = await import('../renderer/common/settings-preview.js');
  const data = { 'marker-min':9, 'marker-max':22, 'marker-scale':1, 'marker-label-scale':1, 'label-scale':1, 'player-marker-size':1 };
  const sample = () => markerSample(key => data[key]);
  const normal = sample();
  assert.equal(normal.icon, 22);
  data['marker-min'] = 35;
  data['marker-label-scale'] = 2;
  data['player-marker-size'] = 3;
  const big = sample();
  assert.equal(big.max, 35);
  assert.equal(big.icon, 35);
  assert.equal(big.label, normal.label * 2);
  assert.ok(big.player > normal.player && big.place > normal.place);
});

test('实图预览对应海关化学品载具的两张离线参考图，资源存在', () => {
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');
  const id = html.match(/id="mini-guide-image"[^>]+task-shots\/([\w-]+)\.webp/)[1];
  const guide = require('../data/task-guides.json').guides['597a0f5686f774273b74f676'];
  assert.ok(guide.guideHtml.includes('data-shot="' + id + '"'));
  assert.equal(guide.guideHtml.match(/data-shot=/g).length, 2);
  assert.ok(fs.existsSync(path.join(__dirname, '../data/task-shots', id + '.webp')));
});

test('背包预览复用当前模式估值、真实占格、任务保护和类别筛选，筛选不改总估值', async () => {
  const { backpackPreview } = require('../src/backpack-preview');
  const { orderPreviewRows } = await import('../renderer/common/settings-preview.js');
  const items = new Map(Object.values(require('../data/economy-dump.json').items).map(i => [i.id, i]));
  const manual = { pve: Object.fromEntries([...items.keys()].map(id => [id, 11000])) };
  manual.pve['5751a25924597722c463c472'] = 2000;
  manual.pve['57347ca924597744596b4e71'] = 50000;
  const options = { threshold: 10000, preferManual: true, policy: { backpackKeepFood: false } };
  assert.equal(backpackPreview(items, 'pve', manual).rows.length, 4);
  const all = backpackPreview(items, 'pve', manual, options);
  assert.deepEqual(all.rows.map(row => row.advice), ['keep', 'low', 'low', 'value', 'review']);
  assert.equal(all.rows[1].perSlot, 5500);
  assert.equal(orderPreviewRows(all.rows, 'advice-asc')[0].advice, 'low');
  assert.equal(orderPreviewRows(all.rows, 'totalPrice-desc')[0].advice, 'value');
  const filters = { low: false, keep: false, value: false };
  const review = backpackPreview(items, 'pve', manual, { ...options, filters });
  assert.deepEqual(review.rows.map(row => row.advice), ['review']);
  assert.equal(review.inventoryValue, all.totals.knownValue);
  const none = backpackPreview(items, 'pve', manual, { ...options, filters: { ...filters, review: false } });
  assert.equal(none.rows.length, 0);
  assert.equal(none.inventoryValue, all.totals.knownValue);
});

test('F3 预览同步主价、版本、阵营和本人、队友需求，样例不取用存档', async () => {
  const { f3Sample } = await import('../renderer/common/f3-preview.js');
  const display = { primary:'bag', brief:{needs:2}, peers:true, peerHideout:true, conversion:false, inventory:false };
  const result = f3Sample(display, { strategy:'trader', side:'BEAR', edition:'eod' });
  assert.equal(result.bagPrice,result.match.sell[0].p);
  assert.equal(result.display.brief.needs,2);
  assert.deepEqual(result.match.fleaProfit,require('../renderer/common/flea-market').fleaProfit(17000,8882,3,10));
  assert.equal(f3Sample({fleaProfit:false}).match.fleaProfit,null);
  assert.equal(result.conversionHint,null);
  assert.equal(result.needs.inventory,null);
  assert.equal(result.needs.rows.filter(r=>r.peer).length,2);
  assert.ok(result.needs.rows.some(r=>r.text.includes('黑边')));
  assert.ok(result.needs.rows.some(r=>r.text.includes('BEAR')));
  const personal = f3Sample({ personal:false, hideout:false });
  assert.deepEqual(personal.needs.rows,[]);
  assert.ok(personal.conversionHint.extraPerSlot>0);
});
