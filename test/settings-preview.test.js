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
  for (const [, id] of ids) assert.equal(previewScene(id), id.startsWith('set-mini-') ? 'radar' : 'map', id);
  assert.equal(previewScene('set-mini-guide-inspect'), 'radar');
  assert.equal(previewScene('set-offfloor'), 'map');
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
