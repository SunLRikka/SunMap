'use strict';

// 快照和单件报价分开计时。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const libSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'library.js'), 'utf-8');
const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf-8');

test('顶栏和刷新事件只报告已写入的经济快照时间', () => {
  const paint = libSrc.slice(libSrc.indexOf('function paintDataTime()'), libSrc.indexOf('function switchTab('));
  assert.match(paint, /upstreamDataTime\(\)/);
  assert.doesNotMatch(paint, /Date\(|Date.now|updated/);
  assert.match(mainSrc, /lastPriceUpdateAt = readSnapshotTime\(refreshFile\('economy-dump.json'\)\)/);
  assert.doesNotMatch(mainSrc, /lastPriceUpdateAt = new Date\(\)/);
});

test('资料库来源页：数据时间用上游时间', () => {
  // 定位到"数据来源与版权"那块（不是物品详情的 522 行）
  const at = libSrc.indexOf('数据来源与版权');
  const block = libSrc.slice(at, at + 900);
  assert.match(block, /upstreamDataTime\(\)|upT/);
  assert.ok(!/d\.fetchedAt/.test(block), '来源页不该再直接用 fetchedAt');
});

test('OCR 查价：priceSummary 带 updated，payload 优先用上游时间', () => {
  const ps = mainSrc.slice(mainSrc.indexOf('function priceSummary('), mainSrc.indexOf('function traderName('));
  assert.match(ps, /updated:\s*\(p && p\.updated\)/, 'priceSummary 没带上游 updated');
  const at = mainSrc.indexOf('payload.priceAt =');
  const block = mainSrc.slice(at - 400, at + 200);
  assert.match(block, /payload\.match\.updated|upAt/, 'OCR 浮窗没用上游时间');
  assert.match(block, /upAt \|\| econFetchedAt/, '没有"上游时间优先、抓取时间兜底"');
});
