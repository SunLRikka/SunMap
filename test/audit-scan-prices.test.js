'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { audit, splitScans } = require('../tools/audit-scan-prices');

const at = h => Date.UTC(2026, 11, 30) + h * 3600000;
const iso = h => new Date(at(h)).toISOString();
const source = 'json.tarkov.dev';

function quote(start, prices) {
  const end = start + prices.length - 1;
  return { base: 10, last: prices.at(-1), scan: iso(end), offers: 10, avg: 12345, samples: [[at(19), 99999]],
    scanHistory: prices.slice(0, -1).map((n, i) => [at(start + i), n, 10]) };
}

function fixture() {
  const items = [
    { id: 'A', p: { regular: quote(4, [80, 90, 100, 5000, 120, 100]), pve: quote(6, [300, 310, 320, 330]) } },
    { id: 'B', p: { regular: quote(6, [150, 300, 150, 120, 150, 180]) } },
  ];
  const catalog = { source, fetchedAt: iso(2), items: items.map(i => ({ id: i.id, p: {
    regular: { base: 10, sell: [], last: 1000, avg: 2000 }, pve: { base: 10, last: 3000 },
  } })) };
  return { economy: { source, fetchedAt: iso(20), items }, catalog, market: { source, fetchedAt: iso(3) },
    requirements: { fetchedAt: iso(0) }, baseline: { s2: { economyAt: iso(2), marketAt: iso(3) },
      s1: { economyAt: iso(-24), marketAt: iso(-23) }, early: { economyAt: iso(1) },
      history: { regular: {}, pve: {} }, reference: { regular: {}, pve: {} } } };
}

test('同小时保留末次有效扫描，跳过错基准、未来、过期、空挂单，评分只用末三小时样本中位数', () => {
  const q = quote(3, [80, 100, 90, 4000, 120, 100]);
  q.scanHistory.push([at(3.5), 82, 10], [at(5.4), 132, 11], [at(9), 6666, 10], [at(-190), 321, 10],
    [at(6.9), -110, 10], [at(10), 2222, 10], null);
  const item = { p: { regular: q } };
  const split = splitScans(item, 'regular', iso(9));
  assert.deepEqual(split.train.map(r => r[1]), [82, 100, 90]);
  assert.equal(split.actual, 120);
  assert.equal(split.cutoff, at(6));
  assert.equal(split.group, 'stable');
  q.offers = 0;
  assert.equal(splitScans(item, 'regular', iso(9)).actual, 120);
  assert.equal(splitScans(item, 'regular', iso(9)).cutoff, at(5));
  q.currency = 'EUR';
  assert.equal(splitScans(item, 'regular', iso(9)), null);
  assert.equal(splitScans(item, 'pvps', iso(9)), null);
});

test('每组统一按预测小时截止，较早商品在截止前已出现的留出价可作为后续预测的历史', () => {
  const data = fixture();
  const calls = [];
  const result = audit(data, 'regular', ({ economy }, mode) => {
    calls.push(economy.fetchedAt);
    assert.equal(mode, 'regular');
    const [a, b] = economy.items.map(item => {
      assert.deepEqual(Object.keys(item.p), [mode]);
      const p = item.p[mode];
      assert.equal(p.scan, economy.fetchedAt);
      assert.ok(p.scanHistory.every(([t]) => t < Date.parse(p.scan)));
      assert.ok(!('last' in p || 'avg' in p || 'samples' in p));
      return p.scanHistory.map(r => r[1]);
    });
    assert.deepEqual(a, economy.fetchedAt === iso(7) ? [80, 90, 100] : [80, 90, 100, 5000, 120]);
    assert.deepEqual(b, economy.fetchedAt === iso(7) ? [150] : [150, 300, 150]);
    return { rows: new Map(), stableFor: () => ({ mid: 120 }) };
  });
  assert.deepEqual(calls, [iso(7), iso(9)]);
  assert.deepEqual(result.stable, { count: 1, previous: 16.7, historical: 25, model: 0 });
  assert.deepEqual(result.sparseOrVolatile, { count: 1, previous: 0, historical: 0, model: 20 });
  assert.deepEqual(result.all, { count: 2, previous: 8.3, historical: 12.5, model: 10 });
  assert.equal(data.economy.items[0].p.regular.last, 100);
});

