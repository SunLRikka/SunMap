'use strict';

// 离线横截面核验。目标物品的当前挂单只用于评分，不能参与参照价格的计算。
const assert = require('node:assert/strict');
const { buildPriceModel, describePrice } = require('../src/price-model');
const { blockedOnFlea } = require('../renderer/common/flea-market');
const data = {
  economy: require('../data/economy-dump.json'), market: require('../data/market-dump.json'),
  requirements: require('../data/requirements-dump.json'), baseline: require('../data/market-baseline.json'),
};

function medianPercent(errors) {
  if (!errors.length) return null;
  errors.sort((a,b) => a-b);
  const i = Math.floor(errors.length / 2);
  return +((errors[i] + errors[errors.length-1-i]) * 50).toFixed(1);
}

function audit(mode) {
  const model = buildPriceModel(data, mode);
  const errors = [], pairedErrors = [], previousErrors = [];
  let explanations = 0, estimates = 0, quotes = 0, paired = 0, inside = 0;
  for (const row of model.rows.values()) {
    const { id, item, old, q } = row;
    const result = describePrice(model, id);
    if (q) quotes++;
    if (q && old) paired++;
    if (!result) continue;
    assert.ok(result.summary.trim(), id);
    assert.doesNotMatch([result.summary, ...result.details].join(' '), /\b(?:NaN|undefined|Infinity)\b/, id);
    explanations++;
    const { low, mid, high, currency } = result;
    if (mid === null) {
      assert.deepEqual([low,high,currency], [null,null,null], id);
      continue;
    }
    assert.ok(mode !== 'pvps' && !blockedOnFlea(item) && currency === 'RUB', id);
    assert.ok([low,mid,high].every(Number.isSafeInteger) && 0 < low && low <= mid && mid <= high, id);
    estimates++;
    if (!q) continue;
    if (low <= q.last && q.last <= high) inside++;
    const error = Math.abs(mid/q.last - 1);
    errors.push(error);
    if (old) {
      pairedErrors.push(error);
      previousErrors.push(Math.abs(old/q.last - 1));
    }
  }
  return {mode, items:model.rows.size, explanations, estimates, quotes, paired, scored:errors.length, inside,
    medianErrorPct:medianPercent(errors), pairedScored:pairedErrors.length,
    pairedMedianErrorPct:medianPercent(pairedErrors), previousMedianErrorPct:medianPercent(previousErrors)};
}

for (const mode of ['regular','pve','pvps']) console.log(JSON.stringify(audit(mode)));
