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
