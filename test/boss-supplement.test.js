'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { withBossSupplement, povodyrReportHtml } = require('../renderer/common/boss-supplement');
const { matchText, queryTokens } = require('../renderer/common/item-search');

test('Povodyr 暂用资料可按本体、护卫、幻影及装备检索，未编造点位、概率或人数', () => {
  const base = [{ id: 'killa', name: 'Killa' }];
  const rows = withBossSupplement(base);
  assert.equal(base.length, 1);
  assert.equal(rows.length, 2);
  const boss = rows.at(-1);
  assert.equal(boss.maxSpawnChance, null);
  assert.deepEqual(boss.maps, []);
  assert.equal(boss.report.summary, '本体 990 · 护卫 665 · 幻影 700');
  for (const q of ['Povodyr', 'povodyr 护卫', '幻影', 'AP-20', '7N31', 'Tunnel map', 'TV-110']) {
    assert.ok(matchText(boss.report.search, queryTokens(q)), q);
  }
  const html = povodyrReportHtml(String);
  assert.match(html, /头部.*120.*45.*100.*胸部.*225.*130.*100.*腹部.*165.*110.*100/);
  assert.match(html, /总生命值.*990.*665.*700/);
  assert.match(html, /护卫可搜身.*幻影会补充.*消失.*受击语音.*不会造成伤害/);
  assert.doesNotMatch(html, /\d+\s*(名|位|个|人|%)/);
  assert.match(html, /暂用资料.*1286383966913298454.*中文 Wiki（分类）.*英文 Wiki（分类）/);
});

test('上游已有同名 Boss 时按模式沿用原记录，重复应用不增行', () => {
  const rows = withBossSupplement([]);
  assert.equal(withBossSupplement(rows), rows);
  for (const entry of [{ normalizedName: 'povodyr' }, { name: 'Povodyr' }, { id: 'bossPovodyr' }]) {
    const snapshot = [entry];
    assert.equal(withBossSupplement(snapshot), snapshot);
  }
});
