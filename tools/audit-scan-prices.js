'use strict';

// node tools/audit-scan-prices.js --economy=<带 scanHistory 的 economy-dump.json>
// 每件只计一次。首个留出小时的起点是本组统一的预测时刻，参照品无需满足评分资格。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { blockedOnFlea, priorScans, snapshotOffer, trustedSource } = require('../renderer/common/flea-market');
const { buildPriceModel } = require('../src/price-model');
const { marketTaskNeeds } = require('../src/market-task-needs');
const { medianPercent } = require('./audit-season-prices');

const HOUR = 3600000;
const MODES = ['regular', 'pve'];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
}

function scanRecords(item, mode, fetchedAt) {
  const q = item.p?.[mode];
  if (!MODES.includes(mode) || blockedOnFlea(item) || !q || (q.currency && q.currency !== 'RUB')) return [];
  const scan = Date.parse(q.scan);
  const rows = Array.isArray(q.scanHistory) ? q.scanHistory.filter(r => Array.isArray(r) && r[0] < scan) : [];
  const latest = snapshotOffer(item, mode, fetchedAt);
  if (latest) rows.push([scan, latest, q.base]);
  return rows;
}

function splitScans(item, mode, fetchedAt, rows = scanRecords(item, mode, fetchedAt)) {
  if (!rows.length) return null;
  const base = item.p[mode].base;
  // priorScans 的右端点不包含在内。图表 samples、updated 和最后一次抓取时的均价不能补样本。
  const scans = priorScans(rows, base, Date.parse(fetchedAt) + 1);
  if (scans.length < 4) return null;
  const cutoff = Math.floor(scans.at(-3)[0] / HOUR) * HOUR;
  const train = priorScans(rows, base, cutoff);
  const prices = train.map(r => r[1]);
  return {
    train, cutoff,
    actual: median(scans.slice(-3).map(r => r[1])),
    previous: prices.at(-1), historical: median(prices),
    group: prices.length >= 3 && Math.max(...prices) <= Math.min(...prices) * 1.25 ? 'stable' : 'sparseOrVolatile',
  };
}

function trainingEconomy(catalog, mode, histories, cutoff) {
  const fetchedAt = new Date(cutoff).toISOString();
  const items = catalog.items.map(item => {
    const q = item.p?.[mode];
    if (!q) return { ...item, p: {} };
    const { base, buy, sell, currency } = q;
    // 先按本组截止时间排除未来，再做小时去重和截尾。不能用参照品自己的末三点决定过去能看见什么。
    const scanHistory = priorScans(histories.get(item.id), base, cutoff);
    return { ...item, p: { [mode]: { base, buy, sell, currency, scan: fetchedAt, scanHistory } } };
  });
  return { source: catalog.source, traders: catalog.traders, fetchedAt, items };
}

