'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseWikiFlea, syncWikiFlea } = require('../src/wiki-flea');
const { fleaQuote } = require('../renderer/common/flea-market');

const html = `<script id="tarkov-config" type="application/json">{"mode":"pve"}</script>
  <div><i></i>跳蚤当前报价数量</div>
  <div class="text-sm">1,203 <span>个</span></div>
  <canvas class="tarkov-price-chart"
    data-labels="[&quot;a&quot;,&quot;b&quot;,&quot;c&quot;,&quot;d&quot;,&quot;e&quot;,&quot;f&quot;]"
    data-price="[120,125,900000,120,130,200]" data-price-min="[100,105,800000,100,110,null]"></canvas>`;

test('中文 Wiki 按时间配对高低价，极端值不影响中位参考价，保留零报价', () => {
  const wikiFlea = parseWikiFlea(html, 'pve');
  assert.equal(wikiFlea.history.length, 5);
  assert.deepEqual(wikiFlea.history[1], ['b', 105, 125]);
  assert.deepEqual(fleaQuote({ offers: 8, last: 5000, wikiFlea }),
    { offers: 1203, referenceBuy: 105, referenceSell: 115 });
  assert.equal(parseWikiFlea(html.replace('1,203', '0'), 'pve').offers, 0);
  assert.equal(parseWikiFlea(html, 'regular'), null);
  assert.equal(parseWikiFlea('无数据', 'pve'), null);
  assert.deepEqual(parseWikiFlea(html.replace('data-price=', 'bad='), 'pve'), { offers: 1203 });
});

test('同步按模式及物品隔离，失败保留有效曲线，报价数回退到本轮快照', async () => {
  const id = 'a'.repeat(24);
  const create = () => [{ id, p: { regular: { last: 1 }, pve: { offers: 2, avg: 99 } } }];
  const items = create();
  const fetchPage = async (url, options) => {
    assert.equal(url, 'https://www.eftarkov.com/item/' + id);
    assert.equal(options.headers.Cookie, 'tarkov_mode=pve');
    return { ok: true, text: async () => html };
  };
  assert.equal(await syncWikiFlea(items, [], { mode: 'pve', ids: new Set([id]), fetchPage, now: 1 }), 1);
  assert.equal(items[0].p.regular.wikiFlea, undefined);
  assert.equal(items[0].p.pve.wikiFlea.offers, 1203);
  let calls = 0;
  const limited = async () => { calls++; return {ok:true, text: async () => 'overload limit'}; };
  const others = [items[0], { ...create()[0], id: 'b'.repeat(24) }];
  await syncWikiFlea(others, [], {mode:'pve', fetchPage:limited});
  assert.equal(calls, 0);
  await syncWikiFlea(others, [], {mode:'pve', ids:new Set(others.map(i=>i.id)), fetchPage:limited});
  assert.equal(calls, 1);
  const next = create();
  await syncWikiFlea(next, items, { mode: 'pve', fetchPage: async () => { throw Error('offline'); }, now: 2 });
  assert.deepEqual(fleaQuote(next[0].p.pve), { offers: 2, referenceBuy: 105, referenceSell: 115 });
  const expired = create();
  await syncWikiFlea(expired, next, { now: 90_000_000 });
  assert.deepEqual(fleaQuote(expired[0].p.pve), { offers: 2, referenceBuy: 99, referenceSell: 99 });
});

const hour = 3600_000;
const end = Date.parse('2026-12-30T04:00:00Z');
const time = hours => new Date(end - hours * hour).toISOString();
const quote = (ago, last) => ({ scan: time(ago), updated: time(ago - 0.1), offers: 5, last, base: 90 });
const item = ago => ({ id: 'one', p: { regular: quote(ago, 100), pve: quote(ago, 110), pvps: quote(ago, 120) } });
const dump = () => ({ source: 'json.tarkov.dev (tarkov.dev)', fetchedAt: time(1), items: [item(2)] });
const refresh = async (previous, current = item(0)) => {
  await syncWikiFlea([current], previous, { fetchedAt: time(0), fetchPage: () => assert.fail('常规刷新不得访问 Wiki') });
  return current.p;
};

test('滚动行情只按实际扫描时间积累，分物品和模式，每小时留最新一条，重跑不重复计价', async () => {
  const previous = dump();
  const q = previous.items[0].p.regular;
  q.samples = [[end - 4 * hour, 10]];
  q.scanHistory = [[end - 170 * hour, 11, 90], [end - 6 * hour, 12, 80],
    [end - 3.5 * hour, 13, 90], [end - 3.1 * hour, 14, 90], [end - hour, 15, 90]];
  previous.items.push({ id: 'two', p: { regular: quote(2, 999) } });
  const p = await refresh(previous);
  assert.deepEqual(p.regular.scanHistory, [[end - 3.1 * hour, 14, 90], [end - 2 * hour, 100, 90]]);
  assert.deepEqual(p.pve.scanHistory, [[end - 2 * hour, 110, 90]]);
  assert.equal(p.pvps.scanHistory, undefined);
  assert.ok(p.regular.samples.some(([at]) => at === Date.parse(q.updated)));
  const repeated = await refresh({ source: 'json.tarkov.dev', fetchedAt: time(0), items: [{ id: 'one', p }] });
  assert.deepEqual(repeated.regular.scanHistory, p.regular.scanHistory);
});

test('来源、响应时间、扫描时间、物品、价格档位或真实挂单有缺失时不造估值样本', async () => {
  for (const change of [
    d => d.source = 'json.tarkov.dev.fake', d => delete d.fetchedAt, d => d.fetchedAt = time(-1),
    d => d.fetchedAt = time(3), d => d.items[0].id = 'other', d => d.items[0].types = ['noFlea'],
    (d, q) => q.scan = time(51), (d, q) => delete q.scan, (d, q) => q.base++,
    (d, q) => q.currency = 'EUR', (d, q) => q.offers = 0, (d, q) => delete q.offers, (d, q) => q.last = null,
  ]) {
    const old = dump();
    change(old, old.items[0].p.regular);
    assert.equal((await refresh(old)).regular.scanHistory, undefined, String(change));
  }
  const current = item(0);
  delete current.p.regular.scan;
  assert.equal((await refresh(dump(), current)).regular.scanHistory, undefined);
  const old = dump();
  old.items[0].p.pve = { ...old.items[0].p.regular };
  assert.equal((await refresh(old)).pve.scanHistory, undefined);
});

test('旧价无挂单时只延续真实的七天内历史，旧图表、Wiki 报价和无来源数组都不参与估值', async () => {
  const old = dump();
  const q = old.items[0].p.regular;
  q.offers = 0;
  q.wikiFlea = { offers: 10 };
  q.scanHistory = Array.from({ length: 30 }, (_, i) => [end - (i + 3) * hour, i + 1, 90]);
  const p = await refresh(old);
  assert.deepEqual(p.regular.scanHistory, q.scanHistory.slice(0, 24).reverse());
  assert.equal((await refresh(old.items)).regular.scanHistory, undefined);
  old.fetchedAt = 'invalid';
  assert.equal((await refresh(old)).regular.scanHistory, undefined);
});