test('参照品将来能否评分不影响过去输入，预测小时及之后的扫描也不占用过去的 24 点窗口', () => {
  function collect(future) {
    const data = fixture();
    data.economy.fetchedAt = iso(40);
    function add(id, q) {
      data.catalog.items.push({ id, p: { regular: { base: 10 } } });
      data.economy.items.push({ id, p: { regular: q } });
    }
    // 第 7 小时预测 A。同一件参照品从只有一次扫码增加到足够留出、再到足够挤掉旧记录。
    add('peer', quote(6, [77, ...future]));
    add('early', quote(1, [20, 21, 22, 23]));
    add('base', { ...quote(5, [10, 11]), base: 11 });
    add('currency', { ...quote(5, [12, 13]), currency: 'EUR' });
    add('empty', { ...quote(5, [30, 31]), offers: 0 });
    add('same-hour', quote(7, [7000]));
    add('also-target', quote(6, [60, 61, 62, 63]));
    const calls = [];
    const result = audit(data, 'regular', ({ economy }) => {
      const seen = Object.fromEntries(economy.items.map(({ id, p }) => {
        assert.ok(p.regular.scanHistory.every(r => r[0] < Date.parse(economy.fetchedAt)));
        return [id, p.regular.scanHistory.map(r => r[1])];
      }));
      if (economy.fetchedAt === iso(7)) calls.push(seen);
      return { rows: new Map(), stableFor: () => ({ mid: seen.peer[0] }) };
    });
    assert.equal(result.beforeBaseline, 1);
    assert.equal(result.eligible, 3 + Number(future.length >= 3));
    assert.equal(calls.length, 1, 'A 与 also-target 应共用同一份模型');
    return calls[0];
  }
  const expected = { A: [80, 90, 100], B: [150], peer: [77], early: [20, 21, 22, 23],
    base: [], currency: [], empty: [30], 'same-hour': [], 'also-target': [60] };
  for (const future of [[], [7000, 8000], [7000, 8000, 9000], Array(32).fill(12345)]) {
    assert.deepEqual(collect(future), expected);
  }
});

test('预测前完整训练窗口与末三点分开截取，目标价和历史基准互不占位', () => {
  const prices = Array.from({ length: 30 }, (_, i) => i + 1);
  const split = splitScans({ p: { regular: quote(0, prices) } }, 'regular', iso(30));
  assert.equal(split.cutoff, at(27));
  assert.equal(split.actual, 29);
  assert.equal(split.previous, 27);
  assert.equal(split.historical, 15.5);
  assert.deepEqual(split.train.map(r => r[1]), prices.slice(3, -3));
});

test('PvE 只用本模式，不接受复制来的最新报价，缺估值时三项共同排除', () => {
  const data = fixture();
  const result = audit(data, 'pve', ({ economy }) => {
    assert.deepEqual(economy.items[0].p, { pve: { base: 10, scan: iso(7), scanHistory: [[at(6), 300, 10]],
      buy: undefined, sell: undefined, currency: undefined } });
    return { rows: new Map(), stableFor: () => null };
  });
  assert.equal(result.eligible, 1);
  assert.equal(result.missingEstimate, 1);
  assert.deepEqual(result.all, { count: 0, previous: null, historical: null, model: null });
  const item = data.economy.items[0];
  item.p.regular = { ...item.p.pve };
  assert.equal(splitScans(item, 'pve', data.economy.fetchedAt), null);
});

test('校准、配方与任务快照都必须早于预测小时，季初样本不可越过归档时刻', () => {
  const data = fixture();
  data.requirements.fetchedAt = iso(9);
  assert.equal(audit(data, 'regular', () => assert.fail('不应建模')).beforeBaseline, 2);
  data.requirements.fetchedAt = iso(21);
  assert.throws(() => audit(data, 'regular'), /快照晚于扫描/);
  data.requirements.fetchedAt = iso(0);
  data.baseline.history.regular.A = [at(12), 9000, 10];
  assert.throws(() => audit(data, 'regular'), /未来扫描/);
  data.market.fetchedAt = iso(1);
  assert.throws(() => audit(data, 'regular'), /校准快照/);
});