function audit({ economy, catalog, market, requirements, baseline }, mode, build = buildPriceModel) {
  if (!MODES.includes(mode)) throw Error('仅支持 regular 和 pve 卢布市场');
  if (![economy, catalog, market].every(d => trustedSource(d.source)) ||
      catalog.fetchedAt !== baseline.s2.economyAt || market.fetchedAt !== baseline.s2.marketAt ||
      !baseline.reference?.[mode]) throw Error('缺少匹配的同模式校准快照');
  const ready = Math.max(...[catalog.fetchedAt, market.fetchedAt, requirements.fetchedAt,
    baseline.early.economyAt, baseline.s1.economyAt, baseline.s1.marketAt].map(Date.parse));
  if (!(ready < Date.parse(economy.fetchedAt))) throw Error('校准或任务快照晚于扫描，不能回放');
  if (Object.values(baseline.history[mode]).some(r => !(r?.[0] <= Date.parse(baseline.early.economyAt)))) {
    throw Error('季初参照包含未来扫描');
  }
  const source = new Map(economy.items.map(item => [item.id, item]));
  const histories = new Map(), splits = new Map(), cohorts = new Map(), errors = [];
  let beforeBaseline = 0;
  for (const item of catalog.items) {
    const current = source.get(item.id), p = item.p?.[mode];
    if (!current || !p || blockedOnFlea(item) || (p.currency && p.currency !== 'RUB') || p.base !== current.p?.[mode]?.base) continue;
    const rows = scanRecords(current, mode, economy.fetchedAt);
    if (!rows.length) continue;
    histories.set(item.id, rows);
    const split = splitScans(current, mode, economy.fetchedAt, rows);
    if (!split) continue;
    if (split.cutoff <= ready) { beforeBaseline++; continue; }
    splits.set(item.id, split);
    if (!cohorts.has(split.cutoff)) cohorts.set(split.cutoff, []);
    cohorts.get(split.cutoff).push(item.id);
  }
  for (const [cutoff, ids] of cohorts) {
    const training = trainingEconomy(catalog, mode, histories, cutoff);
    const model = build({ economy: training, market, requirements, baseline,supply:require('../data/market-supply.json') }, mode);
    for (const id of ids) {
      const { actual, previous, historical, group } = splits.get(id);
      const estimate = model.stableFor(model.rows.get(id))?.mid;
      if (!Number.isFinite(estimate) || estimate <= 0) continue;
      const error = value => Math.abs(value / actual - 1);
      errors.push({ group, previous: error(previous), historical: error(historical), model: error(estimate) });
    }
  }
  function score(group) {
    const rows = errors.filter(r => !group || r.group === group);
    const mdape = field => medianPercent(rows.map(r => r[field]));
    return { count: rows.length, previous: mdape('previous'), historical: mdape('historical'), model: mdape('model') };
  }
  const cutoffs = [...cohorts.keys()].sort((a, b) => a - b).map(t => new Date(t).toISOString());
  return { mode, baselineAt: new Date(ready).toISOString(), firstCutoff: cutoffs.at(0), lastCutoff: cutoffs.at(-1),
    beforeBaseline, eligible: splits.size, missingEstimate: splits.size - errors.length,
    all: score(), stable: score('stable'), sparseOrVolatile: score('sparseOrVolatile') };
}

function run(file) {
  const baseline = require('../data/market-baseline.json');
  const ref = baseline.s2.ref;
  if (!/^[a-f0-9]{7,40}$/.test(ref)) throw Error('无效校准版本');
  function snapshot(name) {
    return JSON.parse(execFileSync('git', ['show', ref + ':data/' + name + '-dump.json'], {
      cwd: path.resolve(__dirname, '..'), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    }));
  }
  const economy = JSON.parse(fs.readFileSync(file, 'utf8'));
  const data = { economy, baseline, catalog: snapshot('economy'), market: snapshot('market'),
    requirements: marketTaskNeeds(snapshot('requirements')) };
  return { fetchedAt: economy.fetchedAt, ref, metric: '绝对百分比误差中位数（%）',
    target: '末三次有效小时最低挂单的中位数，每件商品一次，三方法仅比较均可评分的同一批商品。',
    training: '同组所有商品只取预测小时开始前最多 7 天、24 个小时点，同小时只取末次。参照品无需满足评分资格，模型另用冻结的校准快照。',
    stableRule: '训练至少 3 个小时点，且最高价不超过最低价的 1.25 倍。其余归入稀疏或波动组。',
    limits: '扫描可不连续，最低挂单不等于实际成交。单个本地快照，无法代表其他时间段、赛季或个人商人等级。',
    modes: MODES.map(mode => audit(data, mode)) };
}

if (require.main === module) {
  const file = process.argv.slice(2).find(s => s.startsWith('--economy='))?.slice('--economy='.length);
  if (!file) throw Error('请传入 --economy=<带小时扫描记录的本地快照>');
  console.log(JSON.stringify(run(file), null, 2));
}
module.exports = { audit, splitScans, trainingEconomy };
